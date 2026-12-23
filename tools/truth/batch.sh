#!/bin/zsh
# Works through out/truth/queue.txt ("<script> <args>" per line) for about 27 minutes, then stops; every line is resumable.
# heavy --kind gpu --mem 10 -- zsh tools/truth/batch.sh        Lines may be added while it runs. A finished line moves to done.txt.
cd ${0:A:h}/../..; Q=out/truth/queue.txt; D=out/truth/done.txt; touch $Q $D; T0=$SECONDS
while true; do
  L=$(grep -vxFf $D $Q | grep -v '^#' | grep -v '^$' | head -1); [[ -z $L ]] && break
  A=(${=L}); S=$SECONDS; LEFT=$(( 1680 - (SECONDS - T0) )); TILL=$(( $(date -j -f %H:%M ${TRUTH_STOP:-06:45} +%s) - $(date +%s) )); (( TILL < LEFT )) && LEFT=$TILL; (( LEFT < 60 )) && break
  if [[ ${A[1]} == finish ]]; then media/truth/_assets/py/bin/python tools/truth/finish.py ${A[2,-1]} > out/truth/last.log 2>&1; R=$?; grep -E 'found|published' out/truth/last.log >> out/truth/batch.log
  else TRUTH_SECONDS=$LEFT blender -b --factory-startup --python-exit-code 3 -P tools/truth/${A[1]}.py -- ${A[2,-1]} > out/truth/last.log 2>&1; R=$?; grep -E 'reach|contacts' out/truth/last.log >> out/truth/batch.log; fi
  echo "$(date +%H:%M:%S) $R $((SECONDS - S))s $L" >> out/truth/batch.log
  (( R && R != 9 )) && cp out/truth/last.log "out/truth/fail-${A[1]}-${A[2]}.log"
  if (( R == 0 )); then echo "$L" >> $D; elif (( R != 9 )); then tail -5 out/truth/last.log >> out/truth/batch.log; echo "$L" >> $D; fi
done
