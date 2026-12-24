#!/bin/sh
# Grades a shot: grade.sh <look> <folder of frames | clip> <out.mov|.mp4|.mkv|.png> [stops] [grain] [fps]
#   look    vouchsafe, latterlight, ashenmere, loom, plain, or a path to a .cube of your own; or `none`
#   stops   exposure before the look, 0 as it is. grain: 1 as made, 0 none.
# What it does, in order: scales down to 1920 across (or 1080 across for 9:16), lets the brightest bleed a little into red (halation), lays on grain, then the look, so that blacks and lights hold less grain than the
# middle as on film, darkens the corners a little, and puts a 2.39:1 picture inside 1920x1080. A .png takes the first frame. LOOK_CRF sets the quality of the clip (default 8, 4:4:4, 10 bits: for cutting, not for sending).
here=$(cd "$(dirname "$0")/../../build/grade" && pwd); look=$1; in=$2; out=$3; ev=${4:-0}; gr=${5:-1}; fps=${6:-24}
[ -d "$in" ] && src="-framerate $fps -pattern_type glob -i $in/f*.png" && one=$(ls "$in"/f*.png | head -1) || { src="-i $in"; one=$in; }
size=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=x "$one"); W=${size%x*}; H=${size#*x}
if [ "$H" -gt "$W" ]; then w=1080; h=1920; plate=$here/grain-tall.mkv; else w=1920; h=$(( (H * 1920 / W + 1) / 2 * 2 )); plate=$here/grain-wide.mkv; fi
[ "$W" = "$w" ] && scale="null" || scale="scale=$w:$h:flags=lanczos+accurate_rnd+full_chroma_int"
case $look in none) lut=null;; *.cube) lut="lut3d=file=$look:interp=tetrahedral";; *) lut="lut3d=file=$here/$look.cube:interp=tetrahedral";; esac
gain=$(awk "BEGIN{print 2^($ev/2.2)}"); k=$(awk "BEGIN{print 0.085*$gr}")
[ "$w" = 1920 ] && [ "$h" -lt 1080 ] && pad=",pad=1920:1080:0:(oh-ih)/2:black" || pad=""
f="[0:v]$scale,format=gbrpf32le,colorchannelmixer=rr=$gain:gg=$gain:bb=$gain,split[a][b];[b]colorlevels=rimin=.62:gimin=.62:bimin=.62,scale=iw/4:ih/4:flags=area,gblur=sigma=7:steps=2,scale=$w:$h:flags=bicubic,colorchannelmixer=rr=1:gg=.42:bb=.16,format=gbrpf32le[h];[a][h]blend=all_mode=screen:all_opacity=.30[c];[1:v]crop=$w:$h,format=gbrp,format=gbrpf32le[g];[c][g]blend=all_mode=grainmerge:all_opacity=$k:shortest=1[d];[d]$lut[e];[2:v]format=gbrp16le,scale=$w:$h:flags=bicubic,format=gbrpf32le[v];[e][v]blend=all_mode=multiply:shortest=1,format=gbrp16le$pad[o]"
case $out in *.png) enc="-frames:v 1 -pix_fmt rgb24";; *) enc="-c:v libx264 -preset medium -crf ${LOOK_CRF:-8} -pix_fmt yuv444p10le -color_primaries bt709 -color_trc bt709 -colorspace bt709 -vf_extra";; esac; enc=$(echo "$enc" | sed 's/ -vf_extra//')
case $out in *.png) ;; *) f=$(echo "$f" | sed 's/\[o\]$/,scale=out_color_matrix=bt709:out_range=tv[o]/');; esac
set -f  # the pattern of the frames is for ffmpeg, not for the shell
exec ffmpeg -y -loglevel error $src -stream_loop -1 -i "$plate" -loop 1 -framerate $fps -i "$here/corners.png" -filter_complex "$f" -map "[o]" -r "$fps" $enc "$out"
