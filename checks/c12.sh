#!/bin/zsh
# C12: ten objects x every look x every body.
cd ${0:A:h:h}; mkdir -p out/raw/c12; rm -f out/raw/c12/part*.json; for i in {0..9}; do tools/q node tools/bring/c12.mjs $i 10 & done; wait
exec node tools/bring/c12-sum.mjs
