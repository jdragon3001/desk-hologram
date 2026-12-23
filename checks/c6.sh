#!/bin/zsh
# C6: rooms rendered in Blender with a true glowing ball: our light must beat no light and the best plain blurred glow. Truth comes from tools/light/truth.py.
cd ${0:A:h:h}; TOOL=c6.mjs exec tools/light/run.sh
