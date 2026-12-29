/**
 * src/ibkr/refresh.js
 *
 * Fetch the live portfolio and save it. One retrieval at a time: IBKR allows a
 * single account-updates subscription, so a second overlapping request could
 * see only part of the download. Concurrent callers share one result.
 */

import { getAccountPortfolioSnapshot } from './account.js';
import { savePortfolioSnapshot } from '../db/portfolio.js';
import { getDb } from '../db/schema.js';

let inFlight = null;

export function refreshPortfolio() {
  inFlight ??= (async () => {
    const snapshot = await getAccountPortfolioSnapshot();
    const db = getDb();
    try {
      savePortfolioSnapshot(db, snapshot);
    } finally {
      db.close();
    }
    return snapshot;
  })().finally(() => { inFlight = null; });
  return inFlight;
}
