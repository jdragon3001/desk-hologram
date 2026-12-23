#!/bin/zsh
# Queue one browser script: q.sh node tools/room/x.mjs ...   (fps runs: heavy --kind bench alone, not this)
cd ${0:A:h:h:h}; exec lockf -k /tmp/desk-hologram-browser.lock ../../plans/tools/heavy --kind gpu --mem 2 -- "$@"
