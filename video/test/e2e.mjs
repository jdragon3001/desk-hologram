// Upload a clip like a user, wait for the solve, look at frames, export the film.  node video/test/e2e.mjs <clip> [--job id] [--holo thread] [--port 5147] [--out dir]
// Run it as: tools/q node video/test/e2e.mjs ...
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const v = process.argv.slice(2), opt = (k, d) => { const i = v.indexOf('--' + k); return i < 0 ? d : v[i + 1]; }, port = +opt('port', 5147), out = opt('out', 'out/raw/solver/e2e'), clip = v[0]?.startsWith('--') ? null : v[0], base = `http://localhost:${port}`; fs.mkdirSync(out, { recursive: true });
const srv = spawn(process.execPath, ['server.mjs', String(port)], { stdio: 'inherit' }); let b; const done = async c => { await b?.close().catch(() => {}); srv.kill(); process.exit(c); };
try {
  await new Promise(r => setTimeout(r, 600)); let id = opt('job');
  if (!id) { const r = await fetch(`${base}/api/video/upload?name=${encodeURIComponent(path.basename(clip))}`, { method: 'POST', body: fs.readFileSync(clip) }).then(r => r.json()); if (r.error) throw new Error(r.error); id = r.id; let last = '';
    for (;;) { const j = await fetch(`${base}/api/video/job?id=${id}`).then(r => r.json()); if (j.message !== last) console.log(j.state, j.progress, last = j.message); if (j.state === 'done') { console.log('solved in', j.seconds, 's', JSON.stringify(j.quality)); break; } if (j.state === 'failed') throw new Error('verdict: ' + j.reason + ' ' + (j.detail || '')); await new Promise(r => setTimeout(r, 1000)); } }
  console.log('job', id); b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 300)); });
  await p.goto(`${base}/?job=${id}&t0=1&shot=1&ui=0&holo=${opt('holo', 'thread')}`); await p.waitForFunction('window.__app?.booted', null, { timeout: 120000 }); console.log('booted', JSON.stringify(await p.evaluate(() => ({ err: __app.errors, desk: __app.room?.desk?.center, frames: __app.videoJob?.solve.frames.length, canvas: [__app.canvas.width, __app.canvas.height] }))));
  const t = Date.now(); let said = 0; await p.exposeFunction('__p', x => { if (x - said > .24) console.log('export', Math.round((said = x) * 100) + '%'); });
  const url = await p.evaluate(async () => { const m = await import('/src/video/index.js'); return m.exportVideo(__app, { onProgress: x => window.__p(x) }); }); console.log('exported', url, (Date.now() - t) / 1000, 's'); console.log('page errors', JSON.stringify(await p.evaluate(() => __app.errors)));
  fs.copyFileSync('.' + url, path.join(out, id + '.mp4'));
} catch (e) { console.log('FAILED', e.message); await done(1); } await done(0);
