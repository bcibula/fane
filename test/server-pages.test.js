/**
 * The web server on a temporary database, a loopback-only random port and a
 * fake gateway: no page may show the previous account's holdings as current.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { FakeApi, NEW, OLD, legacyDb, useTempDb } from './helpers.js';
import { migrateAccountIdentity } from '../src/db/account-migration.js';
import Database from 'better-sqlite3';

useTempDb();
const legacy = legacyDb();
migrateAccountIdentity(legacy, { historicalAccount: OLD, now: 'T' });
process.env.FANE_DB_PATH += '.migrated';
await legacy.backup(process.env.FANE_DB_PATH);
legacy.close();

Object.assign(process.env, { FANE_PORT: '0', FANE_HOST: '127.0.0.1', FANE_IBKR_ACCOUNT: NEW, ANTHROPIC_API_KEY: 'unused' });
const { default: ibkr } = await import('../src/ibkr/connection.js');
const apis = [];
ibkr._createApi = () => {
  const api = new FakeApi({ accounts: null });
  api.download = () => {
    api.emit('updateAccountValue', 'NetLiquidation', '1000000', 'CAD', NEW);
    api.emit('accountDownloadEnd', NEW);
  };
  apis.push(api);
  return api;
};
const { server } = await import('../src/web/server.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const page = async (p) => { const r = await fetch(base + p); return { status: r.status, text: await r.text() }; };
const db = new Database(process.env.FANE_DB_PATH);
const count = (t) => db.prepare(`SELECT COUNT(*) FROM ${t}`).pluck().get();
const approve = (id) => fetch(`${base}/api/signals/${id}/approve`, { method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ counter_argument: 'x', conviction_level: 'low', quantity: 1 }) });
after(() => { ibkr.disconnect(); db.close(); server.close(); server.closeAllConnections(); });

test('before verification nothing is saved and old holdings are not shown', async () => {
  const before = count('account_snapshots');
  for (const p of ['/', '/positions']) {
    const r = await page(p);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(r.text, /AAPL|>SU</, p);
  }
  assert.equal(count('account_snapshots'), before);
});

test('once verified, Positions saves a confirmed zero and Home shows it in CAD', async () => {
  apis[0].emit('managedAccounts', NEW);
  assert.equal((await page('/positions')).status, 200);
  const row = db.prepare('SELECT * FROM account_snapshots ORDER BY id DESC LIMIT 1').get();
  assert.deepEqual([row.account, row.account_source, row.position_count, row.currency], [NEW, 'recorded', 0, 'CAD']);
  const home = await page('/');
  assert.match(home.text, /1,000,000 CAD/);
  assert.doesNotMatch(home.text, /AAPL/);
});

test('Trades keeps the previous account in its own labelled section', async () => {
  const { status, text } = await page('/trades');
  assert.equal(status, 200);
  assert.match(text, /Historical record/);
  assert.match(text, /AAPL/);
});

test('approving over HTTP with trading off returns 503 and leaves the signal pending', async () => {
  const id = db.prepare(`INSERT INTO signals (fired_at, ticker, direction, status) VALUES ('t', 'NVDA', 'BUY', 'pending')`).run().lastInsertRowid;
  const orders = count('orders');
  delete process.env.FANE_TRADING_ENABLED;
  const r = await approve(id);
  assert.equal(r.status, 503);
  assert.match(await r.text(), /still pending/);
  assert.equal(count('orders'), orders);
  assert.equal(db.prepare('SELECT status FROM signals WHERE id = ?').pluck().get(id), 'pending');
  assert.equal(apis[0].placed.length, 0);
  assert.equal((await page('/signals')).status, 200);
});
