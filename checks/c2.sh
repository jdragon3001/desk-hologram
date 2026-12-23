#!/bin/zsh
# C2: see tools/hands/check.mjs. C1/C2 play back a recording of the real tracker on rendered hands with known truth.
cd ${0:A:h:h}
tools/hands/record.sh || exit 1
node tools/hands/check.mjs c2
