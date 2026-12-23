// Hand landmarks and a cheap face box, off the main thread. Nothing leaves this computer: MediaPipe's usage
// reports are blocked here, before the library loads.
const here = self.location.origin, real = self.fetch.bind(self);
self.fetch = (u, o) => new URL(u?.url ?? u, here).origin === here ? real(u, o) : Promise.resolve(new Response('{}'));
if (self.XMLHttpRequest) { const open = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { if (new URL(u, here).origin !== here) throw new Error('blocked'); return open.call(this, m, u, ...r); }; }
if (navigator.sendBeacon) navigator.sendBeacon = () => true;

let hands, faces, lastTs = 0, solveHand, n = 0, opts = {}, canvas, g;
const lock = () => { let k; const p = new Promise(r => k = r); return [p, k]; };
self.onmessage = async ({ data: m }) => {
  if (m.type === 'init') {
    try {
      opts = m; const { FilesetResolver, HandLandmarker, FaceDetector } = await import('/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs');
      ({ solveHand } = await import('./solve.js'));
      const files = await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm', true);
      const make = delegate => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/vendor/models/hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: m.det ?? .4, minHandPresenceConfidence: m.pres ?? .45, minTrackingConfidence: m.trk ?? .45 });
      let delegate = m.delegate || 'GPU'; try { hands = await make(delegate); } catch (e) { delegate = 'CPU'; hands = await make('CPU'); }
      if (m.faces !== false) try { faces = await FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: '/vendor/models/face_detector.tflite', delegate: 'CPU' }, runningMode: 'VIDEO', minDetectionConfidence: .5 }); } catch (e) { console.warn('no face detector', e); }
      // first run compiles shaders: do it now, not on the first real hand
      const c = new OffscreenCanvas(640, 400); c.getContext('2d').fillRect(0, 0, 640, 400); hands.detectForVideo(c, ++lastTs); faces?.detectForVideo(c, lastTs);
      self.postMessage({ type: 'ready', delegate });
    } catch (e) { self.postMessage({ type: 'error', error: String(e?.stack || e) }); }
    return;
  }
  const { bmp, id, t, tx, ty, size, wantFace } = m, t0 = performance.now(), ts = Math.max(lastTs + 1, Math.round(t * 1000)); lastTs = ts;
  let out = [], face = null;
  try {
    const r = hands.detectForVideo(bmp, ts);
    for (let i = 0; i < r.landmarks.length; i++) {
      const lm = new Float32Array(63), world = new Float32Array(63), c = r.handedness[i][0];
      for (let j = 0; j < 21; j++) { const a = r.landmarks[i][j], b = r.worldLandmarks[i][j]; lm[j * 3] = a.x; lm[j * 3 + 1] = a.y; lm[j * 3 + 2] = a.z; world[j * 3] = b.x; world[j * 3 + 1] = b.y; world[j * 3 + 2] = b.z; }
      const s = solveHand(lm, world, tx, ty, size); out.push({ apparent: c.categoryName.toLowerCase(), score: c.score, P: s.P, quality: s.quality, rms: s.rms, size, ...(m.raw ? { lm, world } : null) });
    }
    if (wantFace && faces) face = faces.detectForVideo(bmp, ts).detections.map(d => ({ box: d.boundingBox, k: d.keypoints.map(p => [p.x, p.y]), score: d.categories[0]?.score ?? 0 }));
  } catch (e) { self.postMessage({ type: 'error', error: String(e?.stack || e) }); }
  bmp.close?.();
  self.postMessage({ type: 'result', id, t, out, face, ms: performance.now() - t0 });
};
