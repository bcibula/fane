/**
 * Applying IBKR events to orders. The recurring setup is the real hazard: a
 * historical order in the old account and a new order share IBKR ID 1.
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { NEW, OLD, legacyDb, useTempDb } from './helpers.js';
import { migrateAccountIdentity } from '../src/db/account-migration.js';
import { handleExecution, handleOpenOrder, handleOrderError, handleOrderStatus } from '../src/ibkr/order-events.js';
import { REQUEST_ID_BASE } from '../src/ibkr/request-ids.js';

useTempDb();
const ctx = { account: NEW, clientId: 1 };
const now = () => '2027-01-04T15:00:00.000Z';
let db, id, history;

const historyNow = () => JSON.stringify(['orders', 'trades'].map(t =>
  db.prepare(`SELECT * FROM ${t} WHERE account = ?`).all(OLD)));

beforeEach(() => {
  db = legacyDb();
  migrateAccountIdentity(db, { historicalAccount: OLD, now: now() });
  history = historyNow();
  id = addOrder(1, 'fane-new-1');
});
after(() => db.close());

function addOrder(ibkrId, ref, { quantity = 10, account = NEW } = {}) {
  const s = db.prepare(`INSERT INTO signals (fired_at, ticker, direction, status) VALUES ('t', 'AAPL', 'BUY', 'approved')`).run().lastInsertRowid;
  return Number(db.prepare(`INSERT INTO orders (signal_id, ticker, direction, quantity, counter_argument, approved_at, created_at,
    status, submitted_at, ibkr_order_id, ibkr_client_id, order_ref, account, account_source)
    VALUES (?, 'AAPL', 'BUY', ?, 'bear', 't', 't', 'submitted', 't', ?, 1, ?, ?, 'recorded')`)
    .run(s, quantity, ibkrId, ref, account).lastInsertRowid);
}
const order = (n = id) => db.prepare('SELECT * FROM orders WHERE id = ?').get(n);
const trades = (n = id) => db.prepare('SELECT * FROM trades WHERE order_id = ?').all(n);
const reviews = () => db.prepare(`SELECT notes FROM agent_log WHERE status = 'needs_review'`).pluck().all();
const exec = (over = {}, contract = { symbol: 'AAPL' }) => handleExecution(db, now, ctx, contract, {
  execId: '0001.aaaa.01.01', acctNumber: NEW, clientId: 1, orderId: 1, permId: 900,
  orderRef: 'fane-new-1', side: 'BOT', shares: 10, price: 100, time: 'x', ...over });
const status = (over = {}) => handleOrderStatus(db, now, ctx,
  { orderId: 1, status: 'Submitted', filled: 0, avgFillPrice: 0, permId: 900, clientId: 1, ...over });
const error = (code, n = 1, message = 'msg') => handleOrderError(db, now, ctx, new Error(message), code, n);
const historyUntouched = () => assert.equal(historyNow(), history, 'historical rows must not change');

// ── Reused order ID ──────────────────────────────────────────────────────────

test('a fill for reused ID 1 lands on the new order only', () => {
  exec();
  assert.equal(order().status, 'filled');
  assert.equal(order().ibkr_perm_id, 900);
  const [t] = trades();
  assert.equal(t.account, NEW);
  assert.equal(t.account_source, 'recorded');
  assert.equal(t.position_size, 10);
  historyUntouched();
});
test('a status, cancellation or error for reused ID 1 also lands on the new order only', () => {
  status({ status: 'Filled', filled: 10, avgFillPrice: 100 });
  assert.equal(order().status, 'filled');
  const b = addOrder(2, 'fane-new-2');
  status({ orderId: 2, permId: 901, status: 'Cancelled' });
  assert.equal(order(b).status, 'cancelled');
  const c = addOrder(3, 'fane-new-3');
  error(201, 3);
  assert.equal(order(c).status, 'error');
  historyUntouched();
});
test('with no new order open, events for ID 2 leave the historical order 2 alone', () => {
  status({ orderId: 2, permId: 0, status: 'Cancelled' });
  error(201, 2);
  exec({ orderId: 2, orderRef: undefined, permId: 0 });
  historyUntouched();
});

// ── Order errors versus request errors ───────────────────────────────────────

test('request errors, connection notices and unknown IDs never touch an order', () => {
  for (const [code, n] of [[200, REQUEST_ID_BASE], [354, REQUEST_ID_BASE + 7], [2104, -1], [1100, -1],
    [502, null], [321, 0], [201, 999]]) error(code, n);
  assert.equal(order().status, 'submitted');
});
test('warnings about an order are logged without failing it', () => {
  error(399, 1, 'Order Message: will not be placed until market open');
  error(2109, 1);
  error(1102, 1);
  assert.equal(order().status, 'submitted');
  assert.equal(db.prepare(`SELECT COUNT(*) FROM agent_log WHERE status = 'warning'`).pluck().get(), 3);
});
test('a rejection fails the order; code 202 means cancelled', () => {
  error(201);
  assert.equal(order().status, 'error');
  assert.equal(order().error_code, 201);
  const b = addOrder(2, 'fane-new-2');
  error(202, 2);
  assert.equal(order(b).status, 'cancelled');
});
test('an error after a complete fill changes nothing', () => {
  exec();
  error(201);
  error(202);
  status({ status: 'Cancelled' });
  assert.equal(order().status, 'filled');
});

// ── Executions ───────────────────────────────────────────────────────────────

test('duplicate executions count once; conflicting repeats are flagged', () => {
  exec({ shares: 4 });
  exec({ shares: 4 });
  assert.equal(order().filled_quantity, 4);
  assert.equal(reviews().length, 0);
  exec({ shares: 9 });
  assert.equal(order().filled_quantity, 4);
  assert.match(reviews()[0], /first version kept/);
});
test('partial fills accumulate into one trade at the average price', () => {
  exec({ shares: 4, price: 100 });
  assert.equal(order().status, 'submitted');
  assert.equal(trades()[0].position_size, 4);
  exec({ execId: '0001.bbbb.01.01', shares: 6, price: 110 });
  assert.equal(order().status, 'filled');
  assert.equal(order().filled_price, 106);
  assert.equal(trades().length, 1);
  assert.equal(trades()[0].entry_price, 106);
});
test('separate executions differing before the last period are not corrections', () => {
  exec({ execId: '0001.aaaa.01.01', shares: 4 });
  exec({ execId: '0001.aaaa.02.01', shares: 6 });
  assert.equal(order().filled_quantity, 10);
});
test('a correction replaces the earlier report instead of adding to it', () => {
  exec({ price: 100 });
  exec({ execId: '0001.aaaa.01.02', price: 101 });
  assert.equal(order().filled_quantity, 10);
  assert.equal(order().filled_price, 101);
  assert.equal(trades()[0].entry_price, 101);
  assert.equal(db.prepare('SELECT COUNT(*) FROM order_executions').pluck().get(), 2, 'both revisions are kept');
});
test('revisions arriving out of order: the latest wins, including .10 over .9', () => {
  exec({ execId: '0001.aaaa.01.10', price: 110 });
  exec({ execId: '0001.aaaa.01.9', price: 109 });
  exec({ execId: '0001.aaaa.01.01', price: 100 });
  assert.equal(order().filled_price, 110);
  assert.equal(order().filled_quantity, 10);
});
test('a correction that lowers a complete fill is applied and flagged, still filled', () => {
  exec();
  exec({ execId: '0001.aaaa.01.02', shares: 7 });
  assert.equal(order().status, 'filled');
  assert.equal(order().filled_quantity, 7);
  assert.equal(trades()[0].position_size, 7);
  assert.match(reviews()[0], /lowered/);
});
test('a late status with old figures cannot undo a correction', () => {
  exec({ shares: 6 });
  exec({ execId: '0001.aaaa.01.02', shares: 4 });
  status({ filled: 6, avgFillPrice: 100 });
  assert.equal(order().filled_quantity, 4);
});
test('an execution bust to zero shares does not divide by zero', () => {
  exec();
  exec({ execId: '0001.aaaa.01.02', shares: 0 });
  assert.equal(order().filled_quantity, 0);
  assert.equal(order().filled_price, 100);
  assert.equal(reviews().length, 1);
});
test('a fill is recorded with no orderStatus, and with an unassigned permanent ID', () => {
  exec({ permId: 0 });
  assert.equal(order().status, 'filled');
  assert.equal(order().ibkr_perm_id, null);
});
test('orderStatus ahead of the executions: no step back, no double count', () => {
  status({ filled: 10, avgFillPrice: 100, status: 'Filled' });
  exec({ shares: 4 });
  assert.equal(order().filled_quantity, 10);
  exec({ execId: '0001.bbbb.01.01', shares: 6, price: 101 });
  assert.equal(order().filled_quantity, 10);
  assert.equal(order().filled_price, 100.6);
  assert.equal(trades().length, 1);
});
test('repeated statuses do nothing twice', () => {
  for (let i = 0; i < 3; i++) status({ filled: 10, avgFillPrice: 100, status: 'Filled' });
  assert.equal(trades().length, 1);
  assert.equal(db.prepare(`SELECT COUNT(*) FROM agent_log WHERE status = 'filled'`).pluck().get(), 1);
});
test('a complete fill outranks an earlier error; a partial fill on a cancelled order is flagged', () => {
  error(201);
  exec();
  assert.equal(order().status, 'filled');
  assert.equal(reviews().length, 0);
  const b = addOrder(2, 'fane-new-2');
  status({ orderId: 2, permId: 901, status: 'Cancelled' });
  exec({ orderId: 2, permId: 901, orderRef: 'fane-new-2', execId: '0002.a.01.01', shares: 3 });
  assert.equal(order(b).status, 'cancelled');
  assert.equal(order(b).filled_quantity, 3, 'the partial fill is still recorded');
  assert.equal(trades(b)[0].position_size, 3);
  assert.match(reviews()[0], /cancelled but 3 of 10/);
});

// ── Identifiers must agree ───────────────────────────────────────────────────

for (const [name, over, contract, flagged = true] of [
  ['another account', { acctNumber: OLD }],
  ['no account', { acctNumber: undefined }],
  ['another API client', { clientId: 0 }, undefined, false],
  ['an unknown order reference', { orderRef: 'manual' }, undefined, false],
  ['a different order ID', { orderId: 5 }],
  ['the opposite side', { side: 'SLD' }],
  ['another symbol', {}, { symbol: 'SU' }],
  ['a malformed execution ID', { execId: 'x' }],
  ['negative shares', { shares: -1 }],
  ['a missing price', { price: undefined }],
]) {
  test(`execution ignored: ${name}`, () => {
    exec(over, contract);
    assert.equal(order().status, 'submitted');
    assert.equal(order().filled_quantity, null);
    assert.equal(trades().length, 0);
    assert.equal(db.prepare('SELECT COUNT(*) FROM order_executions').pluck().get(), 0);
    assert.equal(reviews().length, flagged ? 1 : 0);
    historyUntouched();
  });
}
test('a conflicting permanent ID is ignored and flagged', () => {
  status();
  assert.equal(order().ibkr_perm_id, 900);
  exec({ permId: 555 });
  assert.equal(order().status, 'submitted');
  const b = addOrder(2, 'fane-new-2');
  status({ orderId: 2, permId: 900, status: 'Cancelled' });
  assert.equal(order(b).status, 'submitted');
  assert.equal(order().status, 'submitted');
  assert.equal(reviews().length, 2);
});
test('an open-order report saves the permanent ID', () => {
  assert.equal(handleOpenOrder(db, now, ctx, 1, { account: NEW, clientId: 1, orderRef: 'fane-new-1', permId: 42 }), id);
  assert.equal(order().ibkr_perm_id, 42);
  assert.equal(handleOpenOrder(db, now, ctx, 1, { account: OLD, clientId: 1, permId: 42 }), null);
});
test('a closed trade is not rewritten by a late correction', () => {
  exec();
  db.prepare(`UPDATE trades SET exit_date = 'later', exit_price = 120 WHERE order_id = ?`).run(id);
  exec({ execId: '0001.aaaa.01.02', price: 101 });
  assert.equal(trades()[0].entry_price, 100);
  assert.match(reviews()[0], /after its trade was closed/);
});
test('the request-ID range is never treated as an order, even if an order row somehow holds one', () => {
  const b = addOrder(REQUEST_ID_BASE, 'fane-odd');
  error(200, REQUEST_ID_BASE);
  assert.equal(order(b).status, 'submitted');
});
