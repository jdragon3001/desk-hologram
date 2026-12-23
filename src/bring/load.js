// File (or files, or a found model) → a hologram type like any other. bring(ctx, input, onProgress) → def
import * as THREE from 'three';
import { addDynamic } from '../holo/registry.js';
import { modelDef } from './model.js';
import { imageDef, screenDef, splatDef } from './flat.js';
export const friendly = m => { const e = new Error(m); e.friendly = m; return e; };
const E = friendly, ext = n => (/\.([a-z0-9]+)$/i.exec(n)?.[1] ?? '').toLowerCase(), leaf = n => n.split(/[\\/]/).pop().toLowerCase();
const base = n => n.split('/').pop().replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'Your file';
const MODEL = 'glb gltf fbx obj stl ply step stp igs iges brep 3mf dae usdz usd usda usdc'.split(' '), SPLAT = 'splat spz ksplat sog'.split(' '), IMG = 'png jpg jpeg webp gif avif bmp svg'.split(' '), VID = 'mp4 mov m4v webm'.split(' ');
let n = 0; const id = () => `file-${Date.now().toString(36)}${n++}`;

const clean = (msg, onP) => new Promise((ok, no) => {
  const w = new Worker('/esm/src/bring/worker.js', { type: 'module' }), t = setTimeout(() => end(no, E('This file took too long to read.')), 120000);
  const end = (f, v) => { w.terminate(); clearTimeout(t); f(v); };
  w.onmessage = ({ data }) => { if (data.type === 'progress') onP(data); else if (data.type === 'done') end(ok, data.model); else { console.warn('bring', data.detail); end(no, E(data.message)); } };
  w.onerror = e => end(no, E('The file reader did not start: ' + e.message)); w.postMessage(msg);
});
async function unzip(buf, files) {
  const { unzipSync } = await import('three/addons/libs/fflate.module.js'); let total = 0, u;
  try { u = unzipSync(new Uint8Array(buf), { filter: f => { total += f.originalSize; if (total > 1.5e9) throw E('This zip is too big once opened.'); return !/__MACOSX|(^|\/)\./.test(f.name); } }); } catch (e) { throw e.friendly ? e : E('This zip is damaged.'); }
  for (const [k, v] of Object.entries(u)) if (v.length) files[k] = v.slice().buffer;
}
export async function bring(ctx, input, onP = () => {}) {
  const files = {};
  if (input?.url) {
    onP({ message: 'Fetching ' + input.name, progress: .1 });
    for (const f of input.files ?? [{ name: input.url.split('/').pop(), url: input.url }]) { const r = await fetch(f.url); if (!r.ok) throw E('That model could not be fetched.'); files[f.name] = await r.arrayBuffer(); }
    return open(ctx, files, input.name, onP, input);
  }
  if (input?.photo) {
    onP({ message: 'Making it 3D. About half a minute.', progress: .3 }); const f = input.photo, r = await fetch('/api/photo3d', { method: 'POST', body: f }); if (!r.ok) throw E((await r.json().catch(() => ({}))).error ?? 'This photo could not be turned into 3D.');
    const n = base(f.name ?? 'Your photo'); return open(ctx, { [n + '.glb']: await r.arrayBuffer() }, n, onP);
  }
  const list = input instanceof Blob ? [input] : [...input]; if (!list.length) throw E('No file.'); if (list.reduce((s, f) => s + f.size, 0) > 1.6e9) throw E('This is too big. Up to 1.5 GB fits.');
  onP({ message: 'Reading', progress: .08 });
  for (const f of list) { if (!f.size) throw E(`${f.name} is empty.`); if (VID.includes(ext(f.name)) || f.type?.startsWith('video/')) return finish(await screenDef(f), base(f.name), { files: { [f.name]: f } }); files[f.webkitRelativePath || f.name] = await f.arrayBuffer(); }
  return open(ctx, files, null, onP);
}
const finish = (def, name, source, meta) => { Object.assign(def, { id: id(), name, family: 'file', dynamic: true, source: meta ? { url: meta.url, files: meta.files, name, licence: meta.licence, by: meta.by } : { ...source, name } }); if (meta?.licence) def.blurb = `${meta.by ? meta.by + ', ' : ''}${meta.licence}`; return addDynamic(def); };
async function open(ctx, files, title, onP, meta) {
  for (const k of Object.keys(files)) if (ext(k) === 'zip') { const b = files[k]; delete files[k]; await unzip(b, files); }
  const ks = Object.keys(files), rank = [...MODEL, ...SPLAT, ...IMG], main = ks.filter(k => rank.includes(ext(k))).sort((a, b) => rank.indexOf(ext(a)) - rank.indexOf(ext(b)) || files[b].byteLength - files[a].byteLength)[0];
  if (!main) throw E(ks.length ? `I can't open ${ks[0].split('/').pop()}. 3D models, splats, pictures and videos work.` : 'This zip is empty.');
  const x = ext(main), buf = files[main], name = title ?? base(main); let def;
  if (SPLAT.includes(x) || (x === 'ply' && isSplat(buf))) def = await splatDef(ctx, buf, x);
  else if (IMG.includes(x)) def = await imageDef(new Blob([buf], x === 'svg' ? { type: 'image/svg+xml' } : {}));
  else {
    let m; if (/^(glb|gltf|fbx)$/.test(x)) m = await scene(main, x, files, onP);
    else { m = await clean({ name: main, ext: x, files }, onP); const maps = {}; for (const g of m.groups ?? []) { const k = g.mat.map && ks.find(k => leaf(k) === leaf(g.mat.map)); if (k) g.mat.tex = maps[k] ??= await picture(files[k]); } }
    def = modelDef(m);
  }
  return finish(def, name, { files }, meta);
}
const picture = async b => { try { const t = new THREE.Texture(await createImageBitmap(new Blob([b]), { imageOrientation: 'flipY' })); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t; } catch { return null; } };
const isSplat = b => /property\s+float\s+(f_dc_0|scale_0)/.test(new TextDecoder().decode(new Uint8Array(b, 0, Math.min(3000, b.byteLength))));

