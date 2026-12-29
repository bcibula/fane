/**
 * Approval and submission against a fake gateway and a temporary database.
 */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { FakeApi, NEW, OLD, useTempDb } from './helpers.js';

const open = useTempDb();
process.env.FANE_IBKR_ACCOUNT = NEW;
const { default: ibkr } = await import('../src/ibkr/connection.js');
const { submitOrder, attachOrderListeners, reconcileOpenOrders } = await import('../src/ibkr/orders.js');
const { recordApproval, ApprovalError } = await import('../src/ibkr/approval.js');
const { isRequestId, nextRequestId } = await import('../src/ibkr/request-ids.js');

const db = open();
const BODY = { counter_argument: 'could fall', conviction_level: 'low', quantity: 10 };
let api;

function connect(options) {
  api = new FakeApi(options);
  ibkr._api = api;
  ibkr._connected = true;
  ibkr._killed = false;
  ibkr._verifiedAccount = NEW;
  attachOrderListeners(api, NEW);
}
beforeEach(() => {
  process.env.FANE_TRADING_ENABLED = 'true';
  db.pragma('foreign_keys = OFF');
  // Triggers forbid deletes from append-only tables, so start each test from
  // a new account-scoped slate by removing only what they allow.
  db.exec(`DROP TRIGGER IF EXISTS order_executions_no_delete;
    DROP TRIGGER IF EXISTS orders_history_no_delete; DROP TRIGGER IF EXISTS signals_history_no_delete;
    DELETE FROM order_executions; DELETE FROM trades; DELETE FROM orders; DELETE FROM signals; DELETE FROM agent_log;`);
  connect();
});
after(() => { ibkr._connected = false; db.close(); });

const addSignal = (ticker = 'AAPL', direction = 'BUY') => Number(db.prepare(
  `INSERT INTO signals (fired_at, ticker, direction, status) VALUES ('t', ?, ?, 'pending')`).run(ticker, direction).lastInsertRowid);
const approve = (ticker) => recordApproval(db, ibkr, addSignal(ticker), BODY);
const order = (id) => db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
const count = (t) => db.prepare(`SELECT COUNT(*) FROM ${t}`).pluck().get();
const submitted = async (ticker) => { const id = approve(ticker); await submitOrder(id); return order(id); };

function assertRefused(signalId, body, status, pattern) {
  const before = JSON.stringify(db.prepare('SELECT * FROM signals').all());
  assert.throws(() => recordApproval(db, ibkr, signalId, body),
    (e) => e instanceof ApprovalError && e.httpStatus === status && pattern.test(e.message));
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM signals').all()), before, 'signal unchanged');
  assert.equal(count('orders'), 0);
  assert.equal(count('agent_log'), 0);
}

// ── Approval ─────────────────────────────────────────────────────────────────

test('approval records the verified account', () => {
  const row = order(approve());
  assert.equal(row.account, NEW);
  assert.equal(row.account_source, 'recorded');
  assert.equal(row.status, 'pending');
});

test('approval is refused, changing nothing, whenever trading is blocked', () => {
  const s = addSignal();
  process.env.FANE_TRADING_ENABLED = 'false';
  assertRefused(s, BODY, 503, /Trading is disabled/);
  process.env.FANE_TRADING_ENABLED = 'true';
  ibkr._verifiedAccount = null;
  assertRefused(s, BODY, 503, /not been verified/);
  ibkr._verifiedAccount = OLD;
  assertRefused(s, BODY, 503, /not been verified/);
  ibkr._verifiedAccount = NEW;
  ibkr._connected = false;
  assertRefused(s, BODY, 503, /not connected/);
  ibkr._connected = true;
  ibkr._killed = true;
  assertRefused(s, BODY, 503, /kill token/);
});

test('SELL and direction-less signals cannot be approved', () => {
  assertRefused(addSignal('AAPL', 'SELL'), BODY, 503, /SELL orders are blocked/);
  assertRefused(addSignal('AAPL', null), BODY, 503, /blocked/);
});

