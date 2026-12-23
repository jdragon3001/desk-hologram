#!/bin/zsh
# C12: ten objects x every look x every body.
cd ${0:A:h:h}; for i in 0 1 2 3 4; do tools/q node tools/bring/c12.mjs $i 5 & done; wait
node -e "const r=[0,1,2,3,4].flatMap(i=>JSON.parse(require(\"fs\").readFileSync(`out/raw/c12/part${i}.json`)));const b=r.filter(x=>x.bad);console.log(r.length+\" combinations, \"+b.length+\" bad\");b.slice(0,12).forEach(x=>console.log(x.f,x.look,x.kind,x.bad));process.exit(r.length>=600&&!b.length?0:1)"
