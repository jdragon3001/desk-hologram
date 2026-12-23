#!/bin/zsh
# C11: 59 files the importer never saw. At least 54 must load right untouched; the broken ones must fail in plain words.
cd ${0:A:h:h}; [ -f media/corpus/list.json ] || { echo "run tools/bring/corpus.py first"; exit 1; }
for i in 0 1 2; do tools/q node tools/bring/c11.mjs $i 3 & done; wait
exec node tools/bring/c11-sum.mjs
