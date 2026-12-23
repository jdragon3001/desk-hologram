#!/bin/zsh
# Runs every check, saves the output in out/checks.log. Heavy parts queue themselves through plans/tools/heavy.
cd ${0:A:h:h}; mkdir -p out; ok=0; bad=(); : > out/checks.log
for c in checks/*.sh; do [[ $c == checks/all.sh ]] && continue
  print -r -- "== $c" | tee -a out/checks.log
  if zsh $c >> out/checks.log 2>&1; then ((ok++)); print "   pass" | tee -a out/checks.log; else bad+=$c; print "   FAIL" | tee -a out/checks.log; fi
done
print "passed $ok, failed ${#bad}: $bad" | tee -a out/checks.log; [[ ${#bad} -eq 0 ]]
