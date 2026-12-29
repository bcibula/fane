/**
 * src/ibkr/orders.js
 *
 * Order submission — the final gate between human approval and IBKR.
 *
 * Design contract:
 *  - Human approval is a prerequisite. This module never initiates orders.
 *  - An order is sent only to the account it was approved for, and only if
 *    tradingBlockReason() is clear immediately before sending.
 *  - The order's identifiers are saved before it is sent, so a crash
 *    mid-flight leaves a record that can be matched afterwards.
 *  - Event handling lives in order-events.js.
 *
 * Flow:
 *   approval.js creates the order row (pending) → submitOrder()
 *   submitOrder() → reqIds → reserve identifiers (submitted) → placeOrder
 *   IBKR events → order-events.js → filled / cancelled / error
 */

import { randomUUID } from 'node:crypto';
import { EventName, SecType, OrderAction, OrderType, TimeInForce } from '@stoqey/ib';
import ibkr, { CLIENT_ID } from './connection.js';
import { getDb } from '../db/schema.js';
import { now } from '../utils/time.js';
import { isRequestId, nextRequestId } from './request-ids.js';
import { tradingBlockReason } from './trading-guard.js';
import {
  handleExecution, handleOpenOrder, handleOrderError, handleOrderStatus
} from './order-events.js';

const TIMEOUT_MS = 10_000;
const RECONCILE_TIMEOUT_MS = 20_000;

const DEFAULT_EXCHANGE  = 'SMART';
const DEFAULT_CURRENCY  = 'USD';
const DEFAULT_TIME_IN_FORCE = TimeInForce.DAY;

function withDb(fn) {
  const db = getDb();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function log(db, status, notes, error = null) {
  db.prepare(`
    INSERT INTO agent_log (run_at, run_type, status, notes, error)
    VALUES (?, 'order_submission', ?, ?, ?)`).run(now(), status, notes, error);
}

/** Ask IB Gateway for the next valid order ID. */
function getNextOrderId(api) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      api.removeListener(EventName.nextValidId, onId);
      reject(new Error('timed out waiting for the next order ID'));
    }, TIMEOUT_MS);
    function onId(orderId) {
      clearTimeout(timer);
      api.removeListener(EventName.nextValidId, onId);
      resolve(orderId);
    }
    // Register before asking, in case the reply is immediate.
    api.on(EventName.nextValidId, onId);
    api.reqIds(-1);
  });
}

/**
 * Give the order its identifiers and mark it submitted, atomically.
 *
 * Separation between accounts does not depend on this number: orders are keyed
 * by account + client + order ID, and events must agree on more than the ID.
 * Taking the higher of the two values only avoids reuse within one account,
 * when two approvals get the same reply or the IBKR sequence has been reset.
 */
function reserveIdentifiers(db, order, nextValidId) {
  return db.transaction(() => {
    const last = db.prepare(`
      SELECT MAX(ibkr_order_id) FROM orders WHERE account = ? AND ibkr_client_id = ?
    `).pluck().get(order.account, CLIENT_ID) ?? 0;
    const ibkrOrderId = Math.max(nextValidId, last + 1);
    if (!Number.isSafeInteger(ibkrOrderId) || ibkrOrderId < 1 || isRequestId(ibkrOrderId)) {
      throw new Error('no usable order ID');
    }
    const orderRef = `fane-${order.id}-${randomUUID().slice(0, 8)}`;
    const { changes } = db.prepare(`
      UPDATE orders SET status = 'submitted', submitted_at = ?,
        ibkr_order_id = ?, ibkr_client_id = ?, order_ref = ?
      WHERE id = ? AND status = 'pending'
    `).run(now(), ibkrOrderId, CLIENT_ID, orderRef, order.id);
    if (changes !== 1) throw new Error('it is no longer pending');
    return { ibkrOrderId, orderRef };
  }).immediate();
}

/**
 * Send one approved order to IB Gateway.
 *
 * @param {number} dbOrderId  Row ID in the orders table, status 'pending'.
 * @returns {Promise<{ibkrOrderId: number}>}
 */
