// C4: everything live for 15 minutes (fake webcam in, real depth, real hand tracker, a new hologram every 75 s).  node tools/c4.mjs [minutes]
// Passes when every half minute finishes at least 30 frames a second (counted when the GPU is done, not when the page asks), and memory stops growing.
import { open } from './room/lib.mjs'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const min = +(process.argv[2] || 15), clip = process.env.CLIP || 'media/clips/webcam/laptop-view-open-palms-pinches.mp4', cam = process.cwd() + '/out/raw/c4.mjpeg'; fs.mkdirSync('out/raw', { recursive: true });
if (!fs.existsSync(cam)) execFileSync('sh', ['tools/media/to-mjpeg.sh', clip, cam]);
const o = await open('?holo=thread', { port: 5143, cam, w: 1920, h: 1080, quiet: true }), p = o.page; let bad = 0; const rows = [];
try {
  await p.waitForFunction("window.__app?.booted && __app.room?.state==='ready'", null, { timeout: 120000 }); await p.waitForTimeout(2500);
  const ids = await p.evaluate(() => __app.host.ids ?? fetch('/api/holograms').then(r => r.json())), N = Math.max(1, Math.round(min * 2)), long = min >= 5 ? 30 : 15;
  for (let i = 0; i < N; i++) {
    if (i % 2.5 < 1 && i) await p.evaluate(id => __app.host.swap(id), ids[(i * 7) % ids.length]);
    const r = await p.evaluate(async sec => { const a = __app, gl = a.renderer.getContext(), q = [], t = []; let hands = 0, n = 0; const t0 = performance.now(); while (performance.now() - t0 < sec * 1000) { await new Promise(requestAnimationFrame); q.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)); gl.flush(); while (q.length && gl.clientWaitSync(q[0], 0, 0) !== gl.TIMEOUT_EXPIRED) { gl.deleteSync(q.shift()); t.push(performance.now()); } n++; hands += a.hands?.list?.length ? 1 : 0; }
      const g = t.slice(1).map((x, i) => x - t[i]).sort((x, y) => x - y); return { fps: +(t.length / sec).toFixed(1), p99: +(g[g.length * .99 | 0] ?? 0).toFixed(1), worst: +(g.at(-1) ?? 0).toFixed(0), hands: +(hands / n).toFixed(2), holo: a.host.focus?.id ?? a.host.focus?.def?.id, mb: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), tex: a.renderer.info.memory.textures, geo: a.renderer.info.memory.geometries, err: a.errors.length }; }, long);
    if (r.fps < 30 || r.err) bad++; rows.push(r); console.log(JSON.stringify(r));
  }
  const m = rows.map(r => r.mb), a = m.slice(2, 8), b = m.slice(-6), avg = v => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length); if (min >= 10 && avg(b) > avg(a) * 1.5 + 60) { bad++; console.log('memory keeps growing', avg(a) | 0, avg(b) | 0); }
  console.log(`C4 ${bad ? 'FAIL' : 'pass'}: ${rows.length} windows, slowest ${Math.min(...rows.map(r => r.fps))} fps${process.env.HEAVY_NOISY ? ' (other jobs were running)' : ''}`);
} catch (e) { bad++; console.log('C4 FAIL', e.message.slice(0, 300), await p.evaluate(() => JSON.stringify([window.__app?.room?.state, window.__app?.errors])).catch(() => '')); }
await o.close(); process.exit(bad ? 1 : 0);
