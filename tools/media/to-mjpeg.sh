#!/bin/sh
# to-mjpeg.sh <clip.mp4> [out.mjpeg] : 1280x720 30 fps, for Chrome's --use-file-for-fake-video-capture (Chrome loops it).
set -e
out=${2:-${1%.*}.mjpeg}
ffmpeg -v error -y -i "$1" -an -vf "fps=30,scale=1280:720:force_original_aspect_ratio=increase:out_range=pc,crop=1280:720,setsar=1,format=yuvj420p" -c:v mjpeg -q:v 3 -f mjpeg "$out"
echo "$out"
