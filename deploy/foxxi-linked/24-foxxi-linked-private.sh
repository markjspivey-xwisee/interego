#!/bin/sh
# Container startup; no endpoint, credentials or caller data taken from environment.
set -eu
base=/etc/nginx/foxxi-linked
target="$base/active.inc"
off() { cp "$base/off.inc" "$target"; }
off
[ -f "$base/approved-stage-image" ] || exit 0
[ "${FOXXI_LINKED_STAGE_RUNTIME:-0}" = 1 ] || exit 0
dns="$(awk '
  $1=="nameserver" && length($2) <= 45 && $2 ~ /^[0-9A-Fa-f:.]+$/ && count<4 {
    if ($2 ~ /:/) printf "%s[%s]", (count ? " " : ""), $2;
    else if ($2 ~ /^[0-9.]+$/) printf "%s%s", (count ? " " : ""), $2;
    else next;
    count++;
  }
' /etc/resolv.conf)"
[ -n "$dns" ] || exit 0
sed "s|@@FOXXI_DNS@@|$dns|" "$base/private.inc.in" > "$target"
if ! nginx -t >/dev/null 2>&1; then
  off
  nginx -t >/dev/null 2>&1
fi