test('a SELL order row placed directly in the database is still not sent', async () => {
  const id = approve();
  db.prepare(`UPDATE orders SET direction = 'SELL' WHERE id = ?`).run(id);
  await assert.rejects(submitOrder(id), /SELL orders are blocked/);
  assert.equal(api.placed.length, 0);
});

test('invalid approval input is refused', () => {
  const s = addSignal();
  assertRefused(s, { ...BODY, counter_argument: '  ' }, 400, /Counter-argument/);
  assertRefused(s, { ...BODY, conviction_level: 'x' }, 400, /Conviction/);
  for (const quantity of [0, -1, 1.5, 'abc', null]) assertRefused(s, { ...BODY, quantity }, 400, /whole number/);
  assertRefused(9999, BODY, 404, /not found/);
});

test('a signal can be approved only once', () => {
  const s = addSignal();
  recordApproval(db, ibkr, s, BODY);
  assert.throws(() => recordApproval(db, ibkr, s, BODY), /already approved/);
  assert.equal(count('orders'), 1);
});

// ── Submission ───────────────────────────────────────────────────────────────

test('an order is sent with its account and reference, already saved', async () => {
  const id = approve();
  let savedFirst;
  const place = api.placeOrder.bind(api);
  api.placeOrder = (...a) => { savedFirst = order(id); place(...a); };
  await submitOrder(id);
  const [sent] = api.placed;
  assert.equal(sent.order.account, NEW);
  assert.equal(sent.order.action, 'BUY');
  assert.equal(sent.order.totalQuantity, 10);
  assert.equal(savedFirst.status, 'submitted');
  assert.equal(savedFirst.order_ref, sent.order.orderRef);
  assert.equal(savedFirst.ibkr_order_id, sent.id);
  assert.equal(savedFirst.ibkr_client_id, 1);
});

test('simultaneous submissions given the same next ID get different IDs', async () => {
  const ids = [approve(), approve('SU'), approve('NVDA')];
  await Promise.all(ids.map(submitOrder));
  assert.equal(new Set(api.placed.map(p => p.id)).size, 3);
  assert.equal(new Set(api.placed.map(p => p.order.orderRef)).size, 3);
});

