#!/bin/zsh
# all.sh   works through order.txt ("name clip seconds") one at a time; solved ones are skipped; no new start after 07:15.
# Films are made beside it, one after another, in the shared browser worker.
cd ${0:A:h:h}; C=../out/c7; export FILM_LATER=1; late() { (( $(date +%H%M) >= 715 && $(date +%H) < 20 )); }
film() { [[ -s $C/$1/depth.bin && ! -f $C/$1/sheet.txt ]] && { zsh test/film.sh $1 $2 > $C/$1/sheet.txt 2>&1 < /dev/null & }; }
for l in "${(@f)$(<test/order.txt)}"; do a=(${=l}); [[ -f $C/$a[1]/solve.json ]] && { film $a[1] $a[2]; continue; }; late && { echo "$(date +%H:%M): $a[1] not started"; continue; }
  [[ -f $a[2] ]] || { echo "$a[1]: no clip yet"; continue; }; RESUME=1 zsh test/clip.sh $a[1] $a[2] $a[3] < /dev/null; film $a[1] $a[2]; done; wait
