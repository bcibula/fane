/**
 * src/config/account.js
 *
 * The one place that decides which IBKR account Fane may use and whether it
 * may send orders. Both settings fail closed.
 *
 * Read lazily, never at import time: server.js calls dotenv's config() in its
 * module body, which runs after all of its imports have been evaluated.
 *
 *   FANE_IBKR_ACCOUNT     exact paper account ID. Missing or not shaped like a
 *                         paper ID => IBKR stays disconnected.
 *   FANE_TRADING_ENABLED  orders are blocked unless this is exactly "true".
 */

// Paper IDs seen on this system start with "DU". The shape check is a second
// line of defence against a live ID being configured by mistake; the exact
// match against IBKR's own account list is the real control.
const PAPER_ACCOUNT_SHAPE = /^DU[A-Z]?\d{5,}$/;

export function getExpectedAccount(env = process.env) {
  const value = env.FANE_IBKR_ACCOUNT?.trim();
  return value && PAPER_ACCOUNT_SHAPE.test(value) ? value : null;
}

export function isTradingEnabled(env = process.env) {
  return env.FANE_TRADING_ENABLED === 'true';
}

// Account IDs in logs and alerts are masked: an unexpected ID may well be the
// live account's.
export function maskAccount(id) {
  const s = String(id ?? '');
  return s.length <= 4 ? '****' : `${s.slice(0, 2)}***${s.slice(-2)}`;
}