// GLB, GLTF and FBX keep their own materials and animation; their triangles still go through the cleaner for every other look
async function scene(main, x, files, onP) {
  const urls = [], mgr = new THREE.LoadingManager(), ks = Object.keys(files), NONE = 'data:application/octet-stream;base64,'; onP({ message: 'Reading', progress: .2 });
  mgr.setURLModifier(u => { if (/^(data|blob):/.test(u)) return u; const k = ks.find(q => leaf(q) === leaf(decodeURIComponent(u))); if (!k) return u.includes('/node_modules/') ? u : NONE; const s = URL.createObjectURL(new Blob([files[k]])); urls.push(s); return s; });
  let root, clips = [];
  try {
    if (x === 'fbx') { const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js'); root = new FBXLoader(mgr).parse(files[main], ''); clips = root.animations ?? []; }
    else { const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/DRACOLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')]), l = new GLTFLoader(mgr), d = new DRACOLoader(); d.setDecoderPath('/node_modules/three/examples/jsm/libs/draco/'); l.setDRACOLoader(d); l.setMeshoptDecoder(MeshoptDecoder); const g = await l.parseAsync(files[main], ''); d.dispose(); root = g.scene ?? g.scenes[0]; clips = g.animations; }
  } catch (e) { console.warn(e); throw E(/version/i.test(e.message) ? 'This file uses an old version of its format. Export it again.' : x === 'gltf' ? 'Parts of this model are missing. Drop its .bin and pictures together with it, or as a zip.' : 'This file could not be read. It may be damaged.'); }
  root.updateMatrixWorld(true); const list = [], own = [], v = new THREE.Vector3(), copy = a => { const c = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) c[i * a.itemSize + j] = a.getComponent(i, j); return c; };
  root.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position || !o.visible) return; const g = o.geometry, pa = g.attributes.position, pos = new Float32Array(pa.count * 3); for (let i = 0; i < pa.count; i++) (o.isSkinnedMesh ? o.getVertexPosition(i, v) : v.fromBufferAttribute(pa, i)).toArray(pos, i * 3);
    const uv = g.attributes.uv && copy(g.attributes.uv), col = g.attributes.color && copy(g.attributes.color), idx = g.index && Uint32Array.from(g.index.array), many = Array.isArray(o.material), ms = many ? o.material : [o.material], gs = many && g.groups.length ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    for (const q of gs) { const mt = ms[q.materialIndex] ?? ms[0], k = own.push(mt) - 1; list.push({ name: o.name, pos, uv, col, colSize: g.attributes.color?.itemSize, idx, start: q.start, count: q.count, m: o.matrixWorld.toArray(), mat: { color: mt.color?.toArray() ?? [.7, .7, .7], metal: mt.metalness ?? 0, rough: mt.roughness ?? .6, opacity: mt.opacity ?? 1, vc: !!col, map: mt.map ? 'own' : null, own: k } }); }
  });
  if (!list.length) { // only curves: give them a body, a thin rod
    const box = new THREE.Box3().setFromObject(root), th = box.getSize(new THREE.Vector3()).length() * .004;
    root.traverse(o => { const pa = o.isLine && o.geometry?.attributes?.position; if (!pa || pa.count < 2 || pa.count > 5000 || list.length > 400) return; const pts = Array.from({ length: pa.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld)), g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(2000, pa.count * 2), th, 7), k = own.push(new THREE.MeshStandardMaterial({ color: o.material?.color ?? 0xcccccc, roughness: .4 })) - 1; list.push({ name: o.name, pos: g.attributes.position.array, idx: Uint32Array.from(g.index.array), start: 0, count: Infinity, m: new THREE.Matrix4().toArray(), mat: { color: [.8, .8, .8], metal: 0, rough: .4, opacity: 1, vc: false, map: null, own: k } }); });
  }
  if (!list.length) throw E('There is no visible shape in this file.'); const m = await clean({ list }, onP); for (const g of m.groups) { g.mat.source = own[g.mat.own]; g.mat.tex = g.mat.source.map ?? null; }
  if (clips.length) { const b = new THREE.Box3().setFromObject(root), z = b.getSize(new THREE.Vector3()); m.anim = { root, clips, k: .19 / Math.max(z.x, z.y, z.z), c: b.getCenter(new THREE.Vector3()) }; }
  setTimeout(() => urls.forEach(u => URL.revokeObjectURL(u)), 20000); return m;
}
