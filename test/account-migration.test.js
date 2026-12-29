/** Account schema, migration, history protection and saved-portfolio reads. */
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { NEW, OLD, legacyDb, useTempDb } from './helpers.js';
import { migrateAccountIdentity, fingerprint } from '../src/db/account-migration.js';
import { isAccountSchemaReady } from '../src/db/account-schema.js';
import { describePortfolio, getCurrentPortfolio, savePortfolioSnapshot } from '../src/db/portfolio.js';

const openFresh = useTempDb();
let db;
beforeEach(() => { db = legacyDb({ snapshotsWithoutPositions: 3 }); });
after(() => db.close());

const migrate = (extra = {}) => migrateAccountIdentity(db, { historicalAccount: OLD, now: 'T', ...extra });
const dump = () => JSON.stringify([
  db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all(), fingerprint(db)]);

test('the legacy fixture really lacks account identity', () => {
  assert.equal(isAccountSchemaReady(db), false);
  assert.ok(!db.pragma('table_info(orders)').some(c => c.name === 'account'));
});

test('migration labels records, links trades and leaves every original value alone', () => {
  const before = fingerprint(db);
  const r = migrate();
  assert.equal(r.changed, true);
  assert.deepEqual(r.counts, {
    account_snapshots: { derived: 1, inferred: 3 }, orders: { inferred: 2 }, trades: { inferred: 2 } });
  assert.deepEqual(fingerprint(db), before);
  assert.deepEqual(db.prepare('SELECT signal_id, order_id FROM trades').raw().all(), [[1, 1], [2, 2]]);
  assert.equal(isAccountSchemaReady(db), true);
});

test('repeating the migration changes nothing', () => {
  migrate();
  const before = dump();
  assert.equal(migrate().changed, false);
  assert.equal(dump(), before);
});

test('a failure at the last step restores data and schema completely', () => {
  const before = dump();
  assert.throws(() => migrate({ beforeCommit: () => { throw new Error('boom'); } }), /boom/);
  assert.equal(dump(), before);
  assert.equal(isAccountSchemaReady(db), false);
  assert.equal(migrate().changed, true);
});

for (const [name, sql, pattern] of [
  ['positions from two accounts', `INSERT INTO positions (snapshot_at, account, symbol, position, avg_cost) VALUES ('x', '${NEW}', 'A', 1, 1)`, /must all belong/],
  ['an unresolved order', `UPDATE orders SET status = 'submitted' WHERE id = 1`, /unresolved orders/],
  ['a trade with no matching order', `UPDATE trades SET entry_price = 1 WHERE id = 1`, /no matching order/],
]) {
  test(`migration refuses: ${name}`, () => {
    db.exec(sql);
    const before = dump();
    assert.throws(() => migrate(), pattern);
    assert.equal(dump(), before);
  });
}
test('migration refuses a missing or malformed account', () => {
  for (const historicalAccount of [undefined, '', 'U1234567']) assert.throws(() => migrate({ historicalAccount }), /malformed/);
});

test('historical records cannot be changed, deleted or replaced', () => {
  migrate();
  const before = dump();
  for (const sql of [
    `UPDATE orders SET filled_price = 1 WHERE id = 1`,
    `UPDATE orders SET status = 'cancelled' WHERE id = 1`,
    `UPDATE orders SET account_source = 'recorded'`,
    `DELETE FROM orders WHERE id = 1`,
    `INSERT OR REPLACE INTO orders SELECT * FROM orders WHERE id = 1`,
    `UPDATE trades SET entry_price = 1 WHERE id = 1`,
    `UPDATE trades SET exit_date = 'x', pnl = 5 WHERE id = 1`,
    `UPDATE trades SET thesis = 'better' WHERE id = 1`,
    `UPDATE trades SET post_mortem = 'ok', entry_price = 1 WHERE id = 1`,
    `DELETE FROM trades`,
    `INSERT OR REPLACE INTO trades SELECT * FROM trades WHERE id = 1`,
    `UPDATE signals SET human_note = 'x' WHERE id = 1`,
    `DELETE FROM signals WHERE id = 1`,
    `UPDATE positions SET position = 0`,
    `DELETE FROM positions`,
    `UPDATE account_snapshots SET net_liquidation = 1`,
    `DELETE FROM account_snapshots`,
  ]) assert.throws(() => db.exec(sql), /read-only|append-only|cannot change status|UNIQUE/, sql);
  assert.equal(dump(), before);
});

test('post-mortem notes and outcome on historical trades stay editable', () => {
  migrate();
  db.exec(`UPDATE trades SET post_mortem = 'first' WHERE id = 1`);
  db.exec(`UPDATE trades SET post_mortem = 'second', outcome = 'lesson' WHERE id = 1`);
  assert.equal(db.prepare('SELECT post_mortem FROM trades WHERE id = 1').pluck().get(), 'second');
});

