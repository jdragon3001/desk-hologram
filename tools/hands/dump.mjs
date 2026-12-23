// Runs the real hand model over every frame of clips and saves its raw answers, so that placement, filtering and touch can be
// tuned and checked in plain node, again and again, in seconds. All clips in one browser; queues itself.
// node tools/hands/dump.mjs <out folder> <clip.mp4[@start,seconds][=name]>... [--mirror]
import { chromium } from 'playwright-core'; import { spawn, spawnSync, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { freePort, serverUp } from '../port.mjs';
const root = path.resolve(import.meta.dirname, '../..'), av = process.argv.slice(2), mirror = av.includes('--mirror'), [out, ...clips] = av.filter(a => !a.startsWith('--')), port = await freePort(5144);
const jobs = clips.map(c => { const [, file, cut, name] = c.match(/^([^@=]+)(?:@([\d.,]+))?(?:=(.+))?$/), [ss, len] = cut?.split(',') ?? []; return { file: path.resolve(file), ss, len, name: name ?? path.basename(file).replace(/\.\w+$/, '') }; });
if (!process.env.HEAVY_TICKET) process.exit(spawnSync(path.join(root, 'tools/q'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, Q_SEC: process.env.Q_SEC ?? '900' } }).status ?? 1);
fs.mkdirSync(out, { recursive: true }); const srv = spawn('node', [path.join(root, 'server.mjs'), port], { stdio: 'ignore' }), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] });
try {
  await serverUp(port);
  for (const j of jobs) {
    const r = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'csv=p=0', j.file]).toString().trim().split('/'), fps = Math.min(30, r[0] / (r[1] || 1)), dir = path.join(root, 'out/raw', 'dump-' + process.pid); fs.mkdirSync(dir, { recursive: true });
    try {
      execFileSync('ffmpeg', ['-v', 'error', ...(j.ss ? ['-ss', j.ss] : []), ...(j.len ? ['-t', j.len] : []), '-i', j.file, '-vf', `fps=${fps},scale=640:640:force_original_aspect_ratio=decrease:flags=area`, '-q:v', '2', path.join(dir, '%05d.jpg')]);
      const files = fs.readdirSync(dir).sort().map(f => '/' + path.relative(root, path.join(dir, f))), p = await b.newPage(); p.setDefaultTimeout(600000); p.on('pageerror', e => console.error(String(e)));
      await (await import('../port.mjs')).serverUp(port, p); await p.goto(`http://localhost:${port}/test/hands.html?idle=1`); await p.waitForFunction('window.ready'); const res = await p.evaluate(([f, o]) => window.dump(f, o), [files, { mirror, fps }]); await p.close();
      fs.writeFileSync(path.join(out, j.name + '.json'), JSON.stringify({ src: j.file, fps, mirror, ...res })); const n = res.frames.length, ms = res.frames.map(f => f.ms).sort((x, y) => x - y);
      console.log(`${j.name}: ${n} frames, ${res.delegate}, median ${ms[n >> 1]} ms, 95% ${ms[n * .95 | 0]} ms, hands/frame ${(res.frames.reduce((a, f) => a + f.hands.length, 0) / n).toFixed(2)}`);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
} finally { await b.close(); srv.kill(); }
