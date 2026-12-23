#!/bin/zsh
# C11: 59 files the importer never saw. At least 54 must do what is expected (load, or fail in plain words).
cd ${0:A:h:h}; [ -f media/corpus/list.json ] || { echo "run tools/bring/corpus.py first"; exit 1; }
for i in 0 1 2; do tools/q node tools/bring/c11.mjs $i 3 & done; wait
node -e "const r=[0,1,2].flatMap(i=>JSON.parse(require(\"fs\").readFileSync(`out/raw/c11/part${i}.json`)));const g=r.filter(x=>x.right).length,l=r.filter(x=>x.expect==\"load\"&&x.right).length;console.log(g+\" of \"+r.length+\" as expected, \"+l+\" loaded\");process.exit(r.length>=59&&g>=54?0:1)"
