#!/bin/zsh
# Room: (1) geometry and worker logic against exact truth, no GPU; (2) the real models in Chrome on the stage plate: desk, pitch, fov, stillness.
cd ${0:A:h:h}; set -e
[[ -s out/raw/room/stage.rgba ]] || { mkdir -p out/raw/room; ffmpeg -v error -y -i media/test/stage.mp4 -vf scale=640:360 -frames:v 60 -pix_fmt rgba -f rawvideo out/raw/room/stage.rgba; }
node tools/room/geo-test.mjs
node tools/room/worker-test.mjs
tools/room/q.sh node tools/room/still.mjs
