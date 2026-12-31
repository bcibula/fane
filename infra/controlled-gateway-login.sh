#!/bin/bash
# One supervised IB Gateway login attempt. See CONTROLLED_LOGIN.md.
#
#   sudo bash controlled-gateway-login.sh check   (default) report, change nothing
#   sudo bash controlled-gateway-login.sh login   one attempt, if every check passes
#   sudo bash controlled-gateway-login.sh stop    stop the supervised gateway
#
# ibgateway.service is never used: it restarts every 30 seconds for ever, which
# is how one bad login became a lockout. This runs the same start script as a
# temporary unit that systemd will not restart and will end after an hour.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export IBC_DIR="${IBC_DIR:-/opt/ibc-3.24.2}"
FANE_ENV="${FANE_ENV:-/home/brad/fane/.env}"
STATE_FILE="${STATE_FILE:-/var/lib/fane-gateway-login/last-attempt}"
POLL_SECONDS="${POLL_SECONDS:-2}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-180}"
UNIT=fane-gateway-login.service
MAX_RUN_SECONDS=3600

problems=0
problem() { echo "  NOT READY: $*"; problems=$((problems + 1)); }

unit_off() { # unit: must be neither running nor set to start
  local active enabled
  active="$(systemctl show -p ActiveState --value "$1" 2>/dev/null)"
  enabled="$(systemctl is-enabled "$1" 2>/dev/null)"
  # 'failed' is stopped: ibgateway reports it after an ordinary stop.
  [[ "$active" == inactive || "$active" == failed ]] || problem "$1 is ${active:-in an unknown state}."
  # 'static' has no [Install] section, so it cannot start at boot either.
  [[ "$enabled" == disabled || "$enabled" == masked || "$enabled" == static ]] || problem "$1 is ${enabled:-in an unknown state}, not disabled."
}

