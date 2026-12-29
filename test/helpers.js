// Shared test fixtures. Everything runs on temporary databases and fake IBKR
// connections; nothing here can open a socket or touch Fane's own database.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import Database from 'better-sqlite3';
import { initDb, migrateDb, getDb } from '../src/db/schema.js';

export const OLD = 'DU7000001';
export const NEW = 'DU7000002';

/** Point getDb() at a fresh database for this process. */
export function useTempDb() {
  const dir = mkdtempSync(path.join(tmpdir(), 'fane-test-'));
  process.env.FANE_DB_PATH = path.join(dir, 'test.db');
  initDb();
  migrateDb();
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  return () => getDb();
}

/** The schema as it was before account identity existed, with sample history. */
export function legacyDb({ snapshotsWithoutPositions = 1 } = {}) {
  const full = new Database(process.env.FANE_DB_PATH, { readonly: true });
  const added = /,\s*(account|account_source|position_count|ibkr_client_id|ibkr_perm_id|order_ref|order_id) (TEXT|INTEGER)( REFERENCES orders\(id\))?/g;
  const ddl = full.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table'
    AND name NOT LIKE 'sqlite_%' AND name <> 'order_executions'`).all()
    .map(t => (['orders', 'trades', 'account_snapshots'].includes(t.name) ? t.sql.replace(added, '') : t.sql));
  full.close();

  const db = new Database(':memory:');
  db.pragma('recursive_triggers = ON');
  db.exec(ddl.join(';\n'));
  for (let i = 1; i <= snapshotsWithoutPositions; i++) {
    db.prepare(`INSERT INTO account_snapshots (snapshot_at, net_liquidation, currency) VALUES (?, 1000, 'CAD')`).run(`2026-05-0${i}T00:00:00Z`);
  }
  db.prepare(`INSERT INTO account_snapshots (snapshot_at, net_liquidation, currency) VALUES ('2026-06-01T00:00:00Z', 1000, 'CAD')`).run();
  for (const [i, ticker] of ['AAPL', 'SU'].entries()) {
    const id = i + 1;
    db.prepare(`INSERT INTO signals (id, fired_at, ticker, direction, status, human_note) VALUES (?, 't', ?, 'BUY', 'approved', 'why')`).run(id, ticker);
    db.prepare(`INSERT INTO orders (id, signal_id, ticker, direction, quantity, counter_argument, approved_at, created_at,
      ibkr_order_id, status, filled_at, filled_price, filled_quantity)
      VALUES (?, ?, ?, 'BUY', 10, 'bear', 't', 't', ?, 'filled', ?, 100.5, 10)`).run(id, id, ticker, id, `f${id}`);
    db.prepare(`INSERT INTO trades (signal_id, ticker, direction, entry_date, entry_price, position_size) VALUES (?, ?, 'BUY', ?, 100.5, 10)`).run(id, ticker, `f${id}`);
    db.prepare(`INSERT INTO positions (snapshot_at, account, symbol, position, avg_cost) VALUES ('2026-06-01T00:00:00Z', ?, ?, 10, 100.5)`).run(OLD, ticker);
  }
  return db;
}

/** A fake IBApi. `accounts` is what IBKR reports; null means it stays silent. */
export class FakeApi extends EventEmitter {
  constructor({ accounts = NEW, nextId = 1 } = {}) {
    super();
    Object.assign(this, { accounts, nextId, placed: [], requests: [], disconnected: false });
  }
  connect() {
    this.emit('connected');                    // same order as the real library
    if (this.accounts !== null) this.emit('managedAccounts', this.accounts);
  }
  disconnect() { this.disconnected = true; }
  reqIds() { queueMicrotask(() => this.emit('nextValidId', this.nextId)); }
  placeOrder(id, contract, order) { this.placed.push({ id, contract, order }); }
  reqExecutions(id, filter) { this.requests.push(['executions', id, filter]); }
  reqOpenOrders() { this.requests.push(['openOrders']); }
  reqCurrentTime() { this.emit('currentTime', 1); }
  reqAccountUpdates(subscribe) { if (subscribe) this.download?.(); }
  reqPositions() { this.emit('positionEnd'); }
  cancelPositions() {}
  reqContractDetails(id) { queueMicrotask(() => this.emit('contractDetailsEnd', id)); }
}
