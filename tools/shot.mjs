// Drive the app headless. node tools/shot.mjs --url '/?clip=/media/x.mp4&t0=1&hands=poke' --frames 30,60,90 --out out/raw/name [--port 5145] [--w 1280 --h 720] [--every 1 --to 120] [--eval 'js']
// --holos fire,koi shoots several holograms in one browser. Fixed-step mode only (t0=1). Writes PNGs and prints page errors. For live fps use --live 10 (seconds) and [--cam file.mjpeg].
// It queues itself: one browser of this project at a time, and only when the shared Mac has GPU room (plans/tools/heavy).
import { chromium } from 'playwright-core'; import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const underHeavy = () => { for (let pid = process.ppid, i = 0; pid > 1 && i < 12; i++) { const r = spawnSync('ps', ['-o', 'ppid=,command=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim(), m = r.match(/^(\d+)\s+(.*)$/s); if (!m) return false; if (/tools\/heavy\b/.test(m[2]) && !/zsh -c|bash -c/.test(m[2])) return true; pid = +m[1]; } return false; };
if (!process.env.SHOT_QUEUED && !underHeavy()) { const heavy = fileURLToPath(new URL('../../../plans/tools/heavy', import.meta.url)); const r = spawnSync('lockf', ['-k', '/tmp/desk-hologram-browser.lock', heavy, '--kind', 'gpu', '--mem', '2', '--max-min', '10', '--project', 'desk-hologram', '--', process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, SHOT_QUEUED: '1' } }); process.exit(r.status ?? 1); }
const a = {}; process.argv.slice(2).forEach((s, i, v) => { if (s.startsWith('--')) a[s.slice(2)] = v[i + 1]?.startsWith('--') || v[i + 1] == null ? true : v[i + 1]; });
const port = +(a.port || 5145 + Math.floor(Math.random() * 5)), out = a.out || 'out/raw/shot'; fs.mkdirSync(out, { recursive: true });
const srv = spawn(process.execPath, ['server.mjs', String(port)], { stdio: 'ignore' });
const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required']; if (a.cam) args.push('--use-file-for-fake-video-capture=' + fs.realpathSync(a.cam));
let b; const done = async c => { await b?.close().catch(() => {}); srv.kill(); process.exit(c); };
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args }); const p = await b.newPage({ viewport: { width: +(a.w || 1280), height: +(a.h || 720) } });
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.type() + ':', m.text().slice(0, 400)); }); p.on('pageerror', e => console.log('pageerror:', e.message));
  await new Promise(r => setTimeout(r, 400)); const u = new URL(a.url || '/', `http://localhost:${port}`); u.searchParams.set('shot', '1'); await p.goto(u.href);
  const ready = () => p.waitForFunction('window.__app?.booted', null, { timeout: 120000 });
  if (a.holos) { for (const h of a.holos.split(',')) { u.searchParams.set('holo', h); await p.goto(u.href); try { await ready(); } catch (e) { console.log(h, 'NO BOOT', e.message.slice(0, 200)); continue; } let at = 0; for (const f of (a.frames || '60').split(',').map(Number)) { await p.evaluate(n => __app.step(n), f - at); at = f; fs.writeFileSync(`${out}/${h}-${String(f).padStart(5, '0')}.png`, await p.screenshot()); } const e = await p.evaluate(() => __app.errors); if (e.length) console.log(h, 'ERRORS', e.join('\n')); } console.log('saved', out); await done(0); }
  await ready();
  if (a.live) { await p.waitForTimeout(a.live * 1000); console.log(JSON.stringify(await p.evaluate(() => ({ fps: __app.perf.fps, ms: __app.perf.ms, room: __app.room?.state, hands: __app.hands?.list?.length })))); await p.screenshot({ path: `${out}/live.png` }); }
  else { const fr = a.frames ? a.frames.split(',').map(Number) : Array.from({ length: +(a.to || 60) / +(a.every || 1) }, (_, i) => (i + 1) * +(a.every || 1)); let at = 0;
    for (const f of fr) { await p.evaluate(n => __app.step(n), f - at); at = f; fs.writeFileSync(`${out}/${String(f).padStart(5, '0')}.png`, await p.screenshot()); } }
  if (a.eval) console.log(JSON.stringify(await p.evaluate(a.eval)));
  const errs = await p.evaluate(() => __app.errors); if (errs.length) console.log('ERRORS', errs.join('\n')); console.log('saved', out);
} catch (e) { console.log('FAILED', e.message); await done(1); } await done(0);
