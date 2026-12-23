#!/bin/zsh
# heavy --kind gpu --mem 14 -- zsh test/bakeoff.sh     the rivals on three clips; ours is taken from the solver batch
cd ${0:A:h:h}; export OMP_NUM_THREADS=4 PYTORCH_ENABLE_MPS_FALLBACK=1; O=../out/raw/solver; V=../media/clips/phone
for c in s_walk cups-black-glossy-counter laptop-store-room-clutter; do for r in da3 vggt colmap; do j=$O/bake/$c-$r; [[ -f $j/solve.json ]] && continue; mkdir -p $j
  f=$V/$c.mp4; [[ $c == s_walk ]] && f=$O/s_walk/clip.mp4; .venv/bin/python test/rival.py $r $f $j > $j/log.txt 2>&1 || tail -3 $j/log.txt
  if [[ $c == s_walk ]]; then R=$(.venv/bin/python test/evaluate.py $j $O/s_walk/truth.json 2>&1 | tail -1); else R=$(.venv/bin/python test/arkit.py $j ../media/truth/objectron/$c.pbdata 2>&1 | tail -1); fi; echo "$c $r $R" | tee -a $O/bake/results.txt
done; done
