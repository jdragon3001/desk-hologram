#!/bin/sh
# One look round: capture free and posed states through the shared queue, then one sheet. tools/ref/round.sh jobs.json name cols crop [gpu|bench]
cd "$(dirname "$0")/../.."; rm -rf out/raw/thread/$2
lockf -k /tmp/desk-hologram-browser.lock ../../plans/tools/heavy --kind ${5:-gpu} --mem 2 -- node tools/ref/cap.mjs $1 out/raw/thread/$2 5143 || exit 1
n=$(ls out/raw/thread/$2/*.png | wc -l); ffmpeg -v error -y -pattern_type glob -i "out/raw/thread/$2/*.png" -vf "${4:-crop=640:480:320:150},tile=$3x$(( (n + $3 - 1) / $3 ))" -frames:v 1 out/raw/thread/$2-sheet.png
