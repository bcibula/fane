/**
 * Attribute pre-existing orders, trades and snapshots to a historical account.
 *
 *   node scripts/migrate-account-identity.js --db <path> --historical-account <ID> [--apply]
 *
 * Without --apply it runs the whole migration, reports, and rolls back.
 * Fane's own database additionally needs --allow-live-database.
 * Safe to repeat: a completed migration is detected and nothing changes.
 */

import { existsSync, realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';
import Database from 'better-sqlite3';
import { migrateAccountIdentity } from '../src/db/account-migration.js';
import { now } from '../src/utils/time.js';

const { values } = parseArgs({ options: {
  db: { type: 'string' },
  'historical-account': { type: 'string' },
  apply: { type: 'boolean', default: false },
  'allow-live-database': { type: 'boolean', default: false },
} });

class DryRun extends Error {}

try {
  if (!values.db || !existsSync(values.db)) throw new Error('--db must name an existing database file.');
  const path = realpathSync(values.db);
  if (values.apply && /\/data\/fane\.db$/.test(path) && !values['allow-live-database']) {
    throw new Error(`${path} looks like Fane's own database. Add --allow-live-database if that is intended.`);
  }

  const db = new Database(path);
  db.pragma('recursive_triggers = ON');
  let result;
  try {
    result = migrateAccountIdentity(db, {
      historicalAccount: values['historical-account'],
      now: now(),
      beforeCommit: values.apply ? undefined : () => { throw new DryRun(); },
    });
    console.log(result.changed ? 'APPLIED' : 'ALREADY MIGRATED - nothing changed');
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    if (!(err instanceof DryRun)) throw err;
    console.log('DRY RUN PASSED - rolled back, nothing changed. Add --apply to migrate.');
  } finally {
    db.close();
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
