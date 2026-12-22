#!/bin/sh
# Runtime configuration is always reset first, including after a container restart.
set +x
set -eu
base=/etc/nginx/foxxi-linked
target="$base/active.inc"
off() {
  if [ -s "$base/citation-host" ]; then
    : > "$target"
  else
    cp "$base/off.inc" "$target"
  fi
}
off
if [ -s "$base/citation-host" ]; then
  [ ! -f "$base/approved-stage-image" ] || exit 0
else
  [ -f "$base/approved-stage-image" ] || exit 0
  [ "${FOXXI_LINKED_STAGE_RUNTIME:-0}" = 1 ] || exit 0
fi
dns="$(awk '
  $1=="nameserver" && length($2) <= 45 && $2 ~ /^[0-9A-Fa-f:.]+$/ && count<4 {
    if ($2 ~ /:/) printf "%s[%s]", (count ? " " : ""), $2;
    else if ($2 ~ /^[0-9.]+$/) printf "%s%s", (count ? " " : ""), $2;
    else next;
    count++;
  }
' /etc/resolv.conf)"
[ -n "$dns" ] || exit 0
if [ -s "$base/citation-host" ]; then
  # Access only in the master process. Never put the credential in argv or logs.
  umask 077
  chmod 600 "$target"
  sh "$base/render-citation.sh" "$dns" > "$target"
else
  sed "s|@@FOXXI_DNS@@|$dns|" "$base/private.inc.in" > "$target"
fi
if ! nginx -t >/dev/null 2>&1; then
  off
  nginx -t >/dev/null 2>&1
fi
