#!/bin/zsh
# Every hologram runs 200 frames, takes every event and its shaders compile. No browser needed.
cd ${0:A:h:h}; node tools/dry.mjs
