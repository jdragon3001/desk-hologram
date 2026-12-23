#!/bin/zsh
# C4: 15 minutes with everything live, at least 30 finished frames a second in every half minute. MIN=1 for a quick look.
cd ${0:A:h:h}; exec ../../plans/tools/heavy --kind bench --mem 3 --max-min 25 --project desk-hologram -- node tools/c4.mjs ${MIN:-15}
