# Controlled IB Gateway login

Nothing here is installed or run by deploying Fane. Each step needs Brad.

**Why.** A login failure on 2026-11-06 was repeated by `Restart=always` (every
30 s) and the watchdog until IBKR locked the login. Live and paper share that
login. So: one attempt, watched, then stop.

## Rules
- The watchdog and `ibgateway.service` stay disabled throughout.
- One attempt. After any failure, stop and find out why in a browser first.
- Never retry "Too many failed login attempts" the same day.
- Not between 04:30 and 07:30 UTC (unattended upgrades).

## Before
1. Log in to the **paper** account in a browser. Clear any notice, password
   change or lockout there, and confirm the account ID.
2. In `/opt/ibc/config.ini` set `TradingMode=paper` (it currently reads `pape`)
   and `ReadOnlyApi=yes`.
3. The new Fane code is deployed, the database migrated, `FANE_IBKR_ACCOUNT` is
   set in `.env`, and `FANE_TRADING_ENABLED` is not `true`.
4. `sudo systemctl stop fane.service` (the website is offline until step 3 below).

## Login
1. `sudo bash infra/controlled-gateway-login.sh` — checks only.
2. `sudo bash infra/controlled-gateway-login.sh login` — one attempt.

| Result | Meaning | Next |
|---|---|---|
| LOGGED IN | Paper login finished, port open | Continue below |
| PAUSED | "Paper Account Notice" is on screen | Read it, then `stop` |
| STOPPED | Rejected, second attempt, wrong mode, exit or timeout | Already stopped. Do not retry |

3. `sudo systemctl start fane.service`, then open Positions. Fane checks the
   account itself and fires its kill token on any mismatch. Expect the new
   account, CAD, and zero positions.
4. `sudo bash infra/controlled-gateway-login.sh stop`. It also ends by itself
   after one hour, so a later session drop cannot turn into overnight retries.

## Before running the gateway permanently (separate approval)
- Install `ibgateway.service.d/no-automatic-login.conf` and
  `gateway-paper-check.sh`, so a failed login stays failed.
- Install `needrestart-ibgateway.conf`, so upgrades do not restart it.
- Keep the watchdog off until it can tell a failed login from a crash. It calls
  `systemctl restart`, which `Restart=no` does not prevent.
