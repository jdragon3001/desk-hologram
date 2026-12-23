#!/bin/zsh
# Double-click me. Starts the hologram and opens it in Chrome. Close this window to stop.
cd "${0:A:h}"; export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; P=5140; U="http://localhost:$P/"
command -v node >/dev/null || { echo "Node is missing. Install it from nodejs.org, then double-click again."; read -k1; exit 1; }
[ -d node_modules/three ] || { echo "First start: fetching parts"; npm ci --no-audit --no-fund || exit 1; }
for s in tools/hands/get-models.sh tools/room/get-models.sh; do [ -f $s ] && { sh $s --check >/dev/null 2>&1 || sh $s || echo "Some models are missing; the app still opens."; }; done
open_it() { open -a "Google Chrome" "$U" 2>/dev/null || open "$U"; }
if curl -sf -m 2 "${U}api/holograms" >/dev/null; then open_it; exit 0; fi
node server.mjs $P & S=$!; trap "kill $S 2>/dev/null" EXIT INT TERM HUP
for i in {1..50}; do curl -sf -m 1 "${U}api/holograms" >/dev/null && break; sleep .1; done; open_it; echo "Hologram is open at $U  Close this window to stop it."; wait $S
