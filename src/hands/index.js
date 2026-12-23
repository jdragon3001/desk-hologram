// Live hands: camera frame → worker (landmarks + placement) → tracks (filter, left/right, lost frames) → ctx.hands.list
import { createTracks } from './track.js';
import { createFaces } from './faces.js';
import { createSizer } from './size.js';

export async function createHands(ctx, opts = {}) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), tracks = createTracks({ mirrored: true }), faces = createFaces(ctx), sizer = createSizer(ctx);
  const inbox = [], poses = new Map(); let busy = 0, sent = -1, wake = [], frame = 0, lastFace = -1, shotAt = 0;
  const h = { list: tracks.list, latency: 0, ms: 0, resultId: null, state: 'loading', error: null, tracks, sizer, raw: null };
  await new Promise((ok, no) => {
    worker.onerror = e => { h.error = e.message; no(new Error('hand worker: ' + e.message)); };
    worker.onmessage = ({ data }) => { if (data.type === 'ready') { h.state = 'ready'; h.delegate = data.delegate; ok(); } else if (data.type === 'error') { h.error = data.error; no(new Error(data.error)); } };
    worker.postMessage({ type: 'init', ...opts });
  });
  worker.onmessage = ({ data }) => {
    if (data.type === 'error') { h.error = data.error; console.error('hands', data.error); return; }
    busy--; h.ms = h.ms ? h.ms * .9 + data.ms * .1 : data.ms; inbox.push(data); wake.splice(0).forEach(f => f());
  };
  const lens = () => { const e = ctx.camera.projectionMatrixInverse.elements; return [Math.abs(e[0]), Math.abs(e[5])]; };
  function send() {
    const s = ctx.source?.latest, small = ctx.frame.small ?? ctx.source?.small; if (!s || s.id === sent || busy > 0 || !small?.width) return;
    sent = s.id; busy++; const [tx, ty] = lens(), id = s.id, t = s.time, face = opts.faces !== false && t - lastFace > .2; if (face) lastFace = t;
    ctx.camera.updateMatrixWorld(); poses.set(id, { m: ctx.camera.matrixWorld.clone(), tx, ty, at: performance.now() });
    createImageBitmap(small).then(bmp => worker.postMessage({ bmp, id, t, tx, ty, size: sizer.size, wantFace: face, raw: !!h.wantRaw }, [bmp])).catch(() => { busy--; poses.delete(id); });
  }
  function take() {
    while (inbox.length) {
      const r = inbox.shift(), p = poses.get(r.id); if (!p) continue; for (const k of poses.keys()) if (k <= r.id) poses.delete(k);
      const lag = performance.now() - p.at; h.latency = h.latency ? h.latency * .9 + lag * .1 : lag; h.resultId = r.id; h.raw = r;
      tracks.measure(r.t, p.m, r.out, r.t); shotAt = r.t; if (r.face) faces.put(r.face, p.tx, p.ty, p.m, r.t);
    }
  }
  // The app shows the camera frame this answer belongs to (settings.sync), so the hand is wanted at that frame's time; otherwise at the newest frame's.
  const showTime = () => ctx.settings?.sync !== false && h.resultId != null ? Math.max(shotAt, (ctx.source?.shown?.(h.resultId)?.time) ?? shotAt) : ctx.source?.latest?.time ?? ctx.t;
  h.update = () => { take(); send(); step(); };
  function step() { const t = showTime(); tracks.update(t, ctx.dt); sizer.update(h.list, t); faces.update(ctx.t, ctx.dt); }
  // exact stepping for tests: wait for the answer to the frame just sent
  h.settle = async () => { if (busy > 0) await Promise.race([new Promise(f => wake.push(f)), new Promise(f => setTimeout(f, 3000))]); take(); step(); };
  h.dispose = () => worker.terminate();
  return h;
}
