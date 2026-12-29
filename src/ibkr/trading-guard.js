/**
 * src/ibkr/trading-guard.js
 *
 * The single answer to "may Fane send this order right now?". Checked before
 * an approval is recorded and again immediately before the order is sent.
 */

import { getExpectedAccount, isTradingEnabled } from '../config/account.js';

/**
 * @param {object} ibkr     connection singleton
 * @param {object} [order]  { account, direction } when an order exists
 * @returns {string|null}   why trading is blocked, or null if allowed
 */
export function tradingBlockReason(ibkr, order) {
  if (order && order.direction !== 'BUY') {
    return 'SELL orders are blocked until closing a position is implemented.';
  }
  if (ibkr.isKilled) return 'The kill token is active.';
  if (!isTradingEnabled()) return 'Trading is disabled (FANE_TRADING_ENABLED is not "true").';
  if (!ibkr.isConnected) return 'IBKR is not connected.';
  const account = ibkr.verifiedAccount;
  if (!account || account !== getExpectedAccount()) {
    return 'The connected IBKR account has not been verified.';
  }
  if (order && order.account !== account) {
    return 'The order belongs to a different account.';
  }
  return null;
}
