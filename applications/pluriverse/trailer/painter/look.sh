#!/bin/sh
# Lays frames side by side in 8 bits, to be looked at: look.sh out.png columns frame.png...   Scaled so that the sheet is at most 1920 wide.
out=$1; cols=$2; shift 2; n=$#; rows=$(( (n + cols - 1) / cols )); in=""; f=""; i=0; for x in "$@"; do in="$in -i $x"; f="$f[$i:v]scale=$((1920/cols)):-2,format=rgb24[a$i];"; i=$((i+1)); done
if [ "$n" = 1 ]; then exec ffmpeg -y -loglevel error -i "$1" -vf "scale='min(1920,iw)':-2,format=rgb24" "$out"; fi
l=""; i=0; while [ $i -lt $n ]; do l="$l[a$i]"; i=$((i+1)); done
g=""; i=0; while [ $i -lt $n ]; do c=$((i%cols)); r=$((i/cols)); X="0"; k=0; while [ $k -lt $c ]; do X="$X+w0"; k=$((k+1)); done; Y="0"; k=0; while [ $k -lt $r ]; do Y="$Y+h0"; k=$((k+1)); done; X=${X#0+}; Y=${Y#0+}; g="$g|${X}_${Y}"; i=$((i+1)); done
exec ffmpeg -y -loglevel error $in -filter_complex "$f${l}xstack=inputs=$n:layout=${g#|}:fill=black" -frames:v 1 "$out"