test('submitting one order twice at once sends it once', async () => {
  const id = approve();
  const results = await Promise.allSettled([submitOrder(id), submitOrder(id)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(api.placed.length, 1);
  assert.equal(order(id).status, 'submitted', 'the losing call must not mark it as an error');
});

test('an IBKR sequence reset does not reuse an ID within the account', async () => {
  connect({ nextId: 50 });
  await submitted();
  connect({ nextId: 1 });
  assert.equal((await submitted('SU')).ibkr_order_id, 51);
});

for (const [name, change, pattern] of [
  ['the kill token fires', () => { ibkr._killed = true; }, /kill token/i],
  ['trading is switched off', () => { process.env.FANE_TRADING_ENABLED = 'false'; }, /disabled/],
  ['the account is no longer verified', () => { ibkr._verifiedAccount = null; }, /not been verified/],
  ['a new connection replaces the old one', () => { ibkr._api = new FakeApi(); }, /connection changed/],
]) {
  test(`nothing is sent if ${name} while waiting for an ID`, async () => {
    const id = approve();
    const pending = submitOrder(id);
    change();
    await assert.rejects(pending, pattern);
    assert.equal(api.placed.length, 0);
    assert.equal(order(id).status, 'error');
    assert.match(order(id).error_message, /^Not sent: /);
    assert.equal(order(id).ibkr_order_id, null);
  });
}

test('an order approved for another account is not sent', async () => {
  const id = approve();
  db.prepare('UPDATE orders SET account = ? WHERE id = ?').run(OLD, id);
  await assert.rejects(submitOrder(id), /different account/);
  assert.equal(api.placed.length, 0);
});

test('no reply to the ID request: not sent, marked as such', async (t) => {
  const id = approve();
  api.reqIds = () => {};
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = submitOrder(id);
  t.mock.timers.tick(10_000);
  await assert.rejects(pending, /timed out/);
  assert.equal(order(id).status, 'error');
  assert.equal(api.listenerCount('nextValidId'), 0);
});

test('placeOrder throwing marks the order unsent', async () => {
  const id = approve();
  api.placeOrder = () => { throw new Error('socket closed'); };
  await assert.rejects(submitOrder(id), /socket closed/);
  assert.equal(order(id).status, 'error');
});

// ── Listeners and reconciliation ─────────────────────────────────────────────

test('real event shapes reach the right order; stale connections do not', async () => {
  const o = await submitted();
  const exec = { execId: 'a.b.01.01', acctNumber: NEW, clientId: 1, orderId: o.ibkr_order_id,
    permId: 77, orderRef: o.order_ref, side: 'BOT', shares: 4, price: 100 };
  api.emit('execDetails', 5, { symbol: 'AAPL' }, exec);
  assert.equal(order(o.id).filled_quantity, 4);
  const old = api;
  connect();
  old.emit('execDetails', 5, { symbol: 'AAPL' }, { ...exec, execId: 'a.c.01.01' });
  assert.equal(order(o.id).filled_quantity, 4, 'the superseded connection is ignored');
  api.emit('orderStatus', o.ibkr_order_id, 'Filled', 10, 0, 101, 77, 0, 101, 1, '', 0);
  assert.equal(order(o.id).status, 'filled');
});

test('reconciliation is silent with nothing open, and uses a request-range ID otherwise', async () => {
  reconcileOpenOrders(api, NEW);
  assert.equal(api.requests.length, 0);
  await submitted();
  reconcileOpenOrders(api, NEW);
  const [, reqId, filter] = api.requests.find(r => r[0] === 'executions');
  assert.ok(isRequestId(reqId));
  assert.equal(filter.acctCode, NEW);
  api.emit('openOrderEnd');
  api.emit('execDetailsEnd', reqId);
});

test('reconciliation flags an order IBKR no longer mentions, without guessing', async () => {
  const gone = await submitted();
  const live = await submitted('SU');
  reconcileOpenOrders(api, NEW);
  const reqId = api.requests.find(r => r[0] === 'executions')[1];
  api.emit('openOrder', live.ibkr_order_id, {}, { account: NEW, clientId: 1, orderRef: live.order_ref, permId: 5 }, {});
  api.emit('openOrderEnd');
  api.emit('execDetailsEnd', nextRequestId()); // someone else's request
  const flags = () => db.prepare(`SELECT notes FROM agent_log WHERE status = 'needs_review'`).pluck().all();
  assert.equal(flags().length, 0);
  api.emit('execDetailsEnd', reqId);
  assert.equal(flags().length, 1);
  assert.match(flags()[0], new RegExp(`^Order ${gone.id}:`));
  assert.equal(order(gone.id).status, 'submitted');
  assert.equal(api.listenerCount('openOrderEnd'), 0);
});

test('a fill missed while disconnected is recovered', async () => {
  const o = await submitted();
  reconcileOpenOrders(api, NEW);
  const reqId = api.requests.find(r => r[0] === 'executions')[1];
  api.emit('execDetails', reqId, { symbol: 'AAPL' }, { execId: 'a.b.01.01', acctNumber: NEW, clientId: 1,
    orderId: o.ibkr_order_id, permId: 9, orderRef: o.order_ref, side: 'BOT', shares: 10, price: 100 });
  api.emit('execDetailsEnd', reqId);
  api.emit('openOrderEnd');
  assert.equal(order(o.id).status, 'filled');
  assert.equal(db.prepare(`SELECT COUNT(*) FROM agent_log WHERE status = 'needs_review'`).pluck().get(), 0);
});
