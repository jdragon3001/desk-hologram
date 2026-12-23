#!/bin/zsh
# C3: see tools/hands/check.mjs. C1/C2 play back a recording of the real tracker on rendered hands with known truth.
cd ${0:A:h:h}

node tools/hands/check.mjs c3
