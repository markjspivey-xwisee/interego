#!/usr/bin/env bash
# Makes the whole trailer into build/. ./make.sh sound | picture | cut does one part. Needs ./fetch.sh first.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p build/audio; PY=${PYTHON:-python3}; WORKERS=${WORKERS:-3}
sound() { $PY sound/score.py & a=$!; $PY sound/sfx.py & b=$!; wait $a; wait $b; $PY sound/mix.py; }
picture() { node shoot/render.mjs 1 "$WORKERS"; }
cut() { $PY fonts.py; $PY cut.py; }
if [ $# -eq 0 ]; then sound; picture; cut; else for part in "$@"; do case $part in sound|picture|cut) $part ;; *) echo "sound, picture or cut, not $part" >&2; exit 2 ;; esac; done; fi
