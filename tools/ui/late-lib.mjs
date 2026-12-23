import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import { freePort, serverUp } from '../port.mjs';
export async function start(want, { strict = false, w = 1280, h = 720 } = {}) {
  const T0 = Date.now(), left = () => 150000 - (Date.now() - T0), port = await freePort(want), srv = spawn(process.execPath, ['server.mjs', String(port)], { stdio: 'ignore' }); process.on('exit', () => srv.kill());
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(strict ? [] : ['--autoplay-policy=no-user-gesture-required'])] });
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 200))); await serverUp(port, p);
  const kill = setTimeout(async () => { console.log('OUT OF TIME'); b.close().catch(() => {}); srv.kill(); setTimeout(() => process.exit(3), 1500); }, 155000);
  const go = async u => { await p.goto(`http://localhost:${port}/${u}`, { waitUntil: 'commit' }); await p.waitForFunction('window.__app?.booted && __app.host.focus && __app.ready', null, { timeout: Math.max(1000, left()) }); console.log('opened', u, ((Date.now() - T0) / 1000).toFixed(0) + 's'); };
  const t = async (n, f, ms = 25000) => { if (left() < 4000) return console.log('SKIP', n); const s = Date.now(); let r; try { r = await Promise.race([f(), new Promise((_, no) => setTimeout(() => no(new Error('no answer in ' + ms)), Math.min(ms, left())))]); } catch (e) { r = 'ERR ' + e.message.slice(0, 300); } console.log(`# ${n} [${((Date.now() - s) / 1000).toFixed(1)}s] ${typeof r === 'string' ? r : JSON.stringify(r)}`); };
  const end = async (code = 0) => { console.log('errors', JSON.stringify(await p.evaluate(() => __app.errors.map(e => e.slice(0, 250))).catch(() => 'page gone'))); clearTimeout(kill); await b.close().catch(() => {}); srv.kill(); process.exit(code); };
  return { p, t, go, end, port, E: (f, a) => p.evaluate(f, a) };
}
