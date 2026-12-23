#!/bin/zsh
# tools/zoom.sh <out.png> <id,id,..> [frames 20,60,85] [folder out/raw/lead]: the middle of each picture, one hologram a row
cd ${0:A:h:h}; d=${4:-out/raw/lead}; T=$(mktemp -d); f=(); for h in ${(s:,:)2}; do for k in ${(s:,:)${3:-20,60,85}}; do p=$d/$h-$(printf %05d $k).png; [ -f $p ] || { echo "no $p"; continue; }; ffmpeg -nostdin -v error -y -i $p -vf "crop=iw*.42:ih*.62:iw*.29:ih*.22" $T/$h-$k.png; f+=$T/$h-$k.png; done; done
n=${#${(s:,:)${3:-20,60,85}}}; tools/tile.sh $1 $n ${W:-600} $f; rm -r $T
