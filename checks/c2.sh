#!/bin/zsh
# C2: see tools/hands/check.mjs. C1/C2 play back a recording of the real tracker on rendered hands with known truth.
cd ${0:A:h:h}
# a new recording takes hours of queue on a busy Mac: only made when there is none. tools/hands/record.sh adds the pieces still missing
[[ -n $(ls out/raw/hands/hands/*.json 2>/dev/null) ]] || tools/hands/record.sh || exit 1
node tools/hands/check.mjs c2
