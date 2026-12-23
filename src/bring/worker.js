// Off the main thread: any file → one clean model. Reads, bakes transforms, throws out broken triangles, welds, thins, finds which way is up,
// centres it, splits it into parts, and works out normals, feature edges and surface samples for the looks.
import * as THREE from 'three';
import { MeshoptSimplifier as MS } from 'three/addons/libs/meshopt_simplifier.module.js';
const say = (message, progress) => postMessage({ type: 'progress', message, progress });
const fail = m => { const e = new Error(m); e.friendly = m; return e; };
const text = b => new TextDecoder().decode(b);
async function dom() { if (!self.DOMParser) { const l = await import('linkedom/worker'); self.DOMParser = l.DOMParser; } }
const matOf = m => ({ color: m?.color ? m.color.toArray() : [.72, .72, .74], metal: m?.metalness ?? 0, rough: m?.roughness ?? (m?.shininess ? Math.max(.15, 1 - m.shininess / 120) : .55), opacity: m?.opacity ?? 1, vc: !!m?.vertexColors });
const one = (name, g, mat) => [{ name, g, start: 0, count: Infinity, m: new THREE.Matrix4(), mat }];
const fromObject = root => {
  root.updateMatrixWorld(true); const out = [];
  root.traverse(o => { if (!o.isMesh || !o.geometry?.attributes?.position) return; const g = o.geometry, many = Array.isArray(o.material), ms = many ? o.material : [o.material], gs = many && g.groups.length ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }]; for (const q of gs) out.push({ name: o.name, g, start: q.start, count: q.count, m: o.matrixWorld.clone(), mat: matOf(ms[q.materialIndex] ?? ms[0]) }); });
  return out;
};
function mtl(t) { const mats = {}; let cur; for (const ln of t.split(/\r?\n/)) { const [a, ...v] = ln.replace(/(^|\s)#.*$/, '').trim().split(/\s+/); if (a === 'newmtl') cur = mats[v.join(' ')] = { color: [.72, .72, .74], metal: 0, rough: .55, opacity: 1 }; else if (!cur) continue; else if (a === 'Kd') cur.color = v.slice(0, 3).map(x => Math.pow(+x, 2.2)); else if (a === 'd') cur.opacity = +v[0]; else if (a === 'Ns') cur.rough = Math.sqrt(2 / (Math.max(0, +v[0]) + 2)); else if (a === 'map_Kd') cur.map = v.at(-1); } return mats; }
async function read(name, ext, files) {
  const buf = files[name];
  if (ext === 'stl') { const { STLLoader } = await import('three/addons/loaders/STLLoader.js'), g = new STLLoader().parse(buf); return { up: 'z', unit: 'mm', list: one(name, g, { ...matOf(), vc: !!g.attributes.color }) }; }
  if (ext === 'obj') {
    const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js'), t = text(buf).replace(/[ \t]#.*$/gm, ''), want = /^mtllib\s+(.+)$/m.exec(t)?.[1]?.trim(), k = Object.keys(files).find(f => f === want || f.endsWith('/' + want)) ?? Object.keys(files).find(f => /\.mtl$/i.test(f)), mats = k ? mtl(text(files[k])) : {}, out = [];
    new OBJLoader().parse(t).traverse(o => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material], gs = o.geometry.groups.length ? o.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }]; for (const q of gs) out.push({ name: o.name, g: o.geometry, start: q.start, count: q.count, m: new THREE.Matrix4(), mat: { ...matOf(), ...(mats[(ms[q.materialIndex] ?? ms[0])?.name] ?? {}), vc: !!o.geometry.attributes.color } }); });
    return { up: 'y', list: out };
  }
  if (ext === 'ply') { const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js'), g = new PLYLoader().parse(buf); return g.index ? { up: 'y', list: one(name, g, { ...matOf(), vc: !!g.attributes.color }) } : { up: 'y', cloud: g }; }
  if (/^(step|stp|iges|igs|brep)$/.test(ext)) {
    say('Reading the CAD surfaces', .25); self.window ??= self; const src = await fetch('/node_modules/occt-import-js/dist/occt-import-js.js').then(r => r.text());
    const occt = await (0, eval)(src + ';occtimportjs')({ locateFile: f => '/node_modules/occt-import-js/dist/' + f }), r = occt[ext[0] === 'i' ? 'ReadIgesFile' : ext === 'brep' ? 'ReadBrepFile' : 'ReadStepFile'](new Uint8Array(buf), { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: .0008, angularDeflection: .35 });
    if (!r.success || !r.meshes.length) throw fail('This CAD file has no solid shapes in it.');
    return { up: 'z', unit: 'mm', list: r.meshes.flatMap(m => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3)); g.setIndex(Array.from(m.index.array)); return one(m.name, g, { color: m.color ? m.color.map(x => Math.pow(x, 2.2)) : [.6, .62, .66], metal: .55, rough: .38, opacity: 1 }); }) };
  }
  if (ext === '3mf') { await dom(); const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js'); const P = self.DOMParser; self.DOMParser = class extends P { parseFromString(t, k) { return super.parseFromString(t.replace(/<(\/?)\w+:/g, '<$1'), k); } }; try { return { up: 'z', unit: 'mm', list: fromObject(new ThreeMFLoader().parse(buf)) }; } finally { self.DOMParser = P; } }
  if (ext === 'dae') { await dom(); const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js'); return { up: 'y', list: fromObject(new ColladaLoader().parse(text(buf), '').scene) }; }
  if (/^usd[zac]?$/.test(ext)) { const { USDLoader } = await import('three/addons/loaders/USDLoader.js'); return { up: 'y', list: fromObject(new USDLoader().parse(buf)) }; }
  throw fail(`Files of type .${ext} are not supported.`);
}
// weld by exact position (and uv when there is a picture on it), drop broken and flat triangles
function weld(q, tick) {
  const pa = q.g.attributes.position, uv = q.mat.map ? q.g.attributes.uv : null, ca = q.mat.vc && q.g.attributes.color, ix = q.g.index, T = q.count / 3 | 0, flip = q.m.determinant() < 0, v = new THREE.Vector3();
  const vp = [], vu = [], vc = [], idx = new Uint32Array(T * 3), H = new Int32Array(1 << Math.ceil(Math.log2(Math.max(16, T * 6)))).fill(-1), mask = H.length - 1, f = new Float32Array(3), fi = new Int32Array(f.buffer), o = [0, 0, 0]; let k = 0, bad = 0;
  for (let t = 0; t < T; t++) {
    let ok = true;
    for (let j = 0; j < 3; j++) {
      const i = ix ? ix.getX(q.start + t * 3 + j) : q.start + t * 3 + j; v.fromBufferAttribute(pa, i).applyMatrix4(q.m); if (!(Math.abs(v.x) < 1e12 && Math.abs(v.y) < 1e12 && Math.abs(v.z) < 1e12)) { ok = false; break; }
      f[0] = v.x + 0; f[1] = v.y + 0; f[2] = v.z + 0; const U = uv ? uv.getX(i) : 0, W = uv ? uv.getY(i) : 0; let h = (Math.imul(fi[0], 73856093) ^ Math.imul(fi[1], 19349663) ^ Math.imul(fi[2], 83492791)) >>> 0, id; h = (h ^ h >>> 13) & mask;
      while ((id = H[h]) >= 0) { if (vp[id * 3] === f[0] && vp[id * 3 + 1] === f[1] && vp[id * 3 + 2] === f[2] && (!uv || (vu[id * 2] === U && vu[id * 2 + 1] === W))) break; h = (h + 1) & mask; }
      if (id < 0) { id = vp.length / 3; H[h] = id; vp.push(f[0], f[1], f[2]); if (uv) vu.push(U, W); if (ca) vc.push(ca.getX(i), ca.getY(i), ca.getZ(i)); } o[j] = id;
    }
    if (!ok || o[0] === o[1] || o[1] === o[2] || o[0] === o[2]) { bad++; continue; }
    idx[k++] = o[0]; idx[k++] = flip ? o[2] : o[1]; idx[k++] = flip ? o[1] : o[2]; if (t && !(t & 262143)) tick(t / T);
  }
  return { I: idx.slice(0, k), pos: Float32Array.from(vp), uv: uv ? vu : null, col: ca ? vc : null, mat: q.mat, name: q.name, bad };
}
// disconnected pieces become parts, so the exploded view works on a single STL too
function splitParts(P) {
  const out = [];
  P.forEach((p, key) => {
    const nv = p.pos.length / 3, par = new Uint32Array(nv); for (let i = 0; i < nv; i++) par[i] = i; const f = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let t = 0; t < p.I.length; t += 3) { const a = f(p.I[t]); par[f(p.I[t + 1])] = a; par[f(p.I[t + 2])] = f(a); }
    const cnt = new Map(); for (let t = 0; t < p.I.length; t += 3) { const r = f(p.I[t]); cnt.set(r, (cnt.get(r) ?? 0) + 1); }
    const room = Math.max(1, Math.min(60, 200 - out.length)); if (cnt.size < 2 || cnt.size > 4000 || p.uv || room < 2) return out.push({ ...p, key });
    const top = [...cnt].sort((a, b) => b[1] - a[1]), id = new Map(top.map(([r], i) => [r, Math.min(i, room - 1)])), B = Array.from({ length: Math.min(room, top.length) }, () => []); for (let t = 0; t < p.I.length; t += 3) B[id.get(f(p.I[t]))].push(p.I[t], p.I[t + 1], p.I[t + 2]); for (const I of B) out.push({ ...p, I: Uint32Array.from(I), key });
  });
  return out;
}
function sample({ pos, nor, col, part, cell }, N) {
  const T = pos.length / 9, cum = new Float64Array(T); let s = 0; for (let t = 0; t < T; t++) { const o = t * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2]; s += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx); cum[t] = s; }
  const S = { pos: new Float32Array(N * 3), nor: new Float32Array(N * 3), col: new Float32Array(N * 3), part: new Float32Array(N), cell: new Float32Array(N) }; let t = 0;
  for (let i = 0; i < N; i++) { const x = (i + Math.random()) / N * s; while (t < T - 1 && cum[t] < x) t++; let u = Math.random(), w = Math.random(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const o = t * 9; for (let j = 0; j < 3; j++) { S.pos[i * 3 + j] = pos[o + j] * (1 - u - w) + pos[o + 3 + j] * u + pos[o + 6 + j] * w; S.nor[i * 3 + j] = nor[o + j]; S.col[i * 3 + j] = col[o + j]; } S.part[i] = part[t * 3]; S.cell[i] = cell[t * 3]; }
  return S;
}
async function process({ list, up, unit }) {
  let nt = 0; for (const q of list) { q.count = Math.min(q.count, (q.g.index ? q.g.index.count : q.g.attributes.position.count) - q.start); nt += Math.max(0, q.count / 3 | 0); } if (!nt) throw fail('There is no visible shape in this file.'); if (nt > 14e6) throw fail(`This model has ${Math.round(nt / 1e6)} million triangles. Up to 14 million fit.`);
  const P = [], srcTris = nt, keep = Math.min(1, 520000 / nt), word = nt > 3e5 ? `Cleaning ${Math.round(nt / 1000)} thousand triangles` : 'Cleaning', v = new THREE.Vector3(); let bad = 0;
  for (const [qi, q] of list.entries()) {
    say(word, .3 + .3 * qi / list.length); const p = weld(q, x => say(word, .3 + .3 * (qi + x) / list.length)); bad += p.bad; if (!p.I.length) continue;
    if (keep < .95 && p.I.length > 3000) { await MS.ready; const want = Math.max(900, (p.I.length * keep / 3 | 0) * 3); let r = MS.simplify(p.I, p.pos, 3, want, .004, []); if (r[0].length > want * 1.5) r = MS.simplifySloppy(p.I, p.pos, 3, null, want, .02); p.I = Uint32Array.from(r[0]); } P.push(p);
  }
  if (!P.length) throw fail('Every triangle in this file is broken, so there is nothing to show.');
  // CAD and print files are z-up, unless the model clearly stands better the other way
  const box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(); for (const p of P) for (const i of p.I) box.expandByPoint(v.fromArray(p.pos, i * 3));
  const foot = ax => { const lo = box.min.getComponent(ax), z = box.getSize(new THREE.Vector3()), eps = z.getComponent(ax) * .012 + 1e-9; let s = 0; for (const p of P) for (let t = 0; t < p.I.length; t += 3) { a.fromArray(p.pos, p.I[t] * 3); b.fromArray(p.pos, p.I[t + 1] * 3); d.fromArray(p.pos, p.I[t + 2] * 3); if (a.getComponent(ax) - lo < eps && b.getComponent(ax) - lo < eps && d.getComponent(ax) - lo < eps) s += b.sub(a).cross(d.sub(a)).length(); } return s / 2 / Math.max(1e-12, z.x * z.y * z.z / Math.max(1e-9, z.getComponent(ax))); };
  const zUp = up === 'z' && !(foot(2) < .02 && foot(1) > .12), R = new THREE.Matrix4(); if (zUp) R.makeRotationX(-Math.PI / 2); box.applyMatrix4(R); const size = box.getSize(new THREE.Vector3()), big = Math.max(size.x, size.y, size.z); if (!(big > 0)) throw fail('This model has no size.');
  const c = box.getCenter(new THREE.Vector3()), S = .19 / big, M = new THREE.Matrix4().makeScale(S, S, S).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).multiply(R), metres = unit === 'mm' ? .001 : big > 2500 ? .001 : big > 25 ? .01 : 1; let real = big * metres / .19; if (real > 60 || real < .02) real = null;
  say('Finding its edges', .7); const LP = splitParts(P); let tn = 0; for (const p of LP) tn += p.I.length; const G = { pos: new Float32Array(tn * 3), nor: new Float32Array(tn * 3), uv: new Float32Array(tn * 2), col: new Float32Array(tn * 3).fill(1), part: new Float32Array(tn), cell: new Float32Array(tn) }, groups = [], edges = [], ePart = [], eCell = [], parts = [], cosC = Math.cos(38 * Math.PI / 180); let w = 0;
  const seeds = Array.from({ length: 28 }, (_, i) => { const g = i * 2.39996, y = 1 - 2 * (i + .5) / 28, r = Math.sqrt(1 - y * y), k = .25 + .75 * ((i * 7919) % 28) / 28; return [Math.cos(g) * r * k * size.x * S * .5, y * k * size.y * S * .5, Math.sin(g) * r * k * size.z * S * .5]; }), cells = seeds.map(() => ({ n: 0, c: [0, 0, 0] }));
  LP.forEach((p, pc) => {
    const nv = p.pos.length / 3, T = p.I.length / 3, q = new Float32Array(p.pos.length), fn = new Float32Array(T * 3), fl = new Float32Array(T), deg = new Uint32Array(nv + 1); for (let i = 0; i < nv; i++) v.fromArray(p.pos, i * 3).applyMatrix4(M).toArray(q, i * 3);
    for (let t = 0; t < T; t++) { a.fromArray(q, p.I[t * 3] * 3); b.fromArray(q, p.I[t * 3 + 1] * 3).sub(a); d.fromArray(q, p.I[t * 3 + 2] * 3).sub(a); b.cross(d).toArray(fn, t * 3); fl[t] = b.length() || 1e-20; for (let j = 0; j < 3; j++) deg[p.I[t * 3 + j] + 1]++; }
    for (let i = 0; i < nv; i++) deg[i + 1] += deg[i]; const at = deg.slice(), adj = new Uint32Array(T * 3); for (let t = 0; t < T; t++) for (let j = 0; j < 3; j++) adj[at[p.I[t * 3 + j]]++] = t;
    const cs = (u, t) => (fn[u * 3] * fn[t * 3] + fn[u * 3 + 1] * fn[t * 3 + 1] + fn[u * 3 + 2] * fn[t * 3 + 2]) / (fl[u] * fl[t]), g0 = w, C = [0, 0, 0];
    for (let t = 0; t < T; t++) {
      const m = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let x = 0; x < 3; x++) m[x] += q[p.I[t * 3 + j] * 3 + x] / 3; let bs = 0, bd = 1e9; for (let s = 0; s < 28; s++) { const e = (m[0] - seeds[s][0]) ** 2 + (m[1] - seeds[s][1]) ** 2 + (m[2] - seeds[s][2]) ** 2; if (e < bd) { bd = e; bs = s; } } cells[bs].n++; for (let x = 0; x < 3; x++) { C[x] += m[x]; cells[bs].c[x] += m[x]; }
      for (let j = 0; j < 3; j++) { // a corner's normal: the faces around it that turn less than 38 degrees
        const i = p.I[t * 3 + j]; let nx = 0, ny = 0, nz = 0; for (let k = deg[i]; k < deg[i + 1]; k++) { const u = adj[k]; if (u === t || cs(u, t) > cosC) { nx += fn[u * 3]; ny += fn[u * 3 + 1]; nz += fn[u * 3 + 2]; } } const l = 1 / (Math.hypot(nx, ny, nz) || 1);
        for (let x = 0; x < 3; x++) { G.pos[w * 3 + x] = q[i * 3 + x]; if (p.col) G.col[w * 3 + x] = p.col[i * 3 + x]; } G.nor[w * 3] = nx * l; G.nor[w * 3 + 1] = ny * l; G.nor[w * 3 + 2] = nz * l; if (p.uv) { G.uv[w * 2] = p.uv[i * 2]; G.uv[w * 2 + 1] = p.uv[i * 2 + 1]; } G.part[w] = pc; G.cell[w] = bs; w++;
      }
      if (edges.length < 9e5) for (let j = 0; j < 3; j++) { // an edge is drawn where two faces meet at an angle, or where the surface ends
        const i = p.I[t * 3 + j], h = p.I[t * 3 + (j + 1) % 3]; let o = -1; for (let k = deg[i]; k < deg[i + 1]; k++) { const u = adj[k]; if (u !== t && (p.I[u * 3] === h || p.I[u * 3 + 1] === h || p.I[u * 3 + 2] === h)) { o = u; break; } } if (o > t ? cs(o, t) > .88 : o >= 0) continue; for (const z of [i, h]) edges.push(q[z * 3], q[z * 3 + 1], q[z * 3 + 2]); ePart.push(pc); eCell.push(bs);
      }
    }
    parts.push({ name: p.name, c: C.map(x => x / T), n: T }); const last = groups.at(-1); if (last?.key === p.key) last.count += w - g0; else groups.push({ start: g0, count: w - g0, mat: p.mat, key: p.key });
  });
  say('Almost there', .92); for (const s of cells) if (s.n) s.c = s.c.map(x => x / s.n);
  return { ...G, groups: groups.map(({ start, count, mat }) => ({ start, count, mat })), edges: Float32Array.from(edges), ePart: Float32Array.from(ePart), eCell: Float32Array.from(eCell), samples: sample(G, 42000), parts, cells, half: size.multiplyScalar(S / 2).toArray(), real, tris: w / 3, srcTris, bad, zUp };
}
function cloud(g) {
  const p = g.attributes.position.array, n = p.length / 3, ca = g.attributes.color; if (!n) throw fail('This file is empty.'); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()).toArray(), z = g.boundingBox.getSize(new THREE.Vector3()), S = .19 / Math.max(z.x, z.y, z.z, 1e-12), N = Math.min(n, 400000), P = new Float32Array(N * 3), C = new Float32Array(N * 3).fill(1);
  for (let i = 0; i < N; i++) { const j = i * n / N | 0; for (let x = 0; x < 3; x++) { P[i * 3 + x] = (p[j * 3 + x] - c[x]) * S; if (ca) C[i * 3 + x] = ca.getComponent(j, x); } }
  return { cloud: true, samples: { pos: P, nor: new Float32Array(N * 3), col: C, part: new Float32Array(N), cell: new Float32Array(N) }, half: z.multiplyScalar(S / 2).toArray(), parts: [{ c: [0, 0, 0], n: N }], cells: [], tris: 0 };
}
self.onmessage = async ({ data }) => {
  try {
    let r; say('Reading', .15);
    if (data.list) r = { up: 'y', list: data.list.map(q => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q.pos, 3)); if (q.uv) g.setAttribute('uv', new THREE.BufferAttribute(q.uv, 2)); if (q.col) g.setAttribute('color', new THREE.BufferAttribute(q.col, q.colSize)); if (q.idx) g.setIndex(new THREE.BufferAttribute(q.idx, 1)); return { name: q.name, g, start: q.start, count: q.count, m: new THREE.Matrix4().fromArray(q.m), mat: q.mat }; }) }; else r = await read(data.name, data.ext, data.files);
    const m = r.cloud ? cloud(r.cloud) : await process(r); postMessage({ type: 'done', model: m }, [...new Set([...Object.values(m), ...Object.values(m.samples)].filter(ArrayBuffer.isView).map(x => x.buffer))]);
  } catch (e) { postMessage({ type: 'failed', message: e.friendly ?? (e instanceof RangeError ? 'This file is damaged or cut short.' : 'This file could not be read. It may be damaged.'), detail: String(e.stack ?? e) }); }
};
