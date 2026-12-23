#!/bin/zsh
# C7 Phone video. Pinned points drift under 1.5 px at 1080p (95% of all point-frames) on every rendered room with truth,
# and at least 6 of 8 stock clips solve untouched while every other one ends with a plain reason.
cd ${0:A:h:h}; exec video/.venv/bin/python video/test/c7.py "$@"
