#!/bin/zsh
# One queue turn of batch.sh, never two at once: a second turn waits for the first to end.
while pgrep -qf 'zsh tools/truth/batch.sh'; do sleep 3; done
exec lockf -k /tmp/desk-hologram-truth.lock zsh ${0:A:h}/batch.sh