export async function submitOrder(dbOrderId) {
  const order = withDb(db => db.prepare('SELECT * FROM orders WHERE id = ?').get(dbOrderId));
  if (!order) throw new Error(`submitOrder: order ${dbOrderId} not found in DB.`);
  if (order.status !== 'pending') {
    throw new Error(`submitOrder: order ${dbOrderId} is already ${order.status}.`);
  }

  const assertAllowed = () => {
    const blocked = tradingBlockReason(ibkr, order);
    if (blocked) throw new Error(blocked);
  };

  let stage = 'pending'; // → 'submitted' once reserved → 'sent'
  try {
    assertAllowed();
    if (order.order_type === 'LMT' && order.limit_price == null) {
      throw new Error('a limit order needs a limit price');
    }
    const api = ibkr.getApi();
    const nextValidId = await getNextOrderId(api);

    // The connection, account or settings may have changed while waiting.
    assertAllowed();
    if (ibkr.getApi() !== api) throw new Error('the connection changed');

    const { ibkrOrderId, orderRef } = withDb(db => reserveIdentifiers(db, order, nextValidId));
    stage = 'submitted';

    // For US stocks via SMART routing; primaryExch is left unset.
    const contract = {
      symbol:   order.ticker,
      secType:  SecType.STK,
      exchange: DEFAULT_EXCHANGE,
      currency: DEFAULT_CURRENCY,
    };
    const ibkrOrder = {
      account:       order.account,
      orderRef,
      action:        OrderAction.BUY, // assertAllowed() rejects anything else
      orderType:     order.order_type === 'LMT' ? OrderType.LMT : OrderType.MKT,
      totalQuantity: order.quantity,
      tif:           DEFAULT_TIME_IN_FORCE,
      transmit:      true,
    };
    if (order.order_type === 'LMT') ibkrOrder.lmtPrice = order.limit_price;

    api.placeOrder(ibkrOrderId, contract, ibkrOrder);
    stage = 'sent';
    withDb(db => log(db, 'submitted',
      `Order ${order.id} submitted — ${order.ticker} ${order.direction} x${order.quantity} — IBKR ID ${ibkrOrderId}`));
    console.log(`[${now()}] Orders: order ${order.id} submitted — IBKR ID ${ibkrOrderId}`);
    return { ibkrOrderId };
  } catch (err) {
    // Once IBKR has the order, only IBKR's own events may decide its state.
    // Matching the exact prior state also leaves the row alone if another
    // call got there first.
    if (stage !== 'sent') {
      const message = `Not sent: ${err.message}`;
      withDb(db => {
        const { changes } = db.prepare(`
          UPDATE orders SET status = 'error', error_message = ? WHERE id = ? AND status = ?
        `).run(message, order.id, stage);
        if (changes) log(db, 'error', `Order ${order.id} — ${message}`, message);
      });
    }
    throw err;
  }
}

// ── IBKR events ───────────────────────────────────────────────────────────────

/**
 * Attach order listeners to one connection. connection.js creates a new IBApi
 * for every reconnect, so each gets its own set, tied to the account that was
 * verified on it. Exported for tests.
 */
export function attachOrderListeners(api, account) {
  const ctx = { account, clientId: CLIENT_ID };

  const guarded = (name, fn) => api.on(name, (...args) => {
    try {
      // Ignore anything from a superseded or no longer verified connection.
      if (!ibkr.isVerified || ibkr.verifiedAccount !== account || ibkr.getApi() !== api) return;
      withDb(db => fn(db, ...args));
    } catch (err) {
      console.error(`[${now()}] Orders: ${name} handler failed:`, err.message);
    }
  });

  guarded(EventName.execDetails, (db, _reqId, contract, execution) =>
    handleExecution(db, now, ctx, contract, execution));
  guarded(EventName.openOrder, (db, orderId, _contract, order) =>
    handleOpenOrder(db, now, ctx, orderId, order));
  guarded(EventName.orderStatus,
    (db, orderId, status, filled, _remaining, avgFillPrice, permId, _parentId, _lastFillPrice, clientId) =>
      handleOrderStatus(db, now, ctx, { orderId, status, filled, avgFillPrice, permId, clientId }));
  guarded(EventName.error, (db, err, code, id) => handleOrderError(db, now, ctx, err, code, id));
}

/**
 * After (re)connecting, ask IBKR what happened to orders Fane still thinks are
 * open. Replies flow through the normal handlers. IBKR only keeps the current
 * day's executions here, so an order it no longer mentions is flagged for a
 * human rather than guessed at. Does nothing when no order is open.
 */
export function reconcileOpenOrders(api, account) {
  const open = withDb(db => db.prepare(`
    SELECT id, ibkr_order_id FROM orders WHERE account = ? AND ibkr_client_id = ? AND status = 'submitted'
  `).all(account, CLIENT_ID));
  if (open.length === 0) return;

  const reqId = nextRequestId();
  const stillOpen = new Set();
  let waiting = 2;

  const onOpenOrder = (orderId) => stillOpen.add(orderId);
  const onOrdersEnd = () => finish();
  const onExecEnd = (id) => { if (id === reqId) finish(); };
  const timer = setTimeout(() => cleanup('IBKR did not answer in time'), RECONCILE_TIMEOUT_MS);

  function cleanup(problem) {
    clearTimeout(timer);
    api.removeListener(EventName.openOrder, onOpenOrder);
    api.removeListener(EventName.openOrderEnd, onOrdersEnd);
    api.removeListener(EventName.execDetailsEnd, onExecEnd);
    withDb(db => {
      for (const o of open) {
        const { status } = db.prepare('SELECT status FROM orders WHERE id = ?').get(o.id);
        if (status === 'submitted' && !stillOpen.has(o.ibkr_order_id)) {
          log(db, 'needs_review', `Order ${o.id}: outcome unknown after reconnecting — check it in IBKR`, problem ?? null);
        }
      }
    });
  }
  function finish() {
    if (--waiting === 0) cleanup();
  }

  api.on(EventName.openOrder, onOpenOrder);
  api.on(EventName.openOrderEnd, onOrdersEnd);
  api.on(EventName.execDetailsEnd, onExecEnd);
  api.reqExecutions(reqId, { acctCode: account, clientId: String(CLIENT_ID) });
  api.reqOpenOrders();
}

// 'connected' is announced only after the account has been verified.
ibkr.on('connected', () => {
  try {
    const api = ibkr.getApi();
    attachOrderListeners(api, ibkr.verifiedAccount);
    reconcileOpenOrders(api, ibkr.verifiedAccount);
  } catch (err) {
    console.error(`[${now()}] Orders: failed to attach listeners:`, err.message);
  }
});
