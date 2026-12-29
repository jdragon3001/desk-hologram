#!/bin/zsh
# The quick check, about two minutes: no window, no webcam, no microphone. Needs Node, npm ci, and Google Chrome for the last part.
# ./test.sh page   runs only the parts whose name holds that word.
# PORT_BASE=5370 ./test.sh   uses ports 5370-5379 instead of 5140-5149.
cd "${0:A:h}"; export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" SHOT_QUEUED=1; bad=(); only=${1:-}
[ -d node_modules/three ] || { echo "Run npm ci first."; exit 1; }
run() { local n=$1 t=$SECONDS o; [[ $n == *$only* ]] || return 0; shift; if o=$("$@" 2>&1); then echo "pass  $n  $((SECONDS - t)) s"; else echo "$o" | cut -c1-600 | tail -40; echo "FAIL  $n"; bad+=$n; fi }
run "every hologram runs and its shaders compile" node tools/dry.mjs
run "a desk and a wall are found from exact depth" node tools/room/geo-test.mjs
if command -v ffmpeg >/dev/null; then
  [ -s out/raw/room/stage.rgba ] || { mkdir -p out/raw/room; ffmpeg -v error -y -i assets/stage/stage.mp4 -vf scale=640:360 -frames:v 60 -pix_fmt rgba -f rawvideo out/raw/room/stage.rgba; }
  run "the room is learned from the recorded desk" node tools/room/worker-test.mjs quick
else echo "skip  the room is learned from the recorded desk: needs ffmpeg (brew install ffmpeg)"; fi
if [ ! -d "/Applications/Google Chrome.app" -a ! -d "$HOME/Applications/Google Chrome.app" ]; then echo "skip  the page used like a person: needs Google Chrome"
else run "the page used like a person, in hidden Chrome" node tools/ui/page.mjs; fi
[ ${#bad} -eq 0 ] && echo "nothing failed" || { echo "failed: ${(j:, :)bad}"; exit 1; }
