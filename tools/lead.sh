#!/bin/zsh
# tools/lead.sh <name> <holo,holo,...> [frames] [hands] [clip]: capture several holograms in one browser and tile them, one row each
cd ${0:A:h:h}; export COMMITTED=${COMMITTED-src/render,src/touch,src/hands,src/room}; n=$1; hs=(${(s:,:)2}); fr=(${(s:,:)${3:-40,60,80}}); node tools/shot.mjs --url "/?t0=1&room=fake&hands=${4:-poke}&clip=${5:-/assets/stage/stage.mp4}" --holos $2 --frames ${(j:,:)fr} --out out/raw/lead --port 5149 | sort | uniq -c | cut -c1-1500; [ $pipestatus[1] = 0 ] || exit 1
in=(); f=""; k=0; rows=""; for h in $hs; do r=""; for x in $fr; do p=out/raw/lead/$h-$(printf %05d $x).png; [ -f $p ] || continue 2; in+=(-i $p); f+="[$k]crop=600:480:360:120,scale=480:-2[a$k];"; r+="[a$k]"; k=$((k+1)); done; f+="${r}hstack=${#fr}[r$h];"; rows+="[r$h]"; done
c=$(( k / ${#fr} )); [ $c = 0 ] && exit 1; if [ $c = 1 ]; then m="${rows}null"; else m="${rows}vstack=$c"; fi; ffmpeg -v error -y $in -filter_complex "$f$m" out/raw/lead/$n.png && echo out/raw/lead/$n.png
