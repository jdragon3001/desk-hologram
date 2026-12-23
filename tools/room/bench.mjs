// Bake-off: speed (ms per run in Chrome, WebGPU worker) and error against true depth. node tools/room/bench.mjs [model,model] [set]
// Set: media/truth/room/<name>.{png,json,f16}; the stage plate is always in. Raw depth maps go to out/raw/room/bench/.
import { open, root } from './lib.mjs'; import fs from 'node:fs'; import path from 'node:path';
const M = {
  dav2s_322: { f: 'dav2s_fp16', w: 574, h: 322, norm: 1, kind: 'disp' }, dav2s_252: { f: 'dav2s_fp16', w: 448, h: 252, norm: 1, kind: 'disp' }, dav2s_392: { f: 'dav2s_fp16', w: 700, h: 392, norm: 1, kind: 'disp' },
  da3s_322: { f: 'da3s_fp16', w: 574, h: 322, norm: 1, rank: 5, ep: { forceCpuNodeNames: ['/backbone/Resize'] }, kind: 'depth' }, da3s_252: { f: 'da3s_fp16', w: 448, h: 252, norm: 1, rank: 5, ep: { forceCpuNodeNames: ['/backbone/Resize'] }, kind: 'depth' },
  dav2in_322: { f: 'dav2s_indoor_fp16', w: 574, h: 322, norm: 1, kind: 'depth' }, moge2s: { f: 'moge2s_fp16', w: 560, h: 420, kind: 'points' },
  dp2s: { f: 'dp2s_fp16', w: 672, h: 384, half: 1, kind: 'depth', focal: 1 }, dp2focal: { f: 'dp2focal_fp16', w: 672, h: 384, half: 1, kind: 'fov' }, metric3d: { f: 'metric3d_s_fp16', w: 616, h: 336, mul: 1, norm: 255, f16: 1, kind: 'depth' },
};
const want = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : Object.keys(M), out = path.join(root, 'out/raw/room/bench'); fs.mkdirSync(out, { recursive: true });
const set = [{ name: 'stage', img: '/assets/stage/stage.png', dep: 'assets/stage/depth.bin', w: 640, h: 360, fov: 45 }];
const T = path.join(root, 'media/truth/room'); if (fs.existsSync(T)) for (const f of fs.readdirSync(T).filter(f => f.endsWith('.json'))) set.push({ name: f.slice(0, -5), ...JSON.parse(fs.readFileSync(path.join(T, f))) });
const f16 = b => { const u = new Uint16Array(b.buffer, b.byteOffset, b.length / 2), r = new Float32Array(u.length); for (let i = 0; i < u.length; i++) { const x = u[i], e = x >> 10 & 31, m = x & 1023; r[i] = (x >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024); } return r; };
const med = a => { a = Float64Array.from(a).sort(); return a[a.length >> 1]; };
const o = await open('test/blank.html', { port: 5141, quiet: true }), rows = [];
for (const id of want) { const c = M[id];
  for (const s of set) {
    const r = await o.page.evaluate(async ({ c, s }) => {
      const im = await createImageBitmap(await (await fetch(s.img)).blob()), cv = new OffscreenCanvas(c.w, c.h), g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.w, c.h); const rgba = g.getImageData(0, 0, c.w, c.h).data;
      const k = c.f + c.w; if (self.K !== k) { self.W?.terminate(); self.K = k; self.W = new Worker('/tools/room/bench-worker.js', { type: 'module' }); }
      const ask = m => new Promise((ok, no) => { W.onmessage = e => e.data.type === 'error' ? no(new Error(e.data.error)) : ok(e.data); W.onerror = e => no(new Error(e.message)); W.postMessage(m); });
      let load; if (self.L !== k) { load = await ask({ type: 'load', url: '/vendor/models/' + c.f + '.onnx', ep: c.ep }); self.L = k; }
      const extra = c.focal ? { f_px: { type: 'float32', data: [c.h / 2 / Math.tan(s.fov * Math.PI / 360)], dims: [1] } } : {}; if (load) await ask({ type: 'run', ...c, rgba, extra }); const r = await ask({ type: 'run', ...c, rgba, n: 12, extra });
      const b64 = a => { const u = new Uint8Array(a.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
      return { create: load?.create, times: r.times, out: Object.fromEntries(Object.entries(r.out).map(([n, v]) => [n, { dims: v.dims, data: b64(v.data) }])) };
    }, { c, s }).catch(e => ({ err: e.message.slice(0, 900) }));
    if (r.err) { console.log(id, s.name, 'ERR', r.err); continue; }
    const O = Object.fromEntries(Object.entries(r.out).map(([n, v]) => { const b = Buffer.from(v.data, 'base64'); return [n, { dims: v.dims, d: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }]; }));
    const row = { id, img: s.name, ms: +med(r.times).toFixed(1), max: +Math.max(...r.times).toFixed(1) }; rows.push(row);
    for (const [n, v] of Object.entries(O)) if (v.d.length > 9) { fs.writeFileSync(`${out}/${s.name}.${id}.${n}.f32`, Buffer.from(v.d.buffer)); fs.writeFileSync(`${out}/${s.name}.${id}.${n}.json`, JSON.stringify(v.dims)); }
    if (c.kind === 'fov') { row.fov = [...O.fov_deg.d].map(x => +x.toFixed(1)); console.log(JSON.stringify(row)); continue; }
    if (O.intrinsics) row.fov = +(2 * Math.atan(c.h / 2 / O.intrinsics.d[4]) * 180 / Math.PI).toFixed(1);
    if (O.metric_scale) row.scale = +O.metric_scale.d[0].toFixed(3);
    const main = O.predicted_depth ?? O.depth_meters ?? O.points, H = main.dims.at(c.kind === 'points' ? -3 : -2), Wd = main.dims.at(c.kind === 'points' ? -2 : -1), st = c.kind === 'points' ? 3 : 1, off = st - 1;
    const t = f16(fs.readFileSync(path.join(root, s.dep))), P = [], G = [];
    for (let y = 0; y < s.h; y += 2) for (let x = 0; x < s.w; x += 2) { const g = t[y * s.w + x]; if (!(g > .15 && g < 5.9)) continue; const i = (Math.min(H - 1, Math.floor((y + .5) / s.h * H)) * Wd + Math.min(Wd - 1, Math.floor((x + .5) / s.w * Wd))) * st + off, p = main.d[i]; if (Number.isFinite(p)) { P.push(p); G.push(g); } }
    const rel = q => +(100 * med(q.map((p, i) => Math.abs(p - G[i]) / G[i]))).toFixed(1), p90 = q => +(100 * q.map((p, i) => Math.abs(p - G[i]) / G[i]).sort((a, b) => a - b)[q.length * .9 | 0]).toFixed(1);
    if (c.kind === 'depth') row.metricErr = rel(P); if (c.kind === 'points') row.metricErr = O.metric_scale ? rel(P.map(p => p * O.metric_scale.d[0])) : null;
    // robust line fit: 1/true = a*x + b (x = model disparity or 1/depth); for points, true = a*z + b
    const X = P.map(p => c.kind === 'disp' ? p : c.kind === 'points' ? p : 1 / Math.max(p, 1e-3)), Y = c.kind === 'points' ? G : G.map(g => 1 / g); let w = X.map(() => 1), a, b;
    for (let it = 0; it < 12; it++) { let S = 0, sx = 0, sy = 0, xx = 0, xy = 0; for (let i = 0; i < X.length; i++) { const v = w[i]; S += v; sx += v * X[i]; sy += v * Y[i]; xx += v * X[i] * X[i]; xy += v * X[i] * Y[i]; } a = (S * xy - sx * sy) / (S * xx - sx * sx); b = (sy - a * sx) / S; const e = X.map((x, i) => Math.abs(a * x + b - Y[i])), m = med(e) * 2.5 + 1e-6; w = e.map(v => v < m ? 1 : m / v); }
    const F = X.map(x => c.kind === 'points' ? a * x + b : 1 / Math.max(.05, a * x + b)); row.fitErr = rel(F); row.fit90 = p90(F); row.a = +a.toFixed(3); row.b = +b.toFixed(3); if (r.create) row.create = Math.round(r.create);
    console.log(JSON.stringify(row));
  } }
fs.writeFileSync(out + '/table.json', JSON.stringify(rows)); await o.close(); process.exit(0);
