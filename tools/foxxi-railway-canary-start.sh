#!/bin/sh
# Use only as an explicitly approved disposable Railway service start command.
set -eu
command -v timeout >/dev/null 2>&1 || exit 69
[ "${FOXXI_CANARY_HOSTED_LOOPBACK:-}" = true ] || exit 64
case "${FOXXI_CANARY_DEADLINE_UNIX:-}" in ''|*[!0-9]*) exit 64;; esac
remaining=$((FOXXI_CANARY_DEADLINE_UNIX - $(date +%s)))
[ "$remaining" -gt 0 ] && [ "$remaining" -le 1800 ] || exit 64
exec timeout --signal=TERM --kill-after=5s "${remaining}s" sh -c '
  node tools/smoke-foxxi-learning-links.mjs --railway-off-check &&
  exec node tools/smoke-foxxi-learning-links.mjs --railway-loopback
'