test('a new database gets the full schema; an existing one is only changed deliberately', () => {
  const fresh = openFresh();
  assert.equal(isAccountSchemaReady(fresh), true);
  assert.equal(fresh.pragma('recursive_triggers', { simple: true }), 1);
  fresh.close();
});

// ── Saved portfolio ──────────────────────────────────────────────────────────

const snap = (positions, over = {}) => ({ account: NEW, fetchedAt: '2027-01-04T15:00:00Z', positions,
  accountValues: { NetLiquidation: { value: 1e6, currency: 'CAD' } }, ...over });
const pos = (symbol, account = NEW) => ({ account, symbol, secType: 'STK', currency: 'USD', exchange: 'SMART',
  conId: 1, position: 3, avgCost: 10, marketValue: 30, unrealizedPnl: 0 });

test('before the first retrieval the new account is unknown — never empty, never the old holdings', () => {
  migrate();
  const p = getCurrentPortfolio(db, NEW);
  assert.equal(p.state, 'unknown');
  assert.deepEqual(p.positions, []);
  const text = describePortfolio(p);
  assert.match(text, /UNKNOWN/);
  assert.doesNotMatch(text, /AAPL|No open positions/);
});
test('a confirmed zero is recorded as empty and holdings as holdings', () => {
  migrate();
  savePortfolioSnapshot(db, snap([]));
  assert.equal(getCurrentPortfolio(db, NEW).state, 'empty');
  assert.match(describePortfolio(getCurrentPortfolio(db, NEW)), /No open positions/);
  savePortfolioSnapshot(db, snap([pos('XYZ')], { fetchedAt: '2027-01-04T16:00:00Z' }));
  const p = getCurrentPortfolio(db, NEW);
  assert.equal(p.state, 'holdings');
  assert.deepEqual(p.positions.map(x => x.symbol), ['XYZ']);
  assert.ok(!describePortfolio(p).includes(NEW), 'the account ID stays out of the prompt');
});
test('incomplete or mixed-account snapshots save nothing', () => {
  migrate();
  const before = dump();
  for (const bad of [snap([], { accountValues: {} }), snap(undefined), snap([], { account: null }),
    snap([pos('XYZ', OLD)]), snap([pos(null)])]) assert.throws(() => savePortfolioSnapshot(db, bad));
  assert.equal(dump(), before);
});
test('a snapshot whose position rows do not add up is unknown', () => {
  migrate();
  db.prepare(`INSERT INTO account_snapshots (snapshot_at, currency, account, account_source, position_count) VALUES ('2028', 'CAD', ?, 'recorded', 2)`).run(NEW);
  assert.equal(getCurrentPortfolio(db, NEW).state, 'unknown');
});
test('an unmigrated database or an unset account reads as unknown', () => {
  assert.equal(getCurrentPortfolio(db, OLD).state, 'unknown');
  migrate();
  assert.equal(getCurrentPortfolio(db, null).state, 'unknown');
});
test('every historical trade column is protected except the two review fields', () => {
  migrate();
  const editable = db.pragma('table_info(trades)').map(c => c.name).filter(c => {
    try { db.exec(`UPDATE trades SET "${c}" = "${c}" WHERE id = 1`); return true; } catch { return false; }
  });
  assert.deepEqual(editable.sort(), ['outcome', 'post_mortem']);
});

for (const alias of ['id', 'rowid', '_rowid_', 'oid', 'ROWID', '"rowid"']) {
  test(`a historical trade cannot be renumbered through ${alias}, alone or with a permitted edit`, () => {
    migrate();
    const before = dump();
    for (const sql of [
      `UPDATE trades SET ${alias} = 9001 WHERE id = 1`,
      `UPDATE trades SET ${alias} = ${alias} + 9000`,
      `UPDATE trades SET outcome = 'x', ${alias} = 9001 WHERE id = 1`,
      `UPDATE trades SET ${alias} = 9001, post_mortem = 'x' WHERE id = 1`,
      `UPDATE trades SET post_mortem = 'x', outcome = 'y', ${alias} = 9001 WHERE id = 1`,
      `UPDATE OR REPLACE trades SET ${alias} = 2 WHERE id = 1`,
      `UPDATE OR IGNORE trades SET ${alias} = 9001 WHERE id = 1`,
    ]) assert.throws(() => db.exec(sql), /read-only|cannot be renumbered/, sql);
    assert.equal(dump(), before, 'including the narrative half of a combined edit');

    db.exec(`UPDATE trades SET post_mortem = 'note', outcome = 'lesson' WHERE ${alias} = 1`);
    assert.deepEqual(db.prepare('SELECT id, post_mortem, outcome FROM trades').raw().all(),
      [[1, 'note', 'lesson'], [2, null, null]]);
  });
}

test('a database missing the renumbering protection is not ready for IBKR', () => {
  migrate();
  db.exec('DROP TRIGGER trades_history_no_renumber');
  assert.equal(isAccountSchemaReady(db), false);
});
