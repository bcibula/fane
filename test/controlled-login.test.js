/**
 * infra/controlled-gateway-login.sh against stand-ins for every system command.
 * The real systemctl, systemd-run and gateway are never reached: PATH puts the
 * stand-ins first and IBC_DIR points at a temporary folder.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SCRIPT = path.resolve('infra/controlled-gateway-login.sh');
const GOOD_LOG = 'IBC: Login attempt: 1\nIBC: Click button: Paper Log In\nIBC: Login has completed\n';

function run(args, o = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'fane-login-'));
  const f = (p) => path.join(dir, p);
  mkdirSync(f('bin')); mkdirSync(f('ibc/logs'), { recursive: true });
  const day = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const log = f(`ibc/logs/ibc-3.23.0_GATEWAY-1045_${day}.txt`);
  writeFileSync(f('ibc/version'), '3.23.0\n');
  writeFileSync(f('ibc/gatewaystart.sh'), o.start ?? 'TWS_MAJOR_VRSN=1045\nTRADING_MODE=paper\n');
  writeFileSync(f('ibc/config.ini'), o.ini ?? 'IbPassword=SECRET\nTradingMode=paper\nReadOnlyApi=yes\n');
  writeFileSync(f('env'), o.env ?? 'FANE_TRADING_ENABLED=false\n');
  if (o.earlier) writeFileSync(log, o.earlier);
  if (o.last) writeFileSync(f('state'), o.last);
  const stub = (name, body) => writeFileSync(f(`bin/${name}`), `#!/bin/bash\necho "${name} $*" >> "${f('calls')}"\n${body}\n`, { mode: 0o755 });
  stub('id', `echo ${o.uid ?? 0}`);
  stub('sleep', ':');
  stub('pgrep', `exit ${o.process ? 0 : 1}`);
  stub('ss', `${o.portOpen ? 'echo "LISTEN 0 50 *:4002 *:*"' : `[[ -f "${f('running')}" ]] && echo "LISTEN 0 50 *:4002 *:*"; true`}`);
  stub('date', `if [[ "$*" == "-u +%H%M" ]]; then echo ${o.time ?? 1500}; else exec /usr/bin/date "$@"; fi`);
  stub('systemd-run', `touch "${f('running')}"; printf '%s' '${o.output ?? GOOD_LOG}' >> "${log}"; exit ${o.runExit ?? 0}`);
  stub('systemctl', `case "$*" in
    "stop fane-gateway-login.service") rm -f "${f('running')}" ;;
    *fane-gateway-login.service) [[ -f "${f('running')}" && -z "${o.exits ? 1 : ''}" ]] && echo active || echo inactive ;;
    "show -p ActiveState --value xvfb.service") echo active ;;
    "is-enabled "*) echo ${o.enabled ?? 'disabled'} ;;
    "show -p ActiveState --value "*) echo ${o.active ?? 'inactive'} ;;
  esac`);
  const r = spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', timeout: 30_000, env: {
    PATH: `${f('bin')}:/usr/bin:/bin`, IBC_DIR: f('ibc'), FANE_ENV: f('env'), STATE_FILE: f('state'),
    TIMEOUT_SECONDS: '6' } });
  const calls = readFileSync(f('calls'), 'utf8').split('\n');
  const result = {
    code: r.status, out: r.stdout + r.stderr,
    starts: calls.filter(c => c.startsWith('systemd-run ')),
    stopped: calls.includes('systemctl stop fane-gateway-login.service'),
    running: existsSync(f('running')),
    state: existsSync(f('state')) ? readFileSync(f('state'), 'utf8').trim().split(' ')[1] : null,
    otherChanges: calls.filter(c => /^systemctl (start|restart|enable|stop|disable)/.test(c) && !c.endsWith('fane-gateway-login.service')),
  };
  rmSync(dir, { recursive: true });
  assert.deepEqual(result.otherChanges, [], 'no other service is ever changed');
  assert.ok(!result.out.includes('SECRET'));
  return result;
}

test('check is the default and starts nothing', () => {
  const r = run([]);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.starts.length, 0);
  assert.equal(r.state, null);
});

test('a good login starts exactly one unit that systemd may not restart', () => {
  const r = run(['login']);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.starts.length, 1);
  assert.match(r.starts[0], /-p Restart=no/);
  assert.match(r.starts[0], /RuntimeMaxSec=3600/);
  assert.equal(r.state, 'success');
  assert.equal(r.running, true);
});

for (const [name, options] of [
  ['the real typo TradingMode=pape', { ini: 'TradingMode=pape\nReadOnlyApi=yes\n' }],
  ['live mode', { ini: 'TradingMode=live\nReadOnlyApi=yes\n' }],
  ['no mode (IBC would use live)', { ini: 'ReadOnlyApi=yes\n' }],
  ['conflicting modes', { ini: 'TradingMode=paper\nTradingMode=live\nReadOnlyApi=yes\n' }],
  ['live mode in the start script', { start: 'TWS_MAJOR_VRSN=1045\nTRADING_MODE=live\n' }],
  ['an indented live override in the start script', { start: 'TRADING_MODE=paper\n  export TRADING_MODE=live\n' }],
  ['an API that accepts orders', { ini: 'TradingMode=paper\nReadOnlyApi=\n' }],
  ['trading enabled in Fane', { env: 'FANE_TRADING_ENABLED="true"\n' }],
  ['the watchdog or gateway service enabled', { enabled: 'enabled' }],
  ['a service running', { active: 'active' }],
  ['the port in use', { portOpen: true }],
  ['a gateway process already running', { process: true }],
  ['not root', { uid: 1000 }],
  ['the upgrade window', { time: '0615' }],
  ['a previous failure', { last: '2026-12-28T00:00:00Z rejected' }],
  ['a previous attempt that never finished', { last: '2026-12-28T00:00:00Z started' }],
]) {
  test(`login refused, nothing started: ${name}`, () => {
    const r = run(['login'], options);
    assert.equal(r.code, 1, r.out);
    assert.equal(r.starts.length, 0);
  });
}

for (const [name, output, state] of [
  ['rejected credentials', 'IBC: Login attempt: 1\nIBC: detected dialog entitled: Unrecognized Username or Password;\n', 'rejected'],
  ['a lockout', 'IBC: detected dialog entitled: Too many failed login attempts;\n', 'rejected'],
  ['rejection even if a login also completed', `${GOOD_LOG}IBC: detected dialog entitled: Unrecognized Username or Password;\n`, 'rejected'],
  ['a second attempt', 'IBC: Login attempt: 1\nIBC: Login attempt: 2\n', 'second-attempt'],
  ['a live login', 'IBC: Login attempt: 1\nIBC: Click button: Log In\nIBC: Login has completed\n', 'not-paper'],
  ['silence', 'Starting IBC\n', 'timeout'],
]) {
  test(`stopped after one attempt: ${name}`, () => {
    const r = run(['login'], { output });
    assert.equal(r.code, 1, r.out);
    assert.equal(r.starts.length, 1);
    assert.equal(r.running, false);
    assert.equal(r.state, state);
  });
}

test('a gateway that exits is not started again', () => {
  const r = run(['login'], { output: 'x', exits: true });
  assert.equal(r.code, 1);
  assert.equal(r.starts.length, 1);
  assert.equal(r.state, 'exited');
});

test('"Paper Account Notice" pauses for a human instead of stopping or clicking', () => {
  const r = run(['login'], { output: 'IBC: Login attempt: 1\nIBC: detected dialog entitled: Paper Account Notice;\n' });
  assert.equal(r.code, 2);
  assert.equal(r.running, true);
  assert.equal(r.state, 'needs-human');
});

test("an earlier failure in today's log is not mistaken for this attempt", () => {
  assert.equal(run(['login'], { earlier: 'IBC: detected dialog entitled: Unrecognized Username or Password;\n' }).code, 0);
});

test('retrying after a failure needs an explicit flag', () => {
  assert.equal(run(['login', '--after-failure'], { last: '2026-12-28T00:00:00Z rejected' }).code, 0);
});

test('stop stops only the supervised gateway', () => {
  assert.equal(run(['stop']).stopped, true);
});

test('a gateway service that cannot start at boot (static) is accepted', () => {
  assert.equal(run([], { enabled: 'static' }).code, 0);
});
