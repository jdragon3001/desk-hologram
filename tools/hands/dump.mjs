// Runs the real hand model over every frame of a clip (or a folder of pictures) and saves its raw answers, so that
// placement, filtering and touch can be tuned and checked in plain node, again and again, in seconds.
// node tools/hands/dump.mjs <clip.mp4|folder> <out.json> [--mirror] [--width 640] [--start s] [--dur s] [--port 5145]
import { chromium } from 'playwright-core'; import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..'), av = process.argv.slice(2), opt = n => { const i = av.indexOf('--' + n); return i < 0 ? null : av[i + 1]; };
const [src, out] = av, port = +(opt('port') || 5145), width = +(opt('width') || 640), mirror = av.includes('--mirror');
export const isDir = fs.statSync(src).isDirectory(); let dir = path.resolve(src), fps = +(opt('fps') || 30), tmp = null;
if (!isDir) {
  const r = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'csv=p=0', src]).toString().trim().split('/'); fps = r[0] / (r[1] || 1);
  tmp = dir = path.join(root, 'out/raw', 'dump-' + path.basename(src).replace(/\W/g, '_') + '-' + process.pid); fs.mkdirSync(dir, { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', ...(opt('start') ? ['-ss', opt('start')] : []), ...(opt('dur') ? ['-t', opt('dur')] : []), '-i', src, '-vf', `scale='min(1280,iw)':-2`, '-q:v', '2', path.join(dir, '%05d.jpg')]);
}
if (!dir.startsWith(root)) throw new Error('pictures must be inside the project');
const files = fs.readdirSync(dir).filter(f => /\.(png|jpe?g)$/i.test(f) && (!opt('match') || f.match(opt('match')))).sort().map(f => '/' + path.relative(root, path.join(dir, f)));
const srv = spawn('node', [path.join(root, 'server.mjs'), port], { stdio: 'ignore' }), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] });
try {
  await new Promise(r => setTimeout(r, 600)); const p = await b.newPage(); p.on('pageerror', e => console.error(String(e)));
  await p.goto(`http://localhost:${port}/test/hands.html?idle=1`); await p.waitForFunction('window.ready'); const t = Date.now(); let res = { frames: [] };
  // one call, so the tracker keeps its state across the clip
  res = await p.evaluate(([f, o]) => window.dump(f, o), [files, { mirror, width, fps, worker: JSON.parse(opt('worker') || '{}') }]);
  res = { src: path.relative(root, path.resolve(src)), fps, mirror, width, files: isDir ? files : files.length, ...res }; fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(res));
  const n = res.frames.length, ms = res.frames.map(f => f.ms).sort((a, b) => a - b); console.log(`${res.src}: ${n} frames, ${res.delegate}, median ${ms[n >> 1]} ms, hands/frame ${(res.frames.reduce((a, f) => a + f.hands.length, 0) / n).toFixed(2)}, ${((Date.now() - t) / 1000).toFixed(0)} s`);
} finally { await b.close(); srv.kill(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
