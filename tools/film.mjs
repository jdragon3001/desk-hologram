// The film, shot by shot, from tools/film.json: [{name, url, from, sec, warm, text, at: {"1.5": "js to run"}}].  node tools/film.mjs [name ...] [--w 1920]
// Every frame is stepped exactly (tracker and depth are waited for), so a busy computer changes nothing in the picture. Joins with tools/film-join.py.
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import { freePort, serverUp } from './port.mjs';
const only = process.argv.slice(2).filter(x => !x.startsWith('--')), shots = JSON.parse(fs.readFileSync('tools/film.json')).filter(s => !only.length || only.includes(s.name)), port = await freePort(5144), srv = spawn(process.execPath, ['server.mjs', String(port)], { stdio: 'ignore' }), W = 1920, H = 1080; let bad = 0;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } }); await serverUp(port, p); fs.mkdirSync('out/film', { recursive: true });
  for (const s of shots) {
    const t0 = Date.now(); await p.goto(`http://localhost:${port}/?t0=1&shot=1&${s.url}`); try { await p.waitForFunction('window.__app?.booted', null, { timeout: 120000 }); } catch { console.log(s.name, 'no start'); bad++; continue; }
    const n = Math.round(s.sec * 30), warm = s.warm ?? 45, from = s.from ?? 0; await p.evaluate(async ([from, warm]) => { for (let i = warm; i > 0; i--) await __app.stepAt(Math.max(0, from - i / 30), 1 / 30); }, [from, warm]);
    await p.evaluate(t => { const d = document.createElement('div'); d.id = 'cap'; d.textContent = t ?? ''; d.style.cssText = 'position:fixed;left:72px;bottom:64px;font:500 40px/1.2 -apple-system,sans-serif;color:#fff;text-shadow:0 1px 14px #000a,0 0 2px #0008;opacity:0;z-index:99'; document.body.append(d); }, s.text);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-threads', '4', '-crf', '16', '-pix_fmt', 'yuv420p', `out/film/${s.name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }), at = Object.entries(s.at ?? {}).map(([k, v]) => [Math.round(k * 30), v]);
    for (let i = 0; i < n; i++) { for (const [k, js] of at) if (k === i) await p.evaluate(js); const T = i / 30, o = Math.max(0, Math.min(1, (T - .3) / .4, (s.sec - .25 - T) / .4)); await p.evaluate(async ([t, o]) => { document.getElementById('cap').style.opacity = o; await __app.stepAt(t, 1 / 30); }, [from + T, o]); if (!ff.stdin.write(await p.screenshot({ type: 'jpeg', quality: 96 }))) await new Promise(r => ff.stdin.once('drain', r)); }
    ff.stdin.end(); await new Promise(r => ff.on('close', r)); const e = await p.evaluate(() => __app.errors); if (e.length) { bad++; console.log(s.name, 'ERRORS', e.join('\n').slice(0, 500)); } console.log(s.name, 'done in', Math.round((Date.now() - t0) / 1000), 's');
  }
} catch (e) { bad++; console.log('FAILED', e.message); } await b.close(); srv.kill(); process.exit(bad ? 1 : 0);
