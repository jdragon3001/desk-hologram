// Many captures of the thread creature in one browser. node tools/ref/cap.mjs jobs.json outDir [port]
// job: { name, url, pre: 'js run once after boot', frames:[..], crop:[x,y,w,h], w, h, eval }
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [jf, out, port = 5143] = process.argv.slice(2), jobs = JSON.parse(fs.readFileSync(jf)); fs.mkdirSync(out, { recursive: true });
const srv = spawn(process.execPath, ['server.mjs', String(port)], { stdio: 'ignore' }); let b, code = 0;
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); await new Promise(r => setTimeout(r, 500));
  for (const j of jobs) {
    const p = await b.newPage({ viewport: { width: j.w || 1280, height: j.h || 720 }, deviceScaleFactor: j.scale || 1 });
    const said = new Set(); p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !said.has(m.text()) && said.add(m.text())) console.log(j.name, m.type() + ':', m.text().slice(0, 1500)); }); p.on('pageerror', e => console.log('pageerror:', e.message));
    await (await import('../port.mjs')).serverUp(port, p); await p.goto(`http://localhost:${port}${j.url}${j.live ? '' : '&t0=1'}&shot=1`); await p.waitForFunction('window.__app?.booted', null, { timeout: 60000 });
    if (j.pre) await p.evaluate(j.pre); let at = 0;
    if (j.hand) await p.evaluate(() => { const c = document.createElement('canvas'), a = __app; c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99;pointer-events:none'; c.width = innerWidth; c.height = innerHeight; document.body.append(c); const g = c.getContext('2d'); // the made-up hand has no picture of its own: draw its bones
      const v = a.camera.position.clone(); window.__hand = () => { g.clearRect(0, 0, c.width, c.height); g.lineCap = 'round'; g.strokeStyle = 'rgba(120,200,255,.55)'; for (const h of a.hands.list) for (let f = 0; f < 5; f++) { g.beginPath(); for (const i of [0, 1, 2, 3, 4].map(k => k && f * 4 + k)) { v.copy(h.joints[i]).project(a.camera); g.lineTo((v.x + 1) / 2 * c.width, (1 - v.y) / 2 * c.height); } g.lineWidth = f === 1 ? 5 : 3; g.stroke(); } }; });
    for (const f of j.frames || []) { await p.evaluate(([n, dt]) => __app.step(n, dt), [f - at, j.dt || 1 / 30]); at = f; if (j.hand) await p.evaluate(() => __hand()); const [x, y, width, height] = j.crop || [0, 0, j.w || 1280, j.h || 720]; await p.screenshot({ path: `${out}/${j.name}-${String(f).padStart(4, '0')}.png`, clip: { x, y, width, height } }); }
    if (j.eval) console.log(j.name, JSON.stringify(await p.evaluate(j.eval)));
    const e = await p.evaluate(() => __app.errors); if (e.length) console.log(j.name, 'ERRORS', e.join('\n').slice(0, 1500)); await p.close();
  }
} catch (e) { console.log('FAILED', e.message); code = 1; } await b?.close().catch(() => {}); srv.kill(); process.exit(code);
