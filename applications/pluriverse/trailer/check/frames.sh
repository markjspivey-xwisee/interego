#!/bin/bash
# check/frames.sh wide|tall shot ... : four full-size frames of each shot, graded and with their words: the first, the first and the last with its words whole, the last. To look at, to time, and to measure the words at full size (check/contrast.py --stills).
# Pictures: build/work/frames-<side>/<shot>-<frame of the shot>.png, and <shot>.jpg with all four if ImageMagick is there. Times: build/work/frames-<side>.txt (shot, seconds to open, seconds a frame, frames). The frames as painted are thrown away.
# WORKERS=4 for more painters than two.
set -uo pipefail
cd "$(dirname "$0")/.."; PY=${PYTHON:-python3}; side=${1:?wide or tall}; shift; B=$PWD/build; O=$B/work/frames-$side; mkdir -p "$O"
if [ "$side" = tall ]; then A="--vertical --scale 1" V=--vertical S=full-tall; else A="--scale 1.3333" V= S=full; fi
for n in "$@"; do
  read -r F N fr r <<<"$("$PY" - "$n" <<'P'
import json, sys
E = json.load(open('build/edit.json')); n = sys.argv[1]; e = next(x for x in E['shots'] if x['n'] == n); N = e['frames'] - e.get('hold', 0); w = [{**E['styles'][x['style']], **x} for x in E['words'] if x['shot'] == n and x['at'] < N]
f = [0, round((N - 1) / 3), round(2 * (N - 1) / 3), N - 1]
if w: f[1] = min(N - 1, w[0]['at'] + w[0].get('rise', 7) + 2); f[2] = max(f[1] + 1, min(N - 1, w[-1]['to'] - w[-1].get('fall', 4) - 1)); f[2] = min(f[2], N - 2) if f[2] == f[3] else f[2]
print(','.join(map(str, sorted(set(f)))), e['frames'], e.get('from', 0), e.get('reel', n))
P
)"
  if [ -z "$F" ]; then echo "$n is not in the list"; continue; fi
  R=$(tr , '\n' <<<"$F" | awk "{print \$1+$fr}" | paste -sd,); D=$B/frames/$S/$r; rm -rf "$D"; L=$O/$n.log
  node painter/shoot.mjs "$r" $A --passes 8 --stills "$R" --workers "${WORKERS:-2}" --out "$D" > "$L" 2>&1 || { echo "$n failed"; tail -3 "$L"; continue; }
  o=$(sed -n 's/^painted in \([0-9.]*\) s.*/\1/p' "$L" | head -1); e=$(sed -n 's/.*, \([0-9.]*\) s a frame$/\1/p' "$L" | tail -1); echo "$n $o $e $N" | tee -a "$B/work/frames-$side.txt"
  # The grader reads frames one after another, so the holes are filled with links to the frame before.
  last=; for i in $(seq "$fr" $((fr + N - 1))); do f=$D/f$(printf %05d "$i").png; if [ -f "$f" ]; then last=$f; elif [ -n "$last" ]; then ln -s "$last" "$f"; fi; done
  node film/cut.mjs --full $V --no-shoot --only "$n" --stills "$F" > "$L.2" 2>&1 || tail -3 "$L.2"
  P=(); for f in ${F//,/ }; do mv "$B/work/still-$S-$n-$f.png" "$O/$n-$f.png"; P+=("$O/$n-$f.png"); done
  if command -v montage > /dev/null; then if [ "$side" = tall ]; then montage "${P[@]}" -resize 480x -tile 4x1 -geometry +2+2 -quality 90 "$O/$n.jpg"; else montage "${P[@]}" -resize 960x -tile 2x2 -geometry +2+2 -quality 90 "$O/$n.jpg"; fi; fi
  rm -rf "$D"
done
