#!/bin/zsh
# film.sh <name> <clip>   puts a solved clip in media/jobs, films it with the thread creature, contact sheet: out/raw/solver/sheets/<name>.jpg
cd ${0:A:h:h}; n=$1; c=$2; O=../out/raw/solver; cd ..; id=$(echo -n $n | md5 | cut -c1-12); d=media/jobs/$id; mkdir -p $d; cp out/c7/$n/{solve.json,depth.bin,frames.mp4} $d/; cp ${c#../} $d/input.mp4
cp out/c7/$n/cams.npz $d/; video/.venv/bin/python video/points.py $d
node -e 'const fs=require("fs"),[d,id,n]=process.argv.slice(1),s=JSON.parse(fs.readFileSync(d+"/solve.json"));fs.writeFileSync(d+"/job.json",JSON.stringify({id,name:n+".mp4",input:"input.mp4",dir:"/media/jobs/"+id+"/",state:"done",stage:"done",progress:1,message:s.quality.reason||"Ready",seconds:s.quality.seconds,quality:s.quality}))' $d $id $n
tools/q node video/test/e2e.mjs --job $id > out/c7/$n/film.txt 2>&1; tail -3 out/c7/$n/film.txt
f=out/raw/solver/e2e/$id.mp4; [[ -f $f ]] && N=$(ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 $f | tr -d ,) && ffmpeg -y -v error -i $f -vf "select='not(mod(n\,$((N/9>0?N/9:1))))',scale=640:-2,tile=3x3" -frames:v 1 -fps_mode vfr out/raw/solver/sheets/$n.jpg && echo "$id sheet out/raw/solver/sheets/$n.jpg"
