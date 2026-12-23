#!/bin/zsh
# clip.sh <name> <clip>   one clip as a chain of short tickets: processor work in the cpu lane, network work in the quick lane.
# RESUME=1 goes on from the stages already on disk.
# Result: out/c7/<name>/. A solved clip is put in media/jobs and filmed with the thread creature: out/raw/solver/sheets/<name>.jpg
cd ${0:A:h:h}; export OMP_NUM_THREADS=4 VECLIB_MAXIMUM_THREADS=4 OPENBLAS_NUM_THREADS=4; H=../../../plans/tools/heavy; n=$1; c=$2; j=../out/c7/$n; O=../out/raw/solver
mkdir -p $j $O/sheets; [[ -n $RESUME ]] || rm -f $j/{memo,net,need}_*.pkl(N); rm -f $j/solve.json; : > $j/log.txt; rc=75; k=0
while (( rc == 75 && k++ < 4 )); do
  $H --kind cpu --mem 4 -- /usr/bin/time -l .venv/bin/python solve.py $c $j --defer > $j/out.txt 2>> $j/log.txt; rc=$?
  if (( rc == 75 )); then $H --kind quick --mem 5 -- /usr/bin/time -l .venv/bin/python learned.py $j >> $j/log.txt 2>&1 || { rc=99; break; }; fi
done
R="rc $rc"; [[ -f ${c:h}/truth.json ]] && R=$(.venv/bin/python test/evaluate.py $j ${c:h}/truth.json); p=../media/truth/objectron/$n.pbdata; [[ $rc == 0 && -f $p ]] && R=$(.venv/bin/python test/arkit.py $j $p)
q=$(.venv/bin/python -c "import json,sys;q=json.load(open(sys.argv[1]))['quality'];q.pop('steps',0);print(json.dumps(q))" $j/solve.json 2>/dev/null); echo "$n | $R | $q" | tee -a $O/results.txt
(( rc )) && { grep -vE "h264|esolver|hydra" $j/log.txt | grep -B12 Error | tail -14; exit $rc; }
rm -f $j/{memo,net,need}_*.pkl(N); cd ..; id=$(echo -n $n | md5 | cut -c1-12); d=media/jobs/$id; mkdir -p $d; cp out/c7/$n/{solve.json,depth.bin,frames.mp4} $d/; cp ${c#../} $d/input.mp4
node -e 'const fs=require("fs"),[d,id,n]=process.argv.slice(1),s=JSON.parse(fs.readFileSync(d+"/solve.json"));fs.writeFileSync(d+"/job.json",JSON.stringify({id,name:n+".mp4",input:"input.mp4",dir:"/media/jobs/"+id+"/",state:"done",stage:"done",progress:1,message:s.quality.reason||"Ready",seconds:s.quality.seconds,quality:s.quality}))' $d $id $n
tools/q node video/test/e2e.mjs --job $id > out/c7/$n/film.txt 2>&1; tail -3 out/c7/$n/film.txt
f=out/raw/solver/e2e/$id.mp4; [[ -f $f ]] && N=$(ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 $f | tr -d ,) && ffmpeg -y -v error -i $f -vf "select='not(mod(n\,$((N/9>0?N/9:1))))',scale=640:-2,tile=3x3" -frames:v 1 -fps_mode vfr out/raw/solver/sheets/$n.jpg && echo "$id sheet out/raw/solver/sheets/$n.jpg"
