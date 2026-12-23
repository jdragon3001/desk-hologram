#!/bin/zsh
# Queue one browser script: q.sh node tools/room/x.mjs ...   (fps runs: heavy --kind bench alone, not this)
cd ${0:A:h:h:h}; exec tools/q "$@"
