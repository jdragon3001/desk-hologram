#!/bin/zsh
# Room: (1) geometry and worker logic against exact truth, no GPU; (2) the real models in Chrome on the stage plate: desk, pitch, fov, stillness.
cd ${0:A:h:h}; set -e
[[ -s out/raw/room/stage.rgba ]] || { mkdir -p out/raw/room; ffmpeg -v error -y -i assets/stage/stage.mp4 -vf scale=640:360 -frames:v 60 -pix_fmt rgba -f rawvideo out/raw/room/stage.rgba; }
# the stage with heavy grain and slowly drifting exposure, 8 s that loop
N=out/raw/room/clips/noisy.mp4; [[ -s $N ]] || { mkdir -p ${N:h}; ffmpeg -v error -y -stream_loop 8 -i assets/stage/stage.mp4 -t 8 -vf "noise=alls=14:allf=t+u,eq=brightness='0.012*sin(t*0.7854)':eval=frame" -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p $N; }
node tools/room/geo-test.mjs
node tools/room/worker-test.mjs
tools/room/q.sh node tools/room/still.mjs
