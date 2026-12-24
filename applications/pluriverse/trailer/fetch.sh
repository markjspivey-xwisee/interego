#!/usr/bin/env bash
# Fetches the recordings into build/sound/dl (about 2.2 GB come down, 1.9 GB stay), each checked against the copy the trailer was made with. What they are and where they lie: sound/recordings.txt; who made them: CREDITS.md.
#   ./fetch.sh --check   says what is there and right     ./fetch.sh --try   asks every address for a little and keeps nothing
set -euo pipefail
cd "$(dirname "$0")"; exec "${PYTHON:-python3}" sound/fetch.py "$@"
