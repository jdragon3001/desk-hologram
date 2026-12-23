// Hand landmarks and a cheap face box, off the main thread. Nothing leaves this computer: MediaPipe's usage
// reports are blocked here, before the library loads.
const here = self.location.origin, real = self.fetch.bind(self);
self.fetch = (u, o) => new URL(u?.url ?? u, here).origin === here ? real(u, o) : Promise.resolve(new Response('{}'));
if (self.XMLHttpRequest) { const open = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { if (new URL(u, here).origin !== here) throw new Error('blocked'); return open.call(this, m, u, ...r); }; }
if (navigator.sendBeacon) navigator.sendBeacon = () => true;

let wide = false, rest = 0, hands, near, nearHas = 0, outside = 0, since = 9, faces, lastTs = 0, solveHand, n = 0, opts = {}, canvas, g;
const lock = () => { let k; const p = new Promise(r => k = r); return [p, k]; };
self.onmessage = async ({ data: m }) => {
  if (m.type === 'init') {
    try {
      opts = m; const { FilesetResolver, HandLandmarker, FaceDetector } = await import('/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs');
      ({ solveHand } = await import('./solve.js'));
      const files = await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm', true);
      // The library throws its module factory away after the first model, and a second import of the same file does not bring it back: keep it for the others.
      const factory = (await import('/node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js')).default; Object.defineProperty(self, 'ModuleFactory', { configurable: true, get: () => factory, set() {} });
      const make = delegate => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/vendor/models/hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: m.det ?? .4, minHandPresenceConfidence: m.pres ?? .45, minTrackingConfidence: m.trk ?? .45 });
      let delegate = m.delegate || 'GPU'; try { hands = await make(delegate); if (m.zoom !== false) near = await make(delegate); } catch (e) { console.error('hands on the GPU failed, using the processor', e); delegate = 'CPU'; near?.close?.(); near = null; hands = await make('CPU'); }
      if (m.faces !== false) try { faces = await FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: '/vendor/models/face_detector.tflite', delegate: 'CPU' }, runningMode: 'VIDEO', minDetectionConfidence: .5 }); } catch (e) { console.error('no face detector', e); }
      // first run compiles shaders: do it now, not on the first real hand
      const c = new OffscreenCanvas(640, 400); c.getContext('2d').fillRect(0, 0, 640, 400); hands.detectForVideo(c, ++lastTs); near?.detectForVideo(c, lastTs); faces?.detectForVideo(c, lastTs);
      self.postMessage({ type: 'ready', delegate });
    } catch (e) { self.postMessage({ type: 'error', error: String(e?.stack || e) }); }
    return;
  }
  const { bmp, id, t, tx, ty, size, wantFace } = m, t0 = performance.now(), ts = Math.max(lastTs + 1, Math.round(t * 1000)); lastTs = ts;
  let out = [], face = null; const { close, box } = m;      // close: the part of the picture around the hologram, enlarged. box: where it is, 0..1
  try {
    // The palm finder sees every picture at 192 pixels, so a fist across the desk is only a few pixels wide. The enlarged part finds it.
    // The whole picture is searched too, but only as often as needed: always while it holds a hand the close view lacks.
    // lean (the processor instead of the graphics chip): one search per picture. The close view, or the whole picture for as long as only that one has a hand.
    if (opts.lean && near) {
      if (rest > 0) rest--;
      if (wide || !close) {
        add(hands.detectForVideo(bmp, ts), null, 0); const inside = close && out.some(h => h.c[0] > box[0] + .05 && h.c[0] < box[0] + box[2] - .05 && h.c[1] > box[1] + .05 && h.c[1] < box[1] + box[3] - .05);
        if (!out.length || (inside && !rest)) wide = false;
      } else { add(near.detectForVideo(close, ts), box, 1); if (!out.length) { wide = true; rest = 15; } }
    } else {
    if (close && near) { add(near.detectForVideo(close, ts), box, 1); nearHas = out.length; } else nearHas = 0;
    if (!nearHas || outside || ++since > 3 || m.raw) { since = 0; const r = hands.detectForVideo(bmp, ts), had = out.length; add(r, null, 0); outside = out.slice(had).filter(h => !out.slice(0, had).some(k => k.apparent && Math.hypot(k.c[0] - h.c[0], k.c[1] - h.c[1]) < .06)).length; }
    }
    function add(r, q, zoomed) {
      for (let i = 0; i < r.landmarks.length; i++) {
        const lm = new Float32Array(63), world = new Float32Array(63), c = r.handedness[i][0];
        for (let j = 0; j < 21; j++) { const a = r.landmarks[i][j], b = r.worldLandmarks[i][j]; lm[j * 3] = q ? q[0] + a.x * q[2] : a.x; lm[j * 3 + 1] = q ? q[1] + a.y * q[3] : a.y; lm[j * 3 + 2] = a.z; world[j * 3] = b.x; world[j * 3 + 1] = b.y; world[j * 3 + 2] = b.z; }
        const cut = q && [0, 5, 9, 17].some(j => { const a = r.landmarks[i][j]; return a.x < .02 || a.x > .98 || a.y < .02 || a.y > .98; }), s = solveHand(lm, world, tx, ty, size);
        out.push({ apparent: c.categoryName.toLowerCase(), score: cut ? c.score * .5 : zoomed ? Math.min(1, c.score * 1.02) : c.score, zoomed, c: [lm[27], lm[28]], P: s.P, quality: s.quality, rms: s.rms, size, ...(m.raw ? { lm, world } : null) });
      }
    }
    if (wantFace && faces) face = faces.detectForVideo(bmp, ts).detections.map(d => ({ box: d.boundingBox, k: d.keypoints.map(p => [p.x, p.y]), score: d.categories[0]?.score ?? 0 }));
    if (opts.slow) { const end = performance.now() + opts.slow; while (performance.now() < end); }      // tests only: a busy graphics chip
  } catch (e) { self.postMessage({ type: 'error', error: String(e?.stack || e) }); }
  bmp.close?.(); close?.close?.();
  self.postMessage({ type: 'result', id, t, out, face, ms: performance.now() - t0 });
};
