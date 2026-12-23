// Many captures of the thread creature in one browser. node tools/ref/cap.mjs jobs.json outDir [port]
// job: { name, url, pre: 'js run once after boot', frames:[..], crop:[x,y,w,h], w, h, eval }
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [jf, out, port = 5143] = process.argv.slice(2), jobs = JSON.parse(fs.readFileSync(jf)); fs.mkdirSync(out, { recursive: true });
const srv = spawn(process.execPath, ['server.mjs', String(port)], { stdio: 'ignore' }); let b, code = 0;
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); await new Promise(r => setTimeout(r, 500));
  for (const j of jobs) {
    const p = await b.newPage({ viewport: { width: j.w || 1280, height: j.h || 720 } });
    const said = new Set(); p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !said.has(m.text()) && said.add(m.text())) console.log(j.name, m.type() + ':', m.text().slice(0, 1500)); }); p.on('pageerror', e => console.log('pageerror:', e.message));
    await p.goto(`http://localhost:${port}${j.url}${j.live ? '' : '&t0=1'}&shot=1`); await p.waitForFunction('window.__app?.booted', null, { timeout: 60000 });
    if (j.pre) await p.evaluate(j.pre); let at = 0;
    for (const f of j.frames || []) { await p.evaluate(([n, dt]) => __app.step(n, dt), [f - at, j.dt || 1 / 30]); at = f; const [x, y, width, height] = j.crop || [0, 0, j.w || 1280, j.h || 720]; await p.screenshot({ path: `${out}/${j.name}-${String(f).padStart(4, '0')}.png`, clip: { x, y, width, height } }); }
    if (j.eval) console.log(j.name, JSON.stringify(await p.evaluate(j.eval)));
    const e = await p.evaluate(() => __app.errors); if (e.length) console.log(j.name, 'ERRORS', e.join('\n').slice(0, 1500)); await p.close();
  }
} catch (e) { console.log('FAILED', e.message); code = 1; } await b?.close().catch(() => {}); srv.kill(); process.exit(code);
