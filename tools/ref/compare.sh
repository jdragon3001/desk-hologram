#!/bin/sh
# Reference on top, ours below, on the same cleaned plates. tools/ref/compare.sh <capture dir> <out.png>
c="crop=440:330:0:95,scale=600:-1"; g=""; i=0; in=""; top=""; bot=""
for n in 0117 0141 0147 0157; do in="$in -i media/thread-ref/ref$n.png -i $1/a-plate$n-0024.png"; g="$g[$i]${c}[a$i];"; j=$((i+1)); g="$g[$j]scale=440:-1,${c}[b$i];"; top="$top[a$i]"; bot="$bot[b$i]"; i=$((i+2)); done
ffmpeg -v error -y $in -filter_complex "$g${top}hstack=4[x];${bot}hstack=4[y];[x][y]vstack" -frames:v 1 $2
