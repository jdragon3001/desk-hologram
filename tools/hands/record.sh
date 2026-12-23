#!/bin/zsh
# The recording behind C1 and C2, in short pieces so that each fits a quick turn in tools/q. Pieces that exist are kept.
# tools/hands/record.sh [folder] [script:first seed:count ...]
cd ${0:A:h:h:h}; D=${1:-out/raw/hands/hands}; [[ $# -gt 0 ]] && shift; J=($@)
[[ $# -gt 0 ]] || J=(poke:1:8 pass:1:8 poke:9:8 hold:1:6 pass:9:8 poke:17:8 stretch:1:4 throw:1:6 cup:1:4 callback:1:4 wave:1:4 spin:1:4 clap:1:4 typing:1:4 drinking:1:4)
for j in $J; do a=(${(s.:.)j}); f=$D/$a[1]-$a[2].json; [[ -s $f ]] || Q_SEC=170 node tools/hands/render.mjs $f --scripts $a[1] --seed $a[2] --n $a[3] --keep 15 || echo "failed $j"; done
