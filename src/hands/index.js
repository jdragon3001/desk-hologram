// Live hands: camera frame → worker (landmarks + placement) → tracks (filter, left/right, lost frames) → ctx.hands.list
import { Vector3 } from 'three';
import { createTracks, TUNE } from './track.js';
import { createFaces } from './faces.js';
import { createSizer } from './size.js';

export async function createHands(ctx, opts = {}) {
  const tracks = createTracks({ mirrored: true }), faces = createFaces(ctx), sizer = createSizer(ctx), inbox = [], poses = new Map(); let sent = -1, wake = [], lastFace = -1, shotAt = 0, lastT = null; const gaps = [];
  const h = { list: tracks.list, latency: 0, ms: 0, resultId: null, state: 'loading', error: null, tracks, sizer, raw: null };
  // one tracker in its own thread. `asked` is the time of the question it is working on, 0 when it is free
  function start(o) {
    const k = { worker: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), asked: 0, times: [], delegate: null };
    k.end = () => { k.dead = true; k.worker.terminate(); };
    k.ready = new Promise((ok, no) => {
      k.worker.onerror = e => no(new Error('hand worker: ' + e.message));
      k.worker.onmessage = ({ data }) => {
        if (k.dead) return; if (data.type === 'ready') { k.delegate = data.delegate; ok(k); return; }
        if (data.type === 'error') { if (!k.delegate) no(new Error(data.error)); else { h.error = data.error; console.error('hands', data.error); } return; }
        if (k.asked) k.times.push(performance.now() - k.asked); k.asked = 0; if (k.times.length > 15) k.times.shift();
        if (k === main) { h.ms = h.ms ? h.ms * .9 + data.ms * .1 : data.ms; inbox.push(data); wake.splice(0).forEach(f => f()); }
        judge();
      };
    });
    k.worker.postMessage({ type: 'init', ...o }); return k;
  }
  let main = start(opts), spare = null, tried = opts.net === false; try { await main.ready; } catch (e) { h.error = e.message; throw e; }
  h.state = 'ready'; h.delegate = main.delegate;
  // Safety net. When the graphics chip is busy with other work, an answer can take a second instead of 20 ms. Then a second tracker on the processor
  // gets the same pictures, and takes over for good if it is at least 1.5 times faster. It happens at most once.
  const middle = a => [...a].sort((x, y) => x - y)[a.length >> 1], SLOW = 90;
  function judge() {
    const t = main.times;
    if (!tried && ctx.source?.exact == null && main.delegate !== 'CPU' && (t.length >= 15 || t.length >= 5 && t.reduce((x, y) => x + y, 0) > 3000) && middle(t) > SLOW) {
      tried = true; const k = start({ ...opts, slow: 0, delegate: 'CPU', lean: true, faces: false }); k.ready.then(() => { if (!k.dead) spare = k; }, e => { console.warn('no second hand tracker', e.message); k.end(); }); h.spare = k;
    }
    if (spare && spare.times.length >= 10) {
      const now = middle(main.times), other = middle(spare.times), win = other * 1.5 <= now; h.net = { from: main.delegate, ms: Math.round(now), other: Math.round(other), switched: win };
      if (win) { const old = main; main = spare; old.end(); h.delegate = main.delegate; h.ms = other; } else spare.end(); spare = h.spare = null;
    }
  }
  const lens = () => { const e = ctx.camera.projectionMatrixInverse.elements; return [Math.abs(e[0]), Math.abs(e[5])]; };
  // the square of the picture around the hologram: half its width, moved in steps so the tracker inside it is not disturbed
  const at = new Vector3(); let box = null;
  function around(small) {
    const b = ctx.host?.focus ?? ctx.host?.bodies?.[0]; if (!b?.pos || opts.zoom === false) return box = null; at.copy(b.pos).project(ctx.camera); if (!(at.z < 1)) return box = null;
    const w = .5, k = Math.min(1, w * small.width / small.height), cl = (v, m) => Math.min(1 - m, Math.max(0, v)), x = cl((at.x + 1) / 2 - w / 2, w), y = cl((1 - at.y) / 2 - k / 2, k);
    if (!box || Math.abs(x - box[0]) > .09 || Math.abs(y - box[1]) > .12) box = [x, y, w, k]; return box;
  }
  function send() {
    const s = ctx.source?.latest, small = ctx.frame.small ?? ctx.source?.small; if (!s || s.id === sent || !small?.width) return; const free = [main, spare].filter(k => k && !k.asked); if (!free.length) return;
    sent = s.id; for (const k of free) k.asked = performance.now(); const [tx, ty] = lens(), id = s.id, t = s.time, face = opts.faces !== false && free.includes(main) && t - lastFace > .2; if (face) lastFace = t;
    ctx.camera.updateMatrixWorld(); poses.set(id, { m: ctx.camera.matrixWorld.clone(), tx, ty, at: performance.now() });
    const box = around(small), pic = (...a) => createImageBitmap(small, ...a);
    for (const k of free) {
      const cut = box && pic(Math.round(box[0] * small.width), Math.round(box[1] * small.height), Math.round(box[2] * small.width), Math.round(box[3] * small.height), { resizeWidth: 384, resizeHeight: 384, resizeQuality: 'medium' });
      Promise.all([pic(), cut]).then(([bmp, close]) => k.worker.postMessage({ bmp, close, box, id, t, tx, ty, size: sizer.size, wantFace: face && k === main, raw: !!h.wantRaw }, close ? [bmp, close] : [bmp])).catch(() => { k.asked = 0; });
    }
  }
  function take() {
    while (inbox.length) {
      const r = inbox.shift(), p = poses.get(r.id); if (!p || h.resultId != null && r.id <= h.resultId) continue; for (const k of poses.keys()) if (k <= r.id) poses.delete(k);
      const lag = performance.now() - p.at; h.latency = h.latency ? h.latency * .9 + lag * .1 : lag; h.resultId = r.id; h.raw = r;
      // a slow computer gives a late hand, not none: hands are kept for as long as answers are apart
      if (ctx.source?.exact == null) { if (lastT != null && r.t > lastT) gaps.push(r.t - lastT); if (gaps.length > 9) gaps.shift(); lastT = r.t; tracks.gone = h.gap = gaps.length ? Math.min(1.2, Math.max(TUNE.gone, middle(gaps) * 2.2)) : TUNE.gone; } else tracks.gone = TUNE.gone;
      tracks.measure(r.t, p.m, r.out, r.t); shotAt = r.t; if (r.face) faces.put(r.face, p.tx, p.ty, p.m, r.t);
    }
  }
  // The app shows the camera frame this answer belongs to (settings.sync), so the hand is wanted at that frame's time; otherwise at the newest frame's.
  const showTime = () => ctx.settings?.sync !== false && h.resultId != null ? Math.max(shotAt, (ctx.source?.shown?.(h.resultId)?.time) ?? shotAt) : ctx.source?.latest?.time ?? ctx.t;
  h.update = () => { take(); send(); step(); };
  function step() { const t = showTime(); tracks.update(t, ctx.dt); sizer.update(h.list, t); faces.update(ctx.t, ctx.dt); }
  // exact stepping for tests: wait for the answer to the frame just sent
  h.settle = async () => { if (main.asked) await Promise.race([new Promise(f => wake.push(f)), new Promise(f => setTimeout(f, 3000))]); take(); step(); };
  h.dispose = () => { main.end(); h.spare?.end(); };
  return h;
}
