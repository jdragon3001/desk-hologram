#!/bin/zsh
# all.sh   the truth rooms, then the C7 clips in the order of stock.txt, three chains at a time
cd ${0:A:h:h}; V=../media/clips/phone; T=../media/truth
zsh test/clip.sh blender-m1-arc-daylight $T/move/m1-arc-daylight/clip.mp4
{ for n in $(<test/stock.txt); do echo $n $V/$n.mp4; done; echo raycast-walk $T/solver/walk/clip.mp4; } | xargs -P 3 -L 1 zsh -c 'RESUME=1 zsh test/clip.sh $0 $1 > ../out/c7/chain-$0.txt 2>&1; true'