check() {
  local after_failure="${1:-}" ports hhmm active
  [[ "$(id -u)" == 0 ]] || problem "run this with sudo."

  unit_off fane-gateway-watchdog.timer
  unit_off ibgateway.service
  active="$(systemctl show -p ActiveState --value fane.service 2>/dev/null)"
  [[ "$active" == inactive || "$active" == failed ]] \
    || problem "fane.service is ${active:-in an unknown state}; stop it so nothing uses the gateway before a human has looked."
  active="$(systemctl show -p ActiveState --value "$UNIT" 2>/dev/null)"
  [[ "$active" == inactive || "$active" == failed ]] || problem "a supervised gateway is already running."
  [[ "$(systemctl show -p ActiveState --value xvfb.service 2>/dev/null)" == active ]] || problem "xvfb.service is not running."

  if ports="$(ss -Hltn 2>/dev/null)"; then
    grep -qE ':(4001|4002)[[:space:]]' <<<"$ports" && problem "port 4001 or 4002 is already in use."
  else
    problem "could not list open ports."
  fi
  pgrep -f 'java.*(ibgateway|config\.ini)' >/dev/null && problem "an IB Gateway process is already running."

  bash "$HERE/gateway-paper-check.sh" || problem "paper mode is not confirmed."
  [[ "$(tr -d '\r' < "$IBC_DIR/config.ini" 2>/dev/null | grep -E '^[[:space:]]*ReadOnlyApi[[:space:]]*=')" == ReadOnlyApi=yes ]] \
    || problem "config.ini must contain exactly one line 'ReadOnlyApi=yes' for the first login."

  if [[ ! -r "$FANE_ENV" ]]; then
    problem "cannot read $FANE_ENV."
  elif grep -qE '^[[:space:]]*(export[[:space:]]+)?FANE_TRADING_ENABLED[[:space:]]*=.*true' "$FANE_ENV"; then
    problem "FANE_TRADING_ENABLED is true."
  fi

  # Unattended upgrades run around 06:00-07:00 UTC and may restart services.
  hhmm=$((10#$(date -u +%H%M)))
  (( hhmm >= 430 && hhmm < 730 )) && problem "do not log in between 04:30 and 07:30 UTC."

  if [[ -f "$STATE_FILE" ]]; then
    echo "  Last attempt: $(cat "$STATE_FILE")"
    if [[ "$(awk '{print $2}' "$STATE_FILE")" != success && "$after_failure" != --after-failure ]]; then
      problem "the last attempt did not succeed. Resolve the cause in a browser first, then add --after-failure."
    fi
  fi

  if (( problems )); then
    echo "$problems check(s) failed. No login was attempted."
    return 1
  fi
  echo "All checks passed."
}

record() { echo "$(date -u +%FT%TZ) $1" > "$STATE_FILE"; }

stop_unit() {
  systemctl stop "$UNIT" 2>/dev/null
  local state
  state="$(systemctl show -p ActiveState --value "$UNIT" 2>/dev/null)"
  if [[ "$state" == inactive || "$state" == failed ]]; then
    echo "The supervised gateway is stopped."
  else
    echo "WARNING: $UNIT is still '$state'. Stop it by hand: sudo systemctl stop $UNIT" >&2
    return 1
  fi
}

give_up() { # outcome, message
  stop_unit
  record "$1"
  echo "STOPPED: $2" >&2
  echo "Do not retry until the cause is understood. Check the login in a browser." >&2
  exit 1
}

login() {
  check "${1:-}" || exit 1

  local log offset=0 text waited=0 state
  log="$IBC_DIR/logs/ibc-$(cat "$IBC_DIR/version")_GATEWAY-$(sed -n 's/^TWS_MAJOR_VRSN=//p' "$IBC_DIR/gatewaystart.sh")_$(LC_ALL=C date +%A).txt"
  # IBC appends to today's file and replaces last week's, so skip only today's.
  if [[ -f "$log" && "$(date -r "$log" +%F)" == "$(date +%F)" ]]; then offset="$(stat -c %s "$log")"; fi

  # Recorded first: if this script dies, the attempt still counts.
  mkdir -p "$(dirname "$STATE_FILE")" && record started || { echo "Cannot write $STATE_FILE. Nothing started." >&2; exit 1; }
  trap 'give_up interrupted "interrupted."' INT TERM HUP

  systemd-run --unit="$UNIT" --collect --quiet \
    -p Restart=no -p RuntimeMaxSec="$MAX_RUN_SECONDS" -p TimeoutStopSec=30 \
    --setenv=DISPLAY=:1 "$IBC_DIR/gatewaystart.sh" -inline \
    || give_up not-started "systemd could not start the gateway."
  echo "Gateway started. Watching for up to $TIMEOUT_SECONDS seconds."

  while (( waited < TIMEOUT_SECONDS )); do
    sleep "$POLL_SECONDS"; waited=$((waited + POLL_SECONDS))
    text="$(tail -c +"$((offset + 1))" "$log" 2>/dev/null)"

    # Failures are checked before success, always.
    grep -qiE 'Unrecognized Username|Too many failed login|Login failed' <<<"$text" && give_up rejected "IBKR rejected the login."
    grep -qE 'Login attempt: ([2-9]|1[0-9])' <<<"$text" && give_up second-attempt "IBC began a second login attempt."
    if grep -q 'Click button: .*Log In' <<<"$text" && grep 'Click button: .*Log In' <<<"$text" | grep -qv 'Paper Log In'; then
      give_up not-paper "a login other than Paper was used."
    fi
    state="$(systemctl show -p ActiveState --value "$UNIT" 2>/dev/null)"
    [[ "$state" == active || "$state" == activating ]] || give_up exited "the gateway exited (${state:-unknown})."

    if grep -q 'Paper Account Notice' <<<"$text"; then
      record needs-human
      echo "PAUSED: IBKR is showing 'Paper Account Notice'. Nothing was clicked."
      echo "Read it on display :1, then stop the gateway with: sudo bash $0 stop"
      echo "It stops by itself after an hour."
      exit 2
    fi
    if grep -q 'Login has completed' <<<"$text" && grep -q 'Paper Log In' <<<"$text" \
        && ss -Hltn | grep -qE ':4002[[:space:]]'; then
      record success
      trap - INT TERM HUP
      echo "LOGGED IN to paper trading, read-only, port 4002 open."
      echo "It stops by itself after an hour, or with: sudo bash $0 stop"
      exit 0
    fi
  done
  give_up timeout "no result within $TIMEOUT_SECONDS seconds."
}

case "${1:-check}" in
  check) check "${2:-}" ;;
  login) login "${2:-}" ;;
  stop)  stop_unit ;;
  *)     echo "Usage: $0 [check|login|stop] [--after-failure]" >&2; exit 64 ;;
esac
