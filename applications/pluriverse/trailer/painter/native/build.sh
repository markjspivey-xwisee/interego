#!/bin/sh
# Builds build/painter/film.node, or what is named: build.sh /path/to/other.node, to be used with PLV_FILM. Needs ispc (ISPC=/path/to/it if it is not on the PATH), g++, zlib and node's headers.
# The sources end in .txt because the repository keeps only the kinds of file that .gitattributes names; they are copied here under the names the compilers want.
set -e
here=$(cd "$(dirname "$0")" && pwd); to=$here/../../build/painter; mkdir -p "$to/native"; to=$(cd "$to" && pwd); out=${1:-$to/film.node}
for f in film.ispc film.cc film.h; do cp "$here/$f.txt" "$to/native/$f"; done; cd "$to/native"
grep -q avx512vl /proc/cpuinfo && T=avx512skx-x16 || T=avx2-i32x16
HEADERS=${NODE_HEADERS:-$(node -p "require('path').resolve(process.execPath, '../../include/node')")}
"${ISPC:-ispc}" --woff -O3 --math-lib=fast --opt=fast-math --opt=reset-ftz-daz --target=$T --pic film.ispc -o film.o -h film.h
g++ -std=c++17 -O3 -march=native -ffast-math -fPIC -shared -I"$HEADERS" film.cc film.o -o "$out" -lz -lpthread
echo "built for $T: $out"
