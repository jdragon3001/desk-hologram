#!/bin/zsh
# clip.sh <name> <clip> [seconds]   one clip as short steps in the quick lane, one at a time: 2 threads, each stops itself at 170 s,
# results saved between. A step that hits 170 s without saving anything goes to the cpu lane instead. RESUME=1 goes on from the saved parts.
# Result: out/c7/<name>/. A solved clip is put in media/jobs and filmed with the thread creature: out/raw/solver/sheets/<name>.jpg
cd ${0:A:h:h}; export SOLVE_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2 OPENBLAS_NUM_THREADS=2; H=../../../plans/tools/heavy; n=$1; c=$2; s=${3:-20}; j=../out/c7/$n; O=../out/raw/solver
mkdir -p $j $O/sheets; [[ -n $RESUME ]] || rm -f $j/{memo,net,need,part}_*.pkl(N); rm -f $j/solve.json; : > $j/log.txt; rc=75; k=0
step() { local m=$1; shift; local a="$(ls -la $j/*.pkl(N) 2>/dev/null)"; $H --kind quick --mem $m -- timeout -k 5 170 /usr/bin/time -l .venv/bin/python "$@" > $j/out.txt 2>> $j/log.txt; rc=$?
  if (( rc == 124 || rc == 137 )); then echo "stopped at 170 s: $1" >> $j/log.txt; if [[ "$a" != "$(ls -la $j/*.pkl(N) 2>/dev/null)" ]]; then rc=75; else $H --kind cpu --mem $m -- /usr/bin/time -l .venv/bin/python "$@" > $j/out.txt 2>> $j/log.txt; rc=$?; fi; fi; }
while (( rc == 75 && k++ < 40 )); do
  if [[ -n $(print $j/need_*.pkl(N)) ]]; then step 14 learned.py $j; (( rc == 0 )) && rc=75; (( rc == 1 && k < 30 )) && tail -30 $j/log.txt | grep -q 'command buffer' && { rc=75; k=$(( k + 5 )); }; else step 4 solve.py $c $j --defer --max-s $s; fi
done
R="rc $rc"; [[ -f ${c:h}/truth.json ]] && R=$(.venv/bin/python test/evaluate.py $j ${c:h}/truth.json); p=../media/truth/objectron/$n.pbdata; [[ $rc == 0 && -f $p ]] && R=$(.venv/bin/python test/arkit.py $j $p)
q=$(.venv/bin/python -c "import json,sys;q=json.load(open(sys.argv[1]))['quality'];q.pop('steps',0);print(json.dumps(q))" $j/solve.json 2>/dev/null); echo "$n | $R | $q" | tee -a $O/results.txt
(( rc )) && { grep -vE "h264|esolver|hydra" $j/log.txt | grep -B12 Error | tail -14; exit $rc; }
rm -f $j/{memo,net,need,part}_*.pkl(N); [[ -n $FILM_LATER ]] || zsh test/film.sh $n $c
