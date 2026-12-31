#!/bin/bash
# Installs the permanent IB Gateway service. Does not start or enable it.
#   sudo bash install-gateway-service.sh
# Prints no credentials. Stops at the first failure and undoes nothing.
# P is a scratch prefix, for rehearsals without root only.
set -Eeuo pipefail
export LC_ALL=C PATH=/usr/sbin:/usr/bin:/sbin:/bin
P="${P:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IBC=$P/opt/ibc-3.24.2
UNIT=$P/etc/systemd/system/ibgateway.service
BACKUP=$P/var/backups/fane-gateway-service
VENDOR_SHA=cb070b4c1c0034f5feec32de5bad028d34db1cff91b82e0d431284c9c5a2bc85
PATCHED_SHA=4bfa0a151e451bd1c7acd012300c263064cf7d0f7077733c12c8fb98c5b78731
stop() { echo "STOPPED: $*" >&2; exit 1; }
trap 'echo "FAILED at line $LINENO. Nothing was undone. Do not start the gateway; send this output to Claude." >&2' ERR
sha() { sha256sum "$1" | cut -d' ' -f1; }

if [[ -z "$P" ]]; then [[ $(id -u) == 0 ]] || stop "run this with sudo."; fi
[[ ! -e "$BACKUP" ]] || stop "$BACKUP already exists; this has been run before."
for u in ibgateway.service fane-gateway-watchdog.timer; do
  s="$(systemctl show -p ActiveState --value "$u")"
  [[ "$s" == inactive || "$s" == failed ]] || stop "$u is $s."
  [[ "$(systemctl is-enabled "$u" || true)" == disabled ]] || stop "$u is not disabled."
done
IBC_DIR="$IBC" bash "$HERE/gateway-paper-check.sh"
grep -qE '^ReadOnlyApi=yes[[:space:]]*$' "$IBC/config.ini" || stop "ReadOnlyApi is not yes."
[[ "$(grep -cE '^AutoRestartTime=[[:space:]]*$' "$IBC/config.ini")" == 1 ]] || stop "AutoRestartTime is not one empty line."
[[ "$(sha "$IBC/scripts/ibcstart.sh")" == "$VENDOR_SHA" ]] || stop "ibcstart.sh is not the original 3.24.2 file."

echo "== Backing up (root-only; config.ini contains the IBKR login)"
install -d -m 700 "$BACKUP"
cp -p "$UNIT" "$IBC/config.ini" "$IBC/scripts/ibcstart.sh" "$BACKUP/"

echo "== Removing IBC's own re-login loop"
# After "Login failed", "Login Error" or a missing login window, IBC 3.24.2
# starts the gateway and logs in again at once, for ever, unseen by systemd.
# The daily auto-restart uses a different path and stays.
awk '/^\tif \[\[ \$exit_code -eq \$E_LOGIN_DIALOG_DISPLAY_TIMEOUT \]\]; then/ {
  print "\t# FANE: no automatic re-login. A failed login stays failed until a human looks."
  print "\tif [[ $exit_code -eq $E_LOGIN_DIALOG_DISPLAY_TIMEOUT || -e \"$tws_settings_path/COLDRESTART$ibc_session_id\" ]]; then"
  print "\t\trm -f \"$tws_settings_path/COLDRESTART$ibc_session_id\""
  print "\t\techo \"FANE: login did not succeed; not trying again\""
  print "\t\texit_code=1"
  print "\t\tbreak"
  print "\tfi"
} { print }' "$BACKUP/ibcstart.sh" > "$IBC/scripts/ibcstart.sh.new"
[[ "$(sha "$IBC/scripts/ibcstart.sh.new")" == "$PATCHED_SHA" ]] || stop "the edited ibcstart.sh is not the tested one."
bash -n "$IBC/scripts/ibcstart.sh.new"
chmod 755 "$IBC/scripts/ibcstart.sh.new"
mv "$IBC/scripts/ibcstart.sh.new" "$IBC/scripts/ibcstart.sh"

echo "== Setting the daily restart (no new login) to 08:00 UTC"
sed -i -E 's/^AutoRestartTime=[[:space:]]*$/AutoRestartTime=08:00 AM\r/' "$IBC/config.ini"
changed="$(diff "$BACKUP/config.ini" "$IBC/config.ini" | grep -c '^>' || true)"
[[ "$changed" == 1 ]] || stop "config.ini changed in $changed lines, expected 1."
stat -c 'config.ini: %U %a' "$IBC/config.ini"

echo "== Installing the service, paper check and needrestart rule"
install -m 755 "$HERE/gateway-paper-check.sh" "$P/usr/local/sbin/gateway-paper-check.sh"
install -m 644 "$HERE/needrestart-ibgateway.conf" "$P/etc/needrestart/conf.d/ibgateway.conf"
perl -e 'our %nrconf; $nrconf{override_rc} = {}; do $ARGV[0]; die $@ if $@; die "no rules" unless %{$nrconf{override_rc}}' "$P/etc/needrestart/conf.d/ibgateway.conf"
install -m 644 "$HERE/ibgateway.service" "$UNIT"

if [[ -z "$P" ]]; then
  systemctl daemon-reload
  systemd-analyze verify ibgateway.service
  systemctl show ibgateway.service -p ActiveState -p UnitFileState -p Restart -p Requires -p Wants
  echo "Watchdog: $(systemctl is-enabled fane-gateway-watchdog.timer || true)"
fi
echo "SERVICE INSTALLED. Not started, not enabled. No login was attempted."
