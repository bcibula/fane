/**
 * src/db/portfolio.js
 *
 * Saved portfolio state for one account. Shared by Home and the briefings so
 * that no reader can fall back to another account's holdings.
 */

import { isAccountSchemaReady } from './account-schema.js';

/**
 * Save a completed IBKR retrieval: the snapshot row and all of its positions,
 * or nothing. Only call this with a snapshot that resolved successfully.
 */
export function savePortfolioSnapshot(db, snapshot) {
  const v = snapshot.accountValues;
  const netLiq = v?.NetLiquidation;
  if (!snapshot.account || !Array.isArray(snapshot.positions)
      || netLiq?.value == null || !netLiq.currency) {
    throw new Error('Refusing to save an incomplete portfolio snapshot.');
  }
  if (snapshot.positions.some(p => p.account !== snapshot.account)) {
    throw new Error('Refusing to save a snapshot that mixes accounts.');
  }

  db.transaction(() => {
    db.prepare(`
      INSERT INTO account_snapshots
        (snapshot_at, net_liquidation, total_cash, buying_power, available_funds,
         unrealized_pnl, realized_pnl, gross_position_value, currency,
         account, account_source, position_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded', ?)
    `).run(
      snapshot.fetchedAt,
      netLiq.value,
      v.TotalCashValue?.value     ?? null,
      v.BuyingPower?.value        ?? null,
      v.AvailableFunds?.value     ?? null,
      v.UnrealizedPnL?.value      ?? null,
      v.RealizedPnL?.value        ?? null,
      v.GrossPositionValue?.value ?? null,
      netLiq.currency,
      snapshot.account,
      snapshot.positions.length
    );
    const insert = db.prepare(`
      INSERT INTO positions
        (snapshot_at, account, symbol, sec_type, currency, exchange,
         con_id, position, avg_cost, market_value, unrealized_pnl)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const p of snapshot.positions) {
      insert.run(snapshot.fetchedAt, p.account, p.symbol, p.secType, p.currency,
        p.exchange, p.conId, p.position, p.avgCost, p.marketValue, p.unrealizedPnl);
    }
  })();
}

const UNKNOWN = Object.freeze({ state: 'unknown', asOf: null, snapshot: null, positions: [] });

/**
 * Latest saved portfolio for one account.
 *   state 'unknown'  — nothing trustworthy saved; say so, never assume zero
 *   state 'empty'    — a completed retrieval confirmed zero positions
 *   state 'holdings' — a completed retrieval with positions
 */
export function getCurrentPortfolio(db, account) {
  if (!account || !isAccountSchemaReady(db)) return UNKNOWN;
  const snapshot = db.prepare(`
    SELECT * FROM account_snapshots WHERE account = ? ORDER BY snapshot_at DESC, id DESC LIMIT 1
  `).get(account);
  if (!snapshot || snapshot.position_count == null) return UNKNOWN;

  const positions = db.prepare(`
    SELECT * FROM positions WHERE account = ? AND snapshot_at = ? ORDER BY symbol
  `).all(account, snapshot.snapshot_at);
  if (positions.length !== snapshot.position_count) return UNKNOWN;

  return {
    state: positions.length === 0 ? 'empty' : 'holdings',
    asOf: snapshot.snapshot_at, snapshot, positions
  };
}

/** Portfolio wording for the briefing prompt. Never includes the account ID. */
export function describePortfolio(portfolio, labelFor = (s) => s) {
  if (portfolio?.state === 'holdings') {
    return `Current paper positions (as of ${portfolio.asOf}):\n` + portfolio.positions
      .map(p => `- ${labelFor(p.symbol)}: ${p.position} shares @ avg $${p.avg_cost}`).join('\n');
  }
  if (portfolio?.state === 'empty') {
    return `Current paper positions (as of ${portfolio.asOf}):\nNo open positions.`;
  }
  return 'Current paper positions: UNKNOWN. No portfolio has been recorded for the current paper account.\n'
    + 'Say that holdings are unavailable. Do not name any holdings, and do not say the portfolio is empty.';
}
