#!/bin/zsh
# bakeoff.sh   the rivals on three clips, one short ticket each; ours is taken from out/c7 and out/raw/solver
cd ${0:A:h:h}; export OMP_NUM_THREADS=4 PYTORCH_ENABLE_MPS_FALLBACK=1; O=../out/raw/solver; mkdir -p $O/bake
one() { c=$1 r=$2 j=$O/bake/$1-$2; [[ -f $j/solve.json ]] && return; mkdir -p $j; f=../media/clips/phone/$c.mp4; [[ $c == s_walk ]] && f=../media/truth/solver/walk/clip.mp4
  K=(--kind quick --mem 5); [[ $r == vggt ]] && K=(--kind quick --mem 9); [[ $r == colmap ]] && K=(--kind cpu --mem 3 --max-min 30)
  ../../../plans/tools/heavy $K -- /usr/bin/time -l .venv/bin/python test/rival.py $r $f $j > $j/log.txt 2>&1
  if [[ ! -f $j/solve.json ]]; then R="failed: $(grep -E 'Error|no model' $j/log.txt | tail -1)"; elif [[ $c == s_walk ]]; then R=$(.venv/bin/python test/evaluate.py $j ../media/truth/solver/walk/truth.json 2>&1 | tail -1); else R=$(.venv/bin/python test/arkit.py $j ../media/truth/objectron/$c.pbdata 2>&1 | tail -1); fi; echo "$c $r $R" | tee -a $O/bake/results.txt; }
for c in s_walk cups-black-glossy-counter laptop-store-room-clutter; do for r in da3 vggt colmap; do one $c $r & sleep 1; done; done; wait
