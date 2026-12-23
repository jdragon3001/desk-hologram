#!/bin/zsh
# C2: see tools/hands/check.mjs. C1/C2 play back a recording of the real tracker on rendered hands with known truth.
cd ${0:A:h:h}
[[ -s out/raw/hands/hands.json ]] || node tools/hands/render.mjs out/raw/hands/hands.json --n 24 || exit 1
node tools/hands/check.mjs c2
