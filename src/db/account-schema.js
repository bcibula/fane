/**
 * src/db/account-schema.js
 *
 * Account identity for orders, trades and account snapshots, plus the
 * constraints and triggers that keep one account's events away from another
 * account's records.
 *
 * Applied automatically only to a brand-new database (initDb). An existing
 * database gets it from scripts/migrate-account-identity.js, run deliberately
 * — never as a side effect of starting Fane.
 *
 * account_source values:
 *   recorded  — written by Fane from the verified connection
 *   derived   — follows from rows that did record the account
 *   inferred  — attributed by judgement; no account-specific record exists
 */

export const ACCOUNT_COLUMNS = [
  ['account_snapshots', 'account',        'TEXT'],
  ['account_snapshots', 'account_source', 'TEXT'],
  // Number of position rows saved with this snapshot. NULL = not recorded
  // (historical). Lets a reader tell a confirmed zero from missing data.
  ['account_snapshots', 'position_count', 'INTEGER'],
  ['orders', 'account',        'TEXT'],
  ['orders', 'account_source', 'TEXT'],
  ['orders', 'ibkr_client_id', 'INTEGER'],
  ['orders', 'ibkr_perm_id',   'INTEGER'],
  ['orders', 'order_ref',      'TEXT'],
  ['trades', 'account',        'TEXT'],
  ['trades', 'account_source', 'TEXT'],
  ['trades', 'order_id',       'INTEGER REFERENCES orders(id)'],
];

function hasColumn(db, table, column) {
  return db.pragma(`table_info(${table})`).some(c => c.name === column);
}

export function isAccountSchemaReady(db) {
  const object = db.prepare(`SELECT 1 FROM sqlite_master WHERE type = ? AND name = ?`);
  return ACCOUNT_COLUMNS.every(([t, c]) => hasColumn(db, t, c))
    && PROTECTIONS.every(([type, name]) => object.get(type, name) !== undefined);
}

export function addAccountColumns(db) {
  for (const [table, column, definition] of ACCOUNT_COLUMNS) {
    if (!hasColumn(db, table, column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
}

const abort = (msg) => `BEGIN SELECT RAISE(ABORT, '${msg}'); END`;
const HISTORICAL = `OLD.account_source IN ('derived', 'inferred')`;

const PROTECTIONS = [
  // One row per IBKR execution report, never edited. A correction arrives as a
  // new exec_id sharing base_id with a higher revision; totals are always
  // computed from the latest revision of each base_id.
  ['table', 'order_executions', `
    CREATE TABLE IF NOT EXISTS order_executions (
      exec_id      TEXT PRIMARY KEY,
      base_id      TEXT NOT NULL,
      revision     INTEGER NOT NULL,
      order_id     INTEGER NOT NULL REFERENCES orders(id),
      account      TEXT NOT NULL,
      ibkr_perm_id INTEGER,
      shares       REAL NOT NULL,
      price        REAL NOT NULL,
      exec_time    TEXT,             -- as reported by IBKR
      received_at  TEXT NOT NULL     -- from time.js
    )`],
  ['index', 'idx_order_executions_order',
    `CREATE INDEX IF NOT EXISTS idx_order_executions_order ON order_executions(order_id)`],

  // IBKR order IDs are unique only within an account + API client.
  ['index', 'ux_orders_ibkr_identity', `
    CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_ibkr_identity
    ON orders(account, ibkr_client_id, ibkr_order_id)
    WHERE ibkr_order_id IS NOT NULL AND ibkr_client_id IS NOT NULL`],
  ['index', 'ux_orders_perm_id', `
    CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_perm_id
    ON orders(account, ibkr_perm_id) WHERE ibkr_perm_id IS NOT NULL`],
  ['index', 'ux_orders_order_ref', `
    CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_order_ref
    ON orders(order_ref) WHERE order_ref IS NOT NULL`],
  ['index', 'ux_trades_order_id', `
    CREATE UNIQUE INDEX IF NOT EXISTS ux_trades_order_id
    ON trades(order_id) WHERE order_id IS NOT NULL`],

  // A filled order stays filled, whichever account it belongs to.
  ['trigger', 'orders_filled_is_final', `
    CREATE TRIGGER IF NOT EXISTS orders_filled_is_final
    BEFORE UPDATE OF status ON orders
    WHEN OLD.status = 'filled' AND NEW.status IS NOT 'filled'
    ${abort('a filled order cannot change status')}`],

  // Historical orders and trades are read-only. post_mortem and outcome are
  // deliberately absent from the trades column list so reviews can still be
  // written against old trades.
  ['trigger', 'orders_history_no_update', `
    CREATE TRIGGER IF NOT EXISTS orders_history_no_update
    BEFORE UPDATE ON orders WHEN ${HISTORICAL}
    ${abort('historical orders are read-only')}`],
  ['trigger', 'orders_history_no_delete', `
    CREATE TRIGGER IF NOT EXISTS orders_history_no_delete
    BEFORE DELETE ON orders WHEN ${HISTORICAL}
    ${abort('historical orders are read-only')}`],
  ['trigger', 'trades_history_no_update', `
    CREATE TRIGGER IF NOT EXISTS trades_history_no_update
    BEFORE UPDATE OF id, signal_id, ticker, direction, entry_date, entry_price,
      position_size, exit_date, exit_price, pnl, thesis, account,
      account_source, order_id ON trades
    WHEN ${HISTORICAL}
    ${abort('historical trades are read-only except post_mortem and outcome')}`],
  // A column list matches names as written, so "UPDATE OF id" misses SQLite's
  // aliases for the same value (rowid, _rowid_, oid). Compare the value itself.
  ['trigger', 'trades_history_no_renumber', `
    CREATE TRIGGER IF NOT EXISTS trades_history_no_renumber
    BEFORE UPDATE ON trades WHEN ${HISTORICAL} AND NEW.id IS NOT OLD.id
    ${abort('historical trades cannot be renumbered')}`],
  ['trigger', 'trades_history_no_delete', `
    CREATE TRIGGER IF NOT EXISTS trades_history_no_delete
    BEFORE DELETE ON trades WHEN ${HISTORICAL}
    ${abort('historical trades are read-only')}`],

  // The decision record behind a historical order.
  ...['UPDATE', 'DELETE'].map(op => ['trigger', `signals_history_no_${op.toLowerCase()}`, `
    CREATE TRIGGER IF NOT EXISTS signals_history_no_${op.toLowerCase()}
    BEFORE ${op} ON signals
    WHEN EXISTS (SELECT 1 FROM orders o WHERE o.signal_id = OLD.id
                 AND o.account_source IN ('derived', 'inferred'))
    ${abort('signals behind historical orders are read-only')}`]),

  // Point-in-time records: append-only for every account.
  ...['positions', 'account_snapshots', 'order_executions'].flatMap(table =>
    ['UPDATE', 'DELETE'].map(op => ['trigger', `${table}_no_${op.toLowerCase()}`, `
      CREATE TRIGGER IF NOT EXISTS ${table}_no_${op.toLowerCase()}
      BEFORE ${op} ON ${table}
      ${abort(`${table} is append-only`)}`])),
];

export function addAccountProtections(db) {
  for (const [, , sql] of PROTECTIONS) db.exec(sql);
}

export function applyAccountSchema(db) {
  addAccountColumns(db);
  addAccountProtections(db);
}
