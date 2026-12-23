#!/bin/sh
# every hologram has its own sound, on time and clean
cd "$(dirname "$0")/.." && tools/q node tools/sound/check.mjs
