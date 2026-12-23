#!/bin/zsh
# The page as a person uses it, with every camera control of the room view.
cd ${0:A:h:h}; tools/q node tools/ui/page.mjs || exit 1
tools/q node tools/ui/late.mjs || exit 1
tools/q node tools/ui/late2.mjs || exit 1
tools/q node tools/ui/clicks.mjs || exit 1
tools/q node tools/ui/sound.mjs || exit 1
