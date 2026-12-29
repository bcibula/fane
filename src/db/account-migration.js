/**
 * src/db/account-migration.js
 *
 * One-off attribution of pre-existing records to the account that produced
 * them. Everything, including verification, happens in a single transaction:
 * if any check fails the database is left exactly as it was.
 *
 * Original columns are never written. That is proved, not assumed: every
 * original column of every table is fingerprinted before and after.
 */

import { createHash } from 'node:crypto';
import {
  ACCOUNT_COLUMNS, addAccountColumns, addAccountProtections, isAccountSchemaReady
} from './account-schema.js';

export const MIGRATION_RUN_TYPE = 'account_migration';

const ADDED = new Set(ACCOUNT_COLUMNS.map(([t, c]) => `${t}.${c}`));

/** SHA-256 per table over every original column, in rowid order. */
export function fingerprint(db) {
  const tables = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'order_executions'
    ORDER BY name`).pluck().all();
  const out = {};
  for (const table of tables) {
    const cols = db.pragma(`table_info(${table})`).map(c => c.name)
      .filter(c => !ADDED.has(`${table}.${c}`));
    // The migration's own log row is the one legitimate addition.
    const where = table === 'agent_log' ? `WHERE run_type IS NOT '${MIGRATION_RUN_TYPE}'` : '';
    const hash = createHash('sha256');
    let rows = 0;
    // typeof() keeps 1 and 1.0 (INTEGER vs REAL) distinguishable.
    const select = cols.flatMap(c => [`"${c}"`, `typeof("${c}")`]).join(', ');
    for (const row of db.prepare(`SELECT rowid, ${select} FROM "${table}" ${where} ORDER BY rowid`).raw().iterate()) {
      hash.update(JSON.stringify(row)).update('\n');
      rows++;
    }
    out[table] = { rows, sha256: hash.digest('hex') };
  }
  return out;
}

const countBySource = (db, table) => Object.fromEntries(
  db.prepare(`SELECT account_source, COUNT(*) FROM ${table}
              WHERE account_source IN ('derived', 'inferred') GROUP BY 1`).raw().all());

export function attributionCounts(db) {
  return {
    account_snapshots: countBySource(db, 'account_snapshots'),
    orders: countBySource(db, 'orders'),
    trades: countBySource(db, 'trades'),
  };
}

function check(ok, message) {
  if (!ok) throw new Error(`Account migration aborted: ${message}`);
}

/**
 * @param {Database} db
 * @param {{historicalAccount: string, now: string, beforeCommit?: Function}} opts
 *   beforeCommit is a test hook for proving rollback.
 */
export function migrateAccountIdentity(db, { historicalAccount, now, beforeCommit }) {
  check(/^DU[A-Z]?\d{5,}$/.test(historicalAccount ?? ''), 'historical account ID is missing or malformed');

  return db.transaction(() => {
    const done = db.prepare(`SELECT 1 FROM agent_log WHERE run_type = ? AND status = 'success'`)
      .get(MIGRATION_RUN_TYPE);
    if (done) {
      check(isAccountSchemaReady(db), 'marked complete, but the account schema is incomplete');
      return { changed: false, counts: attributionCounts(db) };
    }

    const before = fingerprint(db);

    // ── Preconditions ────────────────────────────────────────────────────
    const accounts = db.prepare(`SELECT DISTINCT account FROM positions`).pluck().all();
    check(accounts.length === 1 && accounts[0] === historicalAccount,
      `positions must all belong to ${historicalAccount}`);
    check(db.prepare(`SELECT COUNT(*) FROM orders WHERE status IN ('pending', 'submitted')`).pluck().get() === 0,
      'there are unresolved orders; settle them first');

    addAccountColumns(db);
    for (const t of ['account_snapshots', 'orders', 'trades']) {
      check(db.prepare(`SELECT COUNT(*) FROM ${t} WHERE account IS NOT NULL`).pluck().get() === 0,
        `${t} already contains account values`);
    }

    // ── Attribution ──────────────────────────────────────────────────────
    // A snapshot saved with position rows shares their timestamp, and those
    // rows recorded the account. The rest have no account-specific record.
    db.prepare(`
      UPDATE account_snapshots SET account = @a, account_source =
        CASE WHEN EXISTS (SELECT 1 FROM positions p
                          WHERE p.snapshot_at = account_snapshots.snapshot_at AND p.account = @a)
             THEN 'derived' ELSE 'inferred' END`).run({ a: historicalAccount });
    // Quantities reconcile with recorded holdings, but no order or trade ever
    // recorded an account, so these stay 'inferred'.
    db.prepare(`UPDATE orders SET account = ?, account_source = 'inferred'`).run(historicalAccount);
    db.prepare(`
      UPDATE trades SET account = ?, account_source = 'inferred',
        order_id = (SELECT o.id FROM orders o
                    WHERE o.signal_id = trades.signal_id AND o.ticker = trades.ticker
                      AND o.filled_at = trades.entry_date
                      AND o.filled_quantity = trades.position_size
                      AND o.filled_price = trades.entry_price)`).run(historicalAccount);
    check(db.prepare(`SELECT COUNT(*) FROM trades WHERE order_id IS NULL`).pluck().get() === 0,
      'a trade has no matching order');

    addAccountProtections(db);

    // ── Verification ─────────────────────────────────────────────────────
    const after = fingerprint(db);
    check(JSON.stringify(after) === JSON.stringify(before), 'an original value changed');
    check(isAccountSchemaReady(db), 'account schema is incomplete');
    check(db.pragma('foreign_key_check').length === 0, 'foreign key violations');
    check(db.pragma('integrity_check', { simple: true }) === 'ok', 'integrity check failed');

    const counts = attributionCounts(db);
    db.prepare(`INSERT INTO agent_log (run_at, run_type, status, notes) VALUES (?, ?, 'success', ?)`)
      .run(now, MIGRATION_RUN_TYPE, JSON.stringify({ historicalAccount, counts }));

    beforeCommit?.();
    return { changed: true, counts, fingerprint: after };
  }).immediate();
}
