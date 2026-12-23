#!/bin/zsh
# C5: 60 s still camera with sensor noise and trembling depth: the light added to the desk is at most half the picture's own noise, drifts < 3% and never jumps > 6%.
cd ${0:A:h:h}; TOOL=c5.mjs exec tools/light/run.sh 1800
