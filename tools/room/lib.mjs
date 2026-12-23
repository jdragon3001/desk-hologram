// Headless Chrome on a test page. const {page, close} = await open('room.html?...', {port, cam})
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function open(url, { port = 5141, cam, w = 1280, h = 720, quiet = false, args = [] } = {}) {
  const srv = spawn('node', [path.join(root, 'server.mjs'), String(port)], { stdio: 'ignore' }); for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${port}/test/blank.html`); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...(cam ? ['--use-file-for-fake-video-capture=' + cam] : []), ...args] });
  const page = await b.newPage({ viewport: { width: w, height: h } }); if (!quiet) { page.on('console', m => { if (!/GPU stall|GL Driver|VerifyEachNode|404/.test(m.text())) console.log('[page]', m.text()); }); page.on('pageerror', e => console.log('[error]', e.message)); }
  const close = async () => { await b.close().catch(() => {}); srv.kill(); }; process.on('exit', () => srv.kill());
  try { await page.goto(`http://localhost:${port}/${url}`); } catch (e) { await close(); throw e; } return { page, browser: b, close };
}
