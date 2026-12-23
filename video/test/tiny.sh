#!/bin/zsh
# The whole solver on a 480x270, 1.5 s room with exact truth and noisy true depth: a bug test, a few seconds of work.
cd ${0:A:h:h}; export OMP_NUM_THREADS=1 VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1 SYNTH_SCALE=.25; k=${1:-walk}; T=../out/raw/solver/tiny_$k
[[ -f $T/truth.json ]] || .venv/bin/python test/synth.py $T $k 1.5
.venv/bin/python test/oracle.py $T/clip.mp4 $T/job $T/truth.json 2>&1 | grep -v '"stage"'; .venv/bin/python test/evaluate.py $T/job $T/truth.json
