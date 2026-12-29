/**
 * The account gate in src/ibkr/connection.js: nothing may use a connection
 * until IBKR reports exactly the configured paper account.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { FakeApi, NEW, OLD } from './helpers.js';
import { IBKRConnection } from '../src/ibkr/connection.js';
import { getExpectedAccount, isTradingEnabled } from '../src/config/account.js';

beforeEach(() => { process.env.FANE_IBKR_ACCOUNT = NEW; });

function setup(options = {}) {
  const apis = [];
  const logs = [];
  const conn = new IBKRConnection({
    createApi: () => { const a = new FakeApi(options); apis.push(a); return a; },
    preflight: options.preflight ?? (() => null),
    log: (...args) => logs.push(args),
  });
  const announced = [];
  conn.on('connected', () => announced.push('connected'));
  conn.on('killed', () => announced.push('killed'));
  return { conn, apis, logs, announced };
}

test('the exact account is verified and announced once', () => {
  const { conn, apis, announced } = setup();
  conn.connect();
  assert.equal(conn.verifiedAccount, NEW);
  assert.equal(conn.getApi(), apis[0]);
  apis[0].emit('managedAccounts', NEW);
  assert.deepEqual(announced, ['connected']);
  conn.disconnect();
  assert.equal(conn.verifiedAccount, null);
});

for (const [name, accounts] of [
  ['the previous paper account', OLD],
  ['a live-style account', 'U1234567'],
  ['the right account plus another', `${NEW},U1234567`],
  ['the right account listed twice', `${NEW},${NEW}`],
  ['an empty list', ''],
  ['a different case', NEW.toLowerCase()],
  ['a longer ID starting with the right one', `${NEW}9`],
]) {
  test(`refused and killed: ${name}`, () => {
    const { conn, apis, announced, logs } = setup({ accounts });
    conn.connect();
    assert.equal(conn.isKilled, true);
    assert.equal(conn.verifiedAccount, null);
    assert.throws(() => conn.getApi(), /Kill token/);
    assert.equal(apis[0].disconnected, true);
    assert.deepEqual(announced, ['killed']);
    assert.match(conn.accountProblem, /Wrong IBKR account/);
    if (accounts) assert.ok(!JSON.stringify(logs).includes(accounts), 'full IDs are not logged');
    conn.connect();
    assert.equal(apis.length, 1, 'no reconnection after the kill token');
  });
}

test('a trailing comma, as IBKR sometimes sends, is accepted', () => {
  const { conn } = setup({ accounts: `${NEW},` });
  conn.connect();
  assert.equal(conn.verifiedAccount, NEW);
  conn.disconnect();
});

test('no account list: access stays closed, then the connection is dropped and retried', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { conn, apis, announced } = setup({ accounts: null });
  conn.connect();
  assert.equal(conn.isConnected, true);
  assert.equal(conn.isVerified, false);
  assert.throws(() => conn.getApi(), /not been verified/);
  t.mock.timers.tick(10_000);
  assert.equal(apis[0].disconnected, true);
  assert.equal(conn.isKilled, false);
  t.mock.timers.tick(5_000);
  assert.equal(apis.length, 2);
  assert.deepEqual(announced, []);

  // The first connection is superseded: its late reply must be ignored.
  apis[0].emit('managedAccounts', NEW);
  assert.equal(conn.isVerified, false);
  apis[0].emit('managedAccounts', 'U1234567');
  assert.equal(conn.isKilled, false);
  apis[1].emit('managedAccounts', NEW);
  assert.equal(conn.verifiedAccount, NEW);
  conn.disconnect();
});

test('a different list later in the session kills the connection', () => {
  const { conn, apis } = setup();
  conn.connect();
  apis[0].emit('managedAccounts', OLD);
  assert.equal(conn.isKilled, true);
  assert.equal(conn.verifiedAccount, null);
});

test('verification is lost on disconnect and must be repeated', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { conn, apis, announced } = setup();
  conn.connect();
  apis[0].emit('disconnected');
  assert.equal(conn.isVerified, false);
  t.mock.timers.tick(5_000);
  assert.equal(apis.length, 2);
  assert.equal(conn.verifiedAccount, NEW);
  assert.deepEqual(announced, ['connected', 'connected']);
  conn.disconnect();
});

test('preflight failure means no connection is even attempted', () => {
  const { conn, apis } = setup({ preflight: () => 'not migrated' });
  conn.connect();
  assert.equal(apis.length, 0);
  assert.equal(conn.accountProblem, 'not migrated');
  assert.equal(conn.isKilled, false);
});

test('the default preflight requires a configured account', () => {
  delete process.env.FANE_IBKR_ACCOUNT;
  let created = 0;
  const conn = new IBKRConnection({ createApi: () => { created++; return new FakeApi(); }, log: () => {} });
  conn.connect();
  assert.equal(created, 0);
  assert.match(conn.accountProblem, /FANE_IBKR_ACCOUNT/);
});

test('only paper-style IDs are accepted as the configured account', () => {
  assert.equal(getExpectedAccount({ FANE_IBKR_ACCOUNT: ` ${NEW} ` }), NEW);
  for (const bad of [undefined, '', 'U1234567', 'DU12', `${NEW},${OLD}`, 'du7000002']) {
    assert.equal(getExpectedAccount({ FANE_IBKR_ACCOUNT: bad }), null, String(bad));
  }
});

test('trading is enabled only by exactly "true"', () => {
  assert.equal(isTradingEnabled({ FANE_TRADING_ENABLED: 'true' }), true);
  for (const v of [undefined, '', 'false', 'TRUE', '1', 'yes', ' true']) {
    assert.equal(isTradingEnabled({ FANE_TRADING_ENABLED: v }), false, String(v));
  }
});
