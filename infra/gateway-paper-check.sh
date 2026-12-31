#!/bin/bash
# Exits 0 only if IBC is set to log in to PAPER trading, in both places.
# IBC falls back to LIVE when the mode is missing or empty, and live and paper
# share one login, so anything other than exactly "paper" is refused.
# Prints no credentials. Changes nothing.
set -uo pipefail
IBC_DIR="${IBC_DIR:-/opt/ibc-3.24.2}"
bad=0

require_paper() { # file, key
  local lines
  lines="$(tr -d '\r' < "$1" 2>/dev/null | grep -E "^[[:space:]]*(export[[:space:]]+)?$2[[:space:]]*=")"
  if [[ "$lines" != "$2=paper" ]]; then
    echo "REFUSED: $1 must contain exactly one line '$2=paper'." >&2
    bad=1
  fi
}

require_paper "$IBC_DIR/config.ini" TradingMode
require_paper "$IBC_DIR/gatewaystart.sh" TRADING_MODE
exit "$bad"
