// You in the picture: an outline for every camera picture, and how far away you are. With this a hologram can pass behind your head.
import * as THREE from 'three';
const KEEP = 5;
export function createPerson(ctx) {
  const worker = new Worker(new URL('./person-worker.js', import.meta.url), { type: 'module' }), kept = [], v = new THREE.Vector3(); let ready = false, busy = 0, sent = -1, fresh = true, wake = [];
  const you = {
    state: 'loading', here: false, resultId: null, ms: 0, tex: null, z: .7, seenZ: false, head: null, w: 0, h: 0, stay: null,
    // how much of picture place (u, v), v from the bottom, is you: 0..1
    at(u, y) { const m = you.mask; if (!you.here || !m || u < 0 || u > 1 || y < 0 || y > 1) return 0; return m.a[Math.min(m.h - 1, y * m.h | 0) * m.w + Math.min(m.w - 1, u * m.w | 0)] / 255; },
    // the newest picture that has an outline, not newer than `id`
    best(id) { let b = null; for (const k of kept) if (k.id <= id && (!b || k.id > b)) b = k.id; return b; },
    show(id) {
      let m = null; for (const k of kept) if (k.id <= id && (!m || k.id > m.id)) m = k; if (!m || m === you.mask) return; you.mask = m;
      if (!you.tex || you.w !== m.w || you.h !== m.h) { you.tex?.dispose(); you.tex = new THREE.DataTexture(m.a, m.w, m.h, THREE.RedFormat, THREE.UnsignedByteType); you.tex.minFilter = you.tex.magFilter = THREE.LinearFilter; you.tex.unpackAlignment = 1; you.w = m.w; you.h = m.h; }
      you.tex.image.data = m.a; you.tex.needsUpdate = true; you.here = m.share > .015;
    },
    update() {
      const f = ctx.faces.list[0]?.pos; if (f) { v.copy(f).applyMatrix4(ctx.camera.matrixWorldInverse); const z = THREE.MathUtils.clamp(-v.z, .25, 3); you.z += (z - you.z) * (you.seenZ ? 1 - Math.exp(-5 * ctx.dt) : 1); you.seenZ = true; (you.head ??= new THREE.Vector3().copy(f)).lerp(f, 1 - Math.exp(-14 * ctx.dt)); }
      const s = ctx.source?.latest, small = ctx.frame.small; if (!ready || busy > 1 || !s || s.id === sent || !small?.width) return;
      busy++; sent = s.id; const id = s.id, again = fresh; fresh = false; createImageBitmap(small).then(bitmap => worker.postMessage({ type: 'frame', bitmap, id, fresh: again }, [bitmap]), () => { busy--; });
    },
    settle: () => busy ? new Promise(ok => wake.push(ok)) : ready || you.state === 'failed' ? undefined : started.then(() => { you.update(); return you.settle(); }),
    dispose() { worker.terminate(); you.tex?.dispose(); off?.(); },
  };
  let start; const started = new Promise(ok => { start = ok; }), done = () => { busy = Math.max(0, busy - 1); if (!busy) wake.splice(0).forEach(f => f()); };      // two on the way: the next one starts the moment the last is done
  worker.onmessage = ({ data: m }) => {
    if (m.type === 'ready') { ready = true; you.state = 'ready'; start(); return; }
    if (m.type === 'you') { kept.push(m); if (kept.length > KEEP) kept.shift(); you.resultId = m.id; you.ms = you.ms ? you.ms * .9 + m.ms * .1 : m.ms; const S = you.stay; you.stay = S && S.w === m.w && S.h === m.h ? S : { w: m.w, h: m.h, a: new Uint8Array(m.a.length) }; const q = you.stay.a; for (let i = 0; i < q.length; i++) q[i] = Math.max(q[i] * .97, m.a[i]); }
    else { console.error('outline:', m.error); ctx.errors?.push('outline: ' + m.error); if (!ready) { you.state = 'failed'; start(); } }
    done();
  };
  worker.onerror = e => { you.state = 'failed'; ctx.errors?.push('outline worker: ' + e.message); start(); done(); };
  const off = ctx.bus.on('source-size', () => { kept.length = 0; you.mask = null; you.here = false; fresh = true; you.stay = null; you.resultId = null; });
  worker.postMessage({ type: 'init' });
  return you;
}
// What is behind you, guessed from what is beside you: smooth from the nearest seen places inwards, and never in front of you.
export function behindYou(d, w, h, you, n = 1, least = 0) {
  const S = you?.stay; if (!S) return d; const hole = new Uint8Array(w * h); let any = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (const [a, b] of [[0, 0], [.02, 0], [-.02, 0], [0, .03], [0, -.03]]) { const X = Math.min(S.w - 1, Math.max(0, ((x + .5) / w + a) * S.w | 0)), Y = Math.min(S.h - 1, Math.max(0, (1 - (y + .5) / h + b) * S.h | 0)); m = Math.max(m, S.a[Y * S.w + X]); } if (m > 40) { hole[y * w + x] = 1; any++; } }
  if (!any || any > .92 * w * h) return d;
  const out = d.slice(); fill(out, hole, w, h, n); if (least) for (let i = 0; i < w * h; i++) if (hole[i]) out[i] = Math.max(out[i], least); return out;
}
// pull the known places down to ever smaller pictures, then push them back into the holes
function fill(a, hole, w, h, n) {
  if (w < 2 || h < 2 || !hole.includes(1)) return; const W = w + 1 >> 1, H = h + 1 >> 1, b = new Float32Array(W * H * n), k = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = (y >> 1) * W + (x >> 1); if (hole[i]) continue; k[j]++; for (let c = 0; c < n; c++) b[j * n + c] += a[i * n + c]; }
  const gap = new Uint8Array(W * H); for (let j = 0; j < k.length; j++) if (k[j]) for (let c = 0; c < n; c++) b[j * n + c] /= k[j]; else gap[j] = 1;
  if (W * H < w * h) fill(b, gap, W, H, n);
  const cl = (x, m) => Math.max(0, Math.min(m, x)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!hole[i]) continue; const X = x / 2 - .25, Y = y / 2 - .25, x0 = Math.floor(X), y0 = Math.floor(Y), s = X - x0, t = Y - y0; for (let c = 0; c < n; c++) { const g = (p, q) => b[(cl(q, H - 1) * W + cl(p, W - 1)) * n + c]; a[i * n + c] = (g(x0, y0) * (1 - s) + g(x0 + 1, y0) * s) * (1 - t) + (g(x0, y0 + 1) * (1 - s) + g(x0 + 1, y0 + 1) * s) * t; } }
}
