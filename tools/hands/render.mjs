// Renders the made-up motions with a real hand mesh and runs the app's own tracker on them.
// node tools/hands/render.mjs <out.json> [--scripts poke,pass] [--n 6] [--seed 1] [--keep 20 (save every 20th picture)] ; queues itself
import { chromium } from 'playwright-core'; import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { freePort, serverUp } from '../port.mjs';
const root = path.resolve(import.meta.dirname, '../..');
if (!process.env.HEAVY_TICKET) process.exit(spawnSync(path.join(root, 'tools/q'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, Q_SEC: process.env.Q_SEC ?? '900' }, cwd: root }).status ?? 1);
const av = process.argv.slice(2), opt = (k, d) => { const i = av.indexOf('--' + k); return i < 0 ? d : av[i + 1]; }, out = path.resolve(av[0]), n = +opt('n', 6), s0 = +opt('seed', 1), keep = +opt('keep', 0), port = await freePort(5144);
const scripts = opt('scripts', 'poke,pass,hold,cup,stretch,throw,callback,wave,clap,spin,typing,drinking,near').split(','), srv = spawn('node', [path.join(root, 'server.mjs'), port], { stdio: 'ignore' }), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] });
try {
  await serverUp(port); const p = await b.newPage(); p.setDefaultTimeout(240000); p.on('pageerror', e => console.error(String(e))); p.on('console', m => m.type() === 'error' && console.error(m.text().slice(0, 300)));
  await (await import('../port.mjs')).serverUp(port, p); await p.goto(`http://localhost:${port}/test/render-hands.html`); await p.waitForFunction('window.ready'); const all = [], pic = out.replace(/\.json$/, '-pics'); fs.mkdirSync(path.dirname(out), { recursive: true }); if (keep) fs.mkdirSync(pic, { recursive: true });
  for (const script of scripts) for (let k = 0; k < n; k += 4) { const jobs = Array.from({ length: Math.min(4, n - k) }, (_, i) => ({ script, seed: s0 + k + i })), r = await p.evaluate(([j, q]) => window.render(j, q), [jobs, keep]); all.push(...r.out); for (const [f, d] of r.pics) fs.writeFileSync(path.join(pic, f + '.jpg'), Buffer.from(d, 'base64')); }
  fs.writeFileSync(out, JSON.stringify({ delegate: await p.evaluate('delegate'), past: await p.evaluate('past'), fov: 60, pitch: -.2, tries: all }));
  for (const s of scripts) { const F = all.filter(x => x.script === s).flatMap(x => x.frames), ms = F.map(f => f.ms).sort((a, b) => a - b); console.log(s, F.length, 'frames, found', (100 * F.reduce((a, f) => a + Math.min(f.det.length, f.J.length), 0) / F.reduce((a, f) => a + f.J.length, 0)).toFixed(1) + '%', 'median', ms[ms.length >> 1], 'ms'); }
} finally { await b.close(); srv.kill(); }
