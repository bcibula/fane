/**
 * src/ibkr/approval.js
 *
 * Records a human approval. Extracted from server.js so it can be tested
 * without starting the web server.
 *
 * Every check runs before anything is written, and the signal, order and log
 * rows are saved together — a refused approval leaves the signal pending.
 */

import { now } from '../utils/time.js';
import { tradingBlockReason } from './trading-guard.js';

export class ApprovalError extends Error {
  constructor(httpStatus, message) {
    super(message);
    this.httpStatus = httpStatus;
  }
}

/** @returns {number} the new orders.id, status 'pending' */
export function recordApproval(db, ibkr, signalId, body) {
  const { counter_argument, conviction_level, quantity, human_note } = body ?? {};
  const counter = typeof counter_argument === 'string' ? counter_argument.trim() : '';
  const note = (typeof human_note === 'string' && human_note.trim()) || null;
  const qty = Number(quantity);

  if (!counter) throw new ApprovalError(400, 'Counter-argument is required.');
  if (!['low', 'medium', 'high'].includes(conviction_level)) {
    throw new ApprovalError(400, 'Conviction level must be low, medium, or high.');
  }
  if (!Number.isInteger(qty) || qty < 1) {
    throw new ApprovalError(400, 'Quantity must be a positive whole number.');
  }

  return db.transaction(() => {
    const signal = db.prepare('SELECT * FROM signals WHERE id = ?').get(signalId);
    if (!signal) throw new ApprovalError(404, 'Signal not found.');
    if (signal.status !== 'pending') {
      throw new ApprovalError(409, `Signal is already ${signal.status}.`);
    }

    const account = ibkr.verifiedAccount;
    const blocked = tradingBlockReason(ibkr, { account, direction: signal.direction });
    if (blocked) {
      throw new ApprovalError(503, `Not approved. ${blocked} The signal is still pending.`);
    }

    const at = now();
    db.prepare(`
      UPDATE signals
      SET status = 'approved', acted_on = 1, acted_on_at = ?,
          counter_argument = ?, conviction_level = ?, human_note = ?
      WHERE id = ?
    `).run(at, counter, conviction_level, note, signalId);

    const orderId = db.prepare(`
      INSERT INTO orders
        (signal_id, ticker, direction, order_type, quantity,
         counter_argument, conviction_level, human_note,
         approved_at, status, created_at, account, account_source)
      VALUES (?, ?, ?, 'MKT', ?, ?, ?, ?, ?, 'pending', ?, ?, 'recorded')
    `).run(signalId, signal.ticker, signal.direction, qty, counter,
      conviction_level, note, at, at, account).lastInsertRowid;

    // Action and inaction are logged the same way — Principle 4
    db.prepare(`
      INSERT INTO agent_log (run_at, run_type, status, notes)
      VALUES (?, 'signal_approval', 'approved', ?)
    `).run(at, `Signal ${signalId} approved — ${signal.ticker} ${signal.direction} x${qty} — order ${orderId} queued`);

    return Number(orderId);
  }).immediate();
}
