#!/bin/zsh
# Double-click me. Starts the hologram and opens it in Chrome. Close this window to stop.
# PORT=5371 NO_OPEN=1 ./start.command   another port, and no browser window
cd "${0:A:h}"; export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; P=${PORT:-5140}; U="http://localhost:$P/"
command -v node >/dev/null || { echo "Node is missing. Install it from nodejs.org, then double-click again."; read -k1; exit 1; }
[ -d node_modules/three ] || { echo "First start: fetching parts"; npm ci --no-audit --no-fund || exit 1; }
for s in tools/hands/get-models.sh tools/room/get-models.sh; do [ -f $s ] && { sh $s --check >/dev/null 2>&1 || sh $s || echo "Some models are missing; the app still opens."; }; done
open_it() { [ -n "$NO_OPEN" ] && return; open -a "Google Chrome" "$U" 2>/dev/null || open "$U"; }
# A server from before the last update does not know the new parts, so it is replaced and not reused.
old=$(lsof -tnP -iTCP:$P -sTCP:LISTEN 2>/dev/null | head -1)
if [ -n "$old" ] && lsof -a -p "$old" -d cwd -Fn | grep -qE "^n$PWD(/|\$)"; then
  began=$(mktemp); touch -t "$(LC_ALL=C date -j -f "%a %b %d %T %Y" "$(LC_ALL=C ps -o lstart= -p "$old" | xargs)" +%Y%m%d%H%M.%S)" "$began"
  if [ -n "$(find server.mjs -type f -not -name '*.pyc' -newer "$began" | head -1)" ]; then echo "Starting the new version."; kill "$old"; for i in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$old" 2>/dev/null || break; sleep .5; done; kill -9 "$old" 2>/dev/null; fi
  rm -f "$began"
fi
if curl -sf -m 2 "${U}api/holograms" >/dev/null; then open_it; exit 0; fi
node server.mjs $P & S=$!; trap "kill $S 2>/dev/null" EXIT INT TERM HUP
for i in {1..50}; do curl -sf -m 1 "${U}api/holograms" >/dev/null && break; sleep .1; done; open_it; echo "Hologram is open at $U  Close this window to stop it."; wait $S
