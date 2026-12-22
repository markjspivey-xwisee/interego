#!/bin/sh
# Emit only to a 0600 file opened by the parent process, never to a terminal.
set +x
set -eu
[ ! -t 1 ] || exit 1
[ -n "${1:-}" ] || exit 0
[ "${FOXXI_NATIVE_CITATION_RUNTIME:-0}" = 1 ] || exit 0
[ "${FOXXI_LINKED_STAGE_RUNTIME:-0}" = 0 ] || exit 0
case "${FOXXI_CITATION_GATEWAY_TOKEN:-}" in
  ''|*[!0123456789abcdef]*) exit 0 ;;
esac
[ "${#FOXXI_CITATION_GATEWAY_TOKEN}" = 64 ] || exit 0
awk -v dns="$1" '{
  gsub(/@@FOXXI_DNS@@/, dns)
  gsub(/@@FOXXI_GATEWAY@@/, ENVIRON["FOXXI_CITATION_GATEWAY_TOKEN"])
  print
}' "$(dirname "$0")/citation-private.inc.in"
