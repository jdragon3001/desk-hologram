// One depth model in one worker, exactly as the app runs it. Messages: load, run(bitmap|rgba), bye.
import * as ort from '/node_modules/onnxruntime-web/dist/ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '/node_modules/onnxruntime-web/dist/'; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
let s, cfg, feeds;
const half = new Float32Array(1), hi = new Uint32Array(half.buffer);
self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      cfg = m; const t = performance.now(), buf = await (await fetch(m.url)).arrayBuffer(), t1 = performance.now();
      s = await ort.InferenceSession.create(buf, { executionProviders: [{ name: 'webgpu', ...(m.ep || {}) }], graphOptimizationLevel: 'all', ...(m.opt || {}) });
      self.postMessage({ type: 'loaded', fetch: t1 - t, create: performance.now() - t1, inputs: s.inputMetadata, outputs: s.outputMetadata, limits: 0 });
    } else if (m.type === 'run') {
      const { w, h, rgba, norm } = m, f = new Float32Array(w * h * 3), M = m.half ? [.5, .5, .5] : norm ? [.485, .456, .406] : [0, 0, 0], S = m.half ? [.5, .5, .5] : norm ? [.229, .224, .225] : [1, 1, 1], k = 1 / 255;
      for (let i = 0, n = w * h; i < n; i++) for (let c = 0; c < 3; c++) f[c * n + i] = (rgba[i * 4 + c] * k - M[c]) / S[c];
      feeds = {}; const im = s.inputMetadata; feeds[im[0].name] = new ort.Tensor(m.f16 ? 'float16' : 'float32', m.f16 ? Float16Array.from(f) : f, m.rank === 5 ? [1, 1, 3, h, w] : [1, 3, h, w]);
      for (const [n, v] of Object.entries(m.extra || {})) feeds[n] = new ort.Tensor(v.type, v.type === 'int64' ? BigInt64Array.from(v.data.map(BigInt)) : Float32Array.from(v.data), v.dims);
      const times = []; let r; for (let i = 0; i < (m.n || 1); i++) { const t = performance.now(); r = await s.run(feeds); for (const o of Object.values(r)) await o.getData?.(); times.push(performance.now() - t); }
      const out = {}; for (const [n, o] of Object.entries(r)) out[n] = { dims: o.dims, data: Float32Array.from(await o.getData()) };
      self.postMessage({ type: 'done', times, out }, Object.values(out).map(o => o.data.buffer));
    }
  } catch (e) { self.postMessage({ type: 'error', error: String(e?.stack || e) }); }
};
