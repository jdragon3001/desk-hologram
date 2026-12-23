#!/bin/zsh
# Runs every check and saves each output in out/checks/, the list in out/checks.log. Heavy parts queue themselves.
# REUSE=1 only lists the saved results, each with the commit and time it ran at, and runs nothing.
cd ${0:A:h:h}; mkdir -p out/checks; ok=0; bad=(); : > out/checks.log
for c in checks/*.sh; do n=${c:t:r}; [ $n = all ] && continue
  if [ -n "$REUSE" ]; then l="$n $(head -1 out/checks/$n.txt 2>/dev/null || print 'FAIL not run')"; else l=$(tools/check1.sh $n | tail -1); fi
  print -r -- "$l" | tee -a out/checks.log; [[ $l == "$n pass"* ]] && ((ok++)) || bad+=$n
done
print "passed $ok, failed ${#bad}: $bad" | tee -a out/checks.log; [[ ${#bad} -eq 0 ]]
