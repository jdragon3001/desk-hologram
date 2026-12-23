#!/bin/zsh
# batch.sh name=clip ...   solves several clips inside one heavy ticket, one after another; jobs land in out/raw/solver/<name>
# A missing media/truth/solver/<kind>/clip.mp4 is rendered first. Truth beside the clip is evaluated at once.
cd ${0:A:h:h}; renice 10 -p $$ >/dev/null; export OMP_NUM_THREADS=4
for a in "$@"; do n=${a%%=*}; c=${a#*=}; j=../out/raw/solver/$n; mkdir -p $j; echo "== $n $(date +%H:%M:%S)"
  [[ $c == */solver/*/clip.mp4 && ! -f $c ]] && .venv/bin/python test/synth.py ${c:h} ${c:h:t} 5
  .venv/bin/python solve.py $c $j 2>&1 | tee $j/log.txt | grep -v '"stage"'
  [[ -f ${c:h}/truth.json && -f $j/solve.json ]] && .venv/bin/python test/evaluate.py $j ${c:h}/truth.json
done
[[ -f ../out/raw/solver/ground.txt ]] || .venv/bin/python test/t_ground.py | tee ../out/raw/solver/ground.txt
echo "end $(date +%H:%M:%S)"
