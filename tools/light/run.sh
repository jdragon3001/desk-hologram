#!/bin/sh
# look.mjs through the shared queue
cd "$(dirname "$0")/../.." && if [ "${KIND:-gpu}" = gpu ]; then exec tools/q node tools/light/${TOOL:-look.mjs} "$@"; fi; exec lockf -k /tmp/desk-hologram-browser.lock ../../plans/tools/heavy --kind ${KIND:-gpu} --mem 2 --max-min 15 --project desk-hologram -- node tools/light/${TOOL:-look.mjs} "$@"
