#!/bin/zsh
# batch.sh   works through out/raw/solver/todo.txt ("name clip") one after another inside one heavy ticket, for 25 minutes at most.
# heavy --kind gpu --mem 12 -- zsh test/batch.sh      Run it again to go on. Results: out/raw/solver/<name>/, results.txt
# A missing media/truth/solver/<kind>/clip.mp4 is rendered first. Truth or ARKit poses beside the clip are compared at once.
cd ${0:A:h:h}; export OMP_NUM_THREADS=4; O=../out/raw/solver; D=$O/done.txt; touch $D
while (( SECONDS < 1500 )); do
  L=$(grep -vxFf $D $O/todo.txt | grep -v '^$' | head -1); [[ -z $L ]] && break; n=${L%% *}; c=${L#* }; j=$O/$n; mkdir -p $j; echo "== $n $(date +%H:%M:%S)"
  [[ $c == */solver/*/clip.mp4 && ! -f ${c:h}/truth.json ]] && .venv/bin/python test/synth.py ${c:h} ${c:h:t} 5
  .venv/bin/python solve.py $c $j > $j/out.txt 2> $j/log.txt; grep -vE "h264|esolver|hydra" $j/log.txt | tail -25
  R=""; [[ -f ${c:h}/truth.json ]] && R=$(.venv/bin/python test/evaluate.py $j ${c:h}/truth.json); p=../media/truth/objectron/${c:t:r}.pbdata; [[ -f $p ]] && R=$(.venv/bin/python test/arkit.py $j $p)
  echo "$n $R" | tee -a $O/results.txt; echo $L >> $D
done; echo "end $(date +%H:%M:%S)"
