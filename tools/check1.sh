#!/bin/zsh
# tools/check1.sh c7: runs one check and saves its output in out/checks/c7.txt, first line "pass|FAIL <commit> <time>"
cd ${0:A:h:h}; mkdir -p out/checks; o=out/checks/$1.txt; g=$(git rev-parse --short HEAD); zsh checks/$1.sh > $o.new 2>&1 && r=pass || r=FAIL
{ print "$r $g $(date '+%F %T')"; grep -v 'nice(5) failed' $o.new } > $o; rm $o.new; print "$1 $(head -1 $o)"; [ $r = pass ]
