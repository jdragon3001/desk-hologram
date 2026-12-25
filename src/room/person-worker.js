// The outline of you, hair and fingers included, in every camera picture (Robust Video Matting: it remembers the pictures before).
import * as ort from '/node_modules/onnxruntime-web/dist/ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '/node_modules/onnxruntime-web/dist/'; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
let net, g, pic, W, H, memory; const none = () => new ort.Tensor('float32', new Float32Array(1), [1, 1, 1, 1]);
const forget = () => { memory = [none(), none(), none(), none()]; };
let line = Promise.resolve(); self.onmessage = e => { line = line.then(() => work(e)); };      // one after the other: each outline builds on the one before
const work = async ({ data: m }) => {
  try {
    if (m.type === 'init') {
      // 'NCHW' and 'basic' are needed: with onnxruntime-web 1.31 the default layout and the full optimizer give a wrong outline on the graphics chip
      net = await ort.InferenceSession.create('/vendor/models/rvm_fp32.onnx', { executionProviders: [{ name: 'webgpu', preferredLayout: 'NCHW' }], graphOptimizationLevel: 'basic', preferredOutputLocation: { fgr: 'gpu-buffer', pha: 'cpu', r1o: 'gpu-buffer', r2o: 'gpu-buffer', r3o: 'gpu-buffer', r4o: 'gpu-buffer' } });
      return self.postMessage({ type: 'ready' });
    }
    const w = 384, h = Math.round(w * m.bitmap.height / m.bitmap.width / 16) * 16, n = w * h, t = performance.now();
    if (W !== w || H !== h || m.fresh) { W = w; H = h; g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); pic = new Float32Array(n * 3); forget(); }
    g.drawImage(m.bitmap, 0, 0, w, h); m.bitmap.close(); const px = g.getImageData(0, 0, w, h).data;
    for (let i = 0, j = 0; i < n; i++, j += 4) { pic[i] = px[j] / 255; pic[n + i] = px[j + 1] / 255; pic[2 * n + i] = px[j + 2] / 255; }
    const old = memory, r = await net.run({ src: new ort.Tensor('float32', pic, [1, 3, h, w]), r1i: old[0], r2i: old[1], r3i: old[2], r4i: old[3], downsample_ratio: new ort.Tensor('float32', Float32Array.of(1), [1]) });
    memory = [r.r1o, r.r2o, r.r3o, r.r4o]; const a = r.pha.data, out = new Uint8Array(n); r.fgr.dispose(); for (const o of old) o.dispose();
    let sum = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = a[y * w + x]; sum += v; out[(h - 1 - y) * w + x] = v * 255; }      // bottom row first, like every texture here
    self.postMessage({ type: 'you', id: m.id, a: out, w, h, share: sum / n, ms: performance.now() - t }, [out.buffer]);
  } catch (e) { self.postMessage({ type: 'error', id: m.id, error: String(e?.stack || e) }); }
};
