/**
 * src/ibkr/order-events.js
 *
 * Applies IBKR order events to Fane's records.
 *
 * Which order is an event about? IBKR order IDs are unique only within one
 * account and API client, and the sequence can be reset, so the number alone
 * never decides. An event is applied only when everything it carries agrees
 * with exactly one order in the verified account:
 *
 *   execDetails  account, client, orderRef, permId, orderId, side, symbol
 *   openOrder    account, client, orderRef, permId, orderId
 *   orderStatus  client, permId, orderId   (no account, no orderRef)
 *   error        an ID only                (might not even be an order)
 *
 * Anything that disagrees is logged for review and ignored.
 *
 * Fills come from execution reports, which IBKR recommends over orderStatus:
 * orderStatus may repeat and may never arrive for a fast market order. Each
 * report is stored once by execId; a corrected report supersedes the earlier
 * revision instead of adding to it.
 *
 * All functions are synchronous and take an open database handle.
 */

import { isNonFatalError, ErrorCode } from '@stoqey/ib';
import { isRequestId } from './request-ids.js';

const EPSILON = 1e-6;

function log(db, now, status, notes, error = null) {
  db.prepare(`
    INSERT INTO agent_log (run_at, run_type, status, notes, error)
    VALUES (?, 'order_submission', ?, ?, ?)`).run(now(), status, notes, error);
  console.log(`[${now()}] Orders: ${status} — ${notes}${error ? ` — ${error}` : ''}`);
}

function review(db, now, notes) {
  log(db, now, 'needs_review', notes);
  return null;
}

const realPermId = (permId) => (Number.isInteger(permId) && permId > 0 ? permId : null);

/**
 * Find the one order an event refers to, or null. `ev` holds whichever
 * identifiers the event carried; absent ones are undefined.
 */
function matchOrder(db, now, ctx, ev, what) {
  if (ev.account !== undefined && ev.account !== ctx.account) {
    return review(db, now, `${what} ignored: it is for a different account`);
  }
  // Another API client, or an order entered by hand in the gateway.
  if (ev.clientId !== undefined && ev.clientId !== ctx.clientId) return null;

  const permId = realPermId(ev.permId);
  const get = (where, ...args) =>
    db.prepare(`SELECT * FROM orders WHERE account = ? AND ibkr_client_id = ? AND ${where}`)
      .get(ctx.account, ctx.clientId, ...args);

  const order = ev.orderRef ? get('order_ref = ?', ev.orderRef)
    : (permId && get('ibkr_perm_id = ?', permId)) || get('ibkr_order_id = ?', ev.orderId);
  if (!order) return null;

  if (ev.orderId !== undefined && order.ibkr_order_id !== ev.orderId) {
    return review(db, now, `${what} ignored: order ID disagrees with order ${order.id}`);
  }
  if (permId && order.ibkr_perm_id && order.ibkr_perm_id !== permId) {
    return review(db, now, `${what} ignored: permanent ID disagrees with order ${order.id}`);
  }
  if (permId && !order.ibkr_perm_id) {
    const taken = get('ibkr_perm_id = ?', permId);
    if (taken) return review(db, now, `${what} ignored: permanent ID already belongs to order ${taken.id}`);
    db.prepare(`UPDATE orders SET ibkr_perm_id = ? WHERE id = ?`).run(permId, order.id);
    order.ibkr_perm_id = permId;
  }
  return order;
}

/** Record how much of an order has filled, and at what average price. */
function applyFill(db, now, order, quantity, avgPrice) {
  const complete = quantity >= order.quantity - EPSILON;
  if (order.filled_quantity === quantity && order.filled_price === avgPrice
      && (order.status === 'filled' || !complete)) return;

  const at = order.filled_at ?? now();
  // Proof of a complete fill outranks an earlier error or cancellation.
  // A filled order never goes back, even if a correction lowers the total.
  const status = complete ? 'filled' : order.status;
  db.prepare(`
    UPDATE orders SET status = ?, filled_at = ?, filled_price = ?, filled_quantity = ? WHERE id = ?
  `).run(status, at, avgPrice, quantity, order.id);

  const trade = db.prepare(`SELECT * FROM trades WHERE order_id = ?`).get(order.id);
  if (!trade) {
    // Entry side only; exit and P&L belong to the trade-closing lifecycle.
    db.prepare(`
      INSERT INTO trades (signal_id, ticker, direction, entry_date, entry_price,
        position_size, thesis, account, account_source, order_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'recorded', ?)
    `).run(order.signal_id, order.ticker, order.direction, at, avgPrice, quantity,
      order.human_note || null, order.account, order.id);
  } else if (trade.exit_date) {
    review(db, now, `Order ${order.id}: a fill changed after its trade was closed; trade left as is`);
  } else {
    db.prepare(`UPDATE trades SET entry_price = ?, position_size = ? WHERE id = ?`)
      .run(avgPrice, quantity, trade.id);
  }

  if (complete && order.status !== 'filled') {
    log(db, now, 'filled', `Order ${order.id} filled — ${order.ticker} ${order.direction} x${quantity} @ ${avgPrice}`);
  } else if (!complete && order.status === 'filled') {
    review(db, now, `Order ${order.id}: a correction lowered its fill to ${quantity} of ${order.quantity}`);
  } else if (order.status === 'cancelled' || order.status === 'error') {
    review(db, now, `Order ${order.id} is ${order.status} but ${quantity} of ${order.quantity} filled`);
  }
}

// "0000e0d5.6516a1b2.01.02" → base "0000e0d5.6516a1b2.01", revision 2.
function parseExecId(execId) {
  const m = /^(.+)\.(\d+)$/.exec(execId ?? '');
  return m ? { baseId: m[1], revision: Number(m[2]) } : null;
}

