#!/usr/bin/env bash
# Makes the trailer into build/. ./make.sh sound | picture | cut does one part; none named does all three.
#   --vertical     the 9:16 film instead of the wide one     --small   small frames and few strokes, to look at the cut
#   --no-address   leaves the address under the title out
# WORKERS=4 paints with that many programs at once, one to a core (3 if it is not said). PYTHON=/path/to/python. ISPC=/path/to/ispc. Needs ./fetch.sh first for the sound.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p build; export PYTHON=${PYTHON:-python3} PYTHONDONTWRITEBYTECODE=1; WORKERS=${WORKERS:-3}
FULL=(--full); SIDE=(); ADDRESS=(); PARTS=()
lists() { "$PYTHON" film/shots.py; "$PYTHON" film/edit.py ${ADDRESS[@]+"${ADDRESS[@]}"} > build/edit.log; }
py() { "$PYTHON" -W ignore "$@"; }
library() { # what the players read, made once out of the recordings: the instruments that sound/score/score.py uses, and no others
  if [ -f build/sound/lib/ready ]; then return; fi
  "$PYTHON" sound/fetch.py --check; mkdir -p build/sound/lib build/sound/work; echo "making the instruments ready, once"
  py sound/studio/unpack_vsco.py; py sound/studio/rooms.py; py sound/studio/choir.py; py sound/studio/screen.py
  py sound/studio/catalogue.py violins violas cellos basses bassnv cellos_trem violins_spic violas_spic cellos_spic basses_spic horns trombones tuba trumpets organ pedal pedal_loud timpani timpani_roll tubular glock
  py sound/studio/catalogue2.py cello1 violin1 horn1 flute1 vibebow crotales metal
  py sound/studio/steady.py
  touch build/sound/lib/ready
}
sound() { # the score, build/score/score.wav, and what was measured of it, build/score/work/*.log
  export OMP_NUM_THREADS=${OMP_NUM_THREADS:-2} NUMBA_CACHE_DIR=$PWD/build/score/work/numba; W=build/score/work; mkdir -p $W; lists; library
  node sound/studio/page_sounds.mjs; node sound/score/feet.mjs > $W/feet.log; py sound/score/marks.py | tee $W/marks.log
  touch $W/began; py sound/score/make.py > $W/make.log; find $W/wet -name '*.npy' ! -newer $W/began -delete   # what this run had no use for
  for p in balance check ears; do py sound/score/$p.py > $W/$p.log; done; echo "build/score/score.wav; what was measured of it: build/score/work/check.log"
}
ready() { # the painter and the grade
  lists; if [ ! -f build/grade/grain-tall.mkv ] || [ painter/grade/make.py -nt build/grade/plain.cube ]; then "$PYTHON" painter/grade/make.py; fi
  if [ ! -f build/painter/film.node ] || [ -n "$(find painter/native -newer build/painter/film.node)" ]; then sh painter/native/build.sh; fi
  node check/signs.mjs > /dev/null || { echo "the engine's shaders have changed: node check/signs.mjs says which, and the painter has to follow them" >&2; exit 1; }
}
film() { node film/cut.mjs ${FULL[@]+"${FULL[@]}"} --tidy --workers "$WORKERS" ${SIDE[@]+"${SIDE[@]}"} "$@"; }
picture() { ready; film --no-join; }                  # every shot filmed, graded and with its words: build/clips/. It goes on where it was stopped
cut() { ready; film; }                                # joined, with the sound: build/film.mp4, film-tall.mp4, small.mp4 or small-tall.mp4. A shot that has changed is filmed again here too
for x in "$@"; do case $x in sound|picture|cut) PARTS+=("$x") ;; --vertical) SIDE=(--vertical) ;; --small) FULL=() ;; --no-address) ADDRESS=(--no-address) ;; *) echo "sound, picture, cut, --vertical, --small or --no-address, not $x" >&2; exit 2 ;; esac; done
for part in ${PARTS[@]+"${PARTS[@]}"}; do $part; done
if [ ${#PARTS[@]} -eq 0 ]; then sound; picture; cut; fi
