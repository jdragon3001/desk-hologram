// PubChem SDF + PDB -> assets/molecule/molecules.json.  node tools/machine/mol2json.mjs <dir with .sdf/.pdb>
import fs from 'node:fs'; import path from 'node:path';
const d = process.argv[2], out = [], r = x => Math.round(x * 1000) / 1000;
const meta = { water:['Water','H2O',962], caffeine:['Caffeine','C8H10N4O2',2519], theobromine:['Theobromine','C7H8N4O2',5429], serotonin:['Serotonin','C10H12N2O',5202], dopamine:['Dopamine','C8H11NO2',681], aspirin:['Aspirin','C9H8O4',2244], glucose:['Glucose','C6H12O6',5793], capsaicin:['Capsaicin','C18H27NO3',1548943], resveratrol:['Resveratrol','C14H12O3',445154], vanillin:['Vanillin','C8H8O3',1183] };
const formula = a => { const c = {}; a.forEach(e => c[e] = (c[e] || 0) + 1); return ['C', 'H', ...Object.keys(c).filter(e => !'CH'.includes(e)).sort()].filter(e => c[e]).map(e => e + (c[e] > 1 ? c[e] : '')).join(''); };
for (const id in meta) {
  const L = fs.readFileSync(path.join(d, id + '.sdf'), 'utf8').split('\n'), n = +L[3].slice(0, 3), m = +L[3].slice(3, 6), e = [], p = [], b = [];
  for (let i = 0; i < n; i++) { const l = L[4 + i]; p.push(r(+l.slice(0, 10)), r(+l.slice(10, 20)), r(+l.slice(20, 30))); e.push(l.slice(31, 34).trim()); }
  for (let i = 0; i < m; i++) { const l = L[4 + n + i]; b.push(+l.slice(0, 3) - 1, +l.slice(3, 6) - 1, +l.slice(6, 9)); }
  const f = formula(e); if (id !== 'water' && f !== meta[id][1]) throw Error(id + ' formula ' + f);
  out.push({ id, name: meta[id][0], formula: meta[id][1], source: 'PubChem CID ' + meta[id][2], e, p, b });
}
{ // DNA: the Drew-Dickerson dodecamer; bonds from distances, as every viewer does
  const e = [], p = [], res = [], b = [];
  for (const l of fs.readFileSync(path.join(d, '1bna.pdb'), 'utf8').split('\n')) if (l.startsWith('ATOM')) { e.push(l.slice(76, 78).trim()); p.push(+l.slice(30, 38), +l.slice(38, 46), +l.slice(46, 54)); res.push(l.slice(17, 20).trim() + l[21] + l.slice(22, 26).trim() + '|' + l.slice(12, 16).trim()); }
  const R = { C: .76, N: .71, O: .66, P: 1.07 }; for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) { const q = Math.hypot(p[i*3]-p[j*3], p[i*3+1]-p[j*3+1], p[i*3+2]-p[j*3+2]); if (q < R[e[i]] + R[e[j]] + .25) b.push(i, j, 1); }
  out.push({ id: 'dna', name: 'DNA', formula: 'CGCGAATTCGCG', source: 'PDB 1BNA', e, p, b, res });
}
fs.writeFileSync('assets/molecule/molecules.json', JSON.stringify(out)); for (const m of out) console.log(m.id, m.e.length, m.b.length / 3, m.formula);