/** Shares and cost so far, counting only the latest revision of each report. */
function executedTotal(db, orderId) {
  return db.prepare(`
    SELECT COALESCE(SUM(shares), 0) AS shares, SUM(shares * price) AS cost, MAX(revision) AS revision
    FROM order_executions e
    WHERE order_id = ? AND revision = (SELECT MAX(revision) FROM order_executions
                                       WHERE order_id = e.order_id AND base_id = e.base_id)
  `).get(orderId);
}

export function handleExecution(db, now, ctx, contract, exec) {
  db.transaction(() => {
    const what = `Execution ${exec?.execId}`;
    const order = matchOrder(db, now, ctx, {
      account: exec.acctNumber ?? null, clientId: exec.clientId, orderRef: exec.orderRef,
      permId: exec.permId, orderId: exec.orderId
    }, what);
    if (!order) return;

    const id = parseExecId(exec.execId);
    if (!id || !Number.isFinite(exec.shares) || exec.shares < 0 || !Number.isFinite(exec.price)) {
      return void review(db, now, `${what} ignored: malformed`);
    }
    if (exec.side !== (order.direction === 'BUY' ? 'BOT' : 'SLD')
        || contract?.symbol?.toUpperCase() !== order.ticker.toUpperCase()) {
      return void review(db, now, `${what} ignored: side or symbol disagrees with order ${order.id}`);
    }

    const seen = db.prepare(`SELECT * FROM order_executions WHERE exec_id = ?`).get(exec.execId);
    if (seen) {
      if (seen.order_id !== order.id || seen.shares !== exec.shares || seen.price !== exec.price) {
        review(db, now, `${what} repeated with different contents; first version kept`);
      }
      return; // duplicate
    }
    const before = executedTotal(db, order.id).shares;
    db.prepare(`
      INSERT INTO order_executions
        (exec_id, base_id, revision, order_id, account, ibkr_perm_id, shares, price, exec_time, received_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(exec.execId, id.baseId, id.revision, order.id, order.account,
      realPermId(exec.permId), exec.shares, exec.price, exec.time ?? null, now());

    const total = executedTotal(db, order.id);
    const recorded = order.filled_quantity ?? 0;

    // An earlier orderStatus may have reported more than the executions
    // received so far; don't step backwards while they catch up. Only a
    // correction to a complete set of executions may lower the total.
    if (total.shares < recorded - EPSILON && before < recorded - EPSILON) return;
    applyFill(db, now, order, total.shares, total.shares > 0 ? total.cost / total.shares : order.filled_price);
  }).immediate();
}

export function handleOrderStatus(db, now, ctx, { orderId, status, filled, avgFillPrice, permId, clientId }) {
  db.transaction(() => {
    const order = matchOrder(db, now, ctx, { orderId, permId, clientId }, `Status ${status} for IBKR ID ${orderId}`);
    if (!order) return;

    // Fallback in case execution reports are delayed. Only moves a fill
    // forward, and never argues with a filled order or a corrected execution
    // (a late duplicate status would still carry the uncorrected figures).
    if (order.status !== 'filled' && !(executedTotal(db, order.id).revision > 1)
        && Number.isFinite(filled) && filled > (order.filled_quantity ?? 0) + EPSILON
        && Number.isFinite(avgFillPrice) && avgFillPrice > 0) {
      applyFill(db, now, order, filled, avgFillPrice);
    }
    handleTerminal(db, now, order.id, status);
  }).immediate();
}

function handleTerminal(db, now, id, status) {
  if (!['Cancelled', 'ApiCancelled', 'Inactive'].includes(status)) return;
  // Only an open order can be cancelled; every other state is already final.
  const { changes } = db.prepare(
    `UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'submitted'`).run(id);
  if (changes) log(db, now, 'cancelled', `Order ${id} cancelled (${status})`);
}

export function handleOpenOrder(db, now, ctx, orderId, ibOrder) {
  return db.transaction(() => matchOrder(db, now, ctx, {
    account: ibOrder?.account ?? null, clientId: ibOrder?.clientId, orderRef: ibOrder?.orderRef,
    permId: ibOrder?.permId, orderId
  }, `Open order ${orderId}`)?.id ?? null).immediate();
}

/**
 * Errors carry one number and no account. It is treated as an order only if
 * it is outside the data-request range AND names an order still open in the
 * verified account.
 */
export function handleOrderError(db, now, ctx, err, code, id) {
  if (!Number.isInteger(id) || id < 0 || isRequestId(id)) return;
  const message = err?.message ?? String(err);

  db.transaction(() => {
    const order = db.prepare(`
      SELECT * FROM orders
      WHERE account = ? AND ibkr_client_id = ? AND ibkr_order_id = ? AND status = 'submitted'
    `).get(ctx.account, ctx.clientId, id);
    if (!order) return;

    // 1100-1999 are connectivity notices, not verdicts on an order.
    if ((code >= 1000 && code < 3000) || isNonFatalError(code, { message })) {
      return log(db, now, 'warning', `Order ${order.id} warning [${code}]`, message);
    }
    if (code === ErrorCode.ORDER_CANCELLED) {
      return handleTerminal(db, now, order.id, 'Cancelled');
    }
    db.prepare(`UPDATE orders SET status = 'error', error_code = ?, error_message = ? WHERE id = ?`)
      .run(code, message, order.id);
    log(db, now, 'error', `Order ${order.id} error [${code}] — ${order.ticker}`, message);
  }).immediate();
}
