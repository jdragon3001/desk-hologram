// node tools/matter/shot.mjs --holo city --hands poke --bg dark --frames 60,90 --port 5148 [--zoom 2] [--q 'music=1'] [--pre 'js'] [--eval 'js'] [--gpu 1] [--crop 1] → out/raw/matter/<holo>-<tag>/NNN.png (60 steps a second)
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), a = {}; process.argv.slice(2).forEach((s, i, v) => { if (s.startsWith('--')) a[s.slice(2)] = v[i + 1]?.startsWith('--') || v[i + 1] == null ? '1' : v[i + 1]; });
const port = +(a.port || 5148), out = path.join(root, 'out/raw/matter', `${a.holo}-${a.tag || a.hands || 'idle'}-${a.bg || 'dusk'}`); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const srv = spawn(process.execPath, ['server.mjs', String(port)], { cwd: root, stdio: 'ignore' }); let b; const end = async c => { await b?.close().catch(() => {}); srv.kill(); process.exit(c); };
setTimeout(() => { console.log('TIMEOUT'); end(1); }, +(a.max || 150) * 1000);
try { b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] }); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.type() + ':', m.text().slice(0, 900)); }); p.on('pageerror', e => console.log('pageerror:', e.message));
  await new Promise(r => setTimeout(r, 400)); await (await import('../port.mjs')).serverUp(port, p); await p.goto(`http://localhost:${port}/tools/matter/bench.html?t0=1&holo=${a.holo}&hands=${a.hands || 'none'}&bg=${a.bg || 'dusk'}&zoom=${a.zoom || 1}&render=${a.render || 'own'}&touch=${a.touch || 'own'}&${a.q || ''}`);
  await p.waitForFunction('window.__app?.booted || window.__app?.errors?.length', null, { timeout: 60000 }); if (a.pre) await p.evaluate(a.pre); let at = 0;
  for (const f of (a.frames || '60').split(',').map(Number)) { await p.evaluate(n => __app.step(n), f - at); at = f; fs.writeFileSync(`${out}/${String(f).padStart(5, '0')}.png`, await p.screenshot(a.crop ? { clip: { x: 560, y: 140, width: 800, height: 800 } } : {})); }
  if (a.eval) console.log(JSON.stringify(await p.evaluate(a.eval))); if (a.gpu) console.log('gpu', JSON.stringify(await p.evaluate(() => __app.gpu()))); console.log('perf', JSON.stringify(await p.evaluate(() => __app.perf)));
  const e = await p.evaluate(() => __app.errors); if (e.length) console.log('ERRORS', e.join('\n')); console.log(out);
} catch (e) { console.log('FAILED', e.message); await end(1); } await end(0);
