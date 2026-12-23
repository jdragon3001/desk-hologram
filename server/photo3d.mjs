// POST /api/photo3d (raw picture) → a GLB of the object in it. Runs photo3d/make.py on this Mac; nothing leaves the computer.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
let busy = false;
export default (route, { root }) => {
  const py = path.join(root, 'photo3d/.venv/bin/python'), say = (res, c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  route('GET', '/api/photo3d', (q, res) => say(res, 200, { ready: fs.existsSync(py) }));
  route('POST', '/api/photo3d', async (req, res) => {
    if (!fs.existsSync(py)) return say(res, 503, { error: 'Photo to 3D is not set up here. Run photo3d/setup.sh once.' }); if (busy) return say(res, 429, { error: 'Still making the last one.' }); busy = true; const d = fs.mkdtempSync(path.join(os.tmpdir(), 'holo-photo-'));
    try {
      const parts = []; let n = 0; for await (const c of req) { if ((n += c.length) > 6e7) return say(res, 413, { error: 'This photo is too big.' }); parts.push(c); } fs.writeFileSync(path.join(d, 'in'), Buffer.concat(parts));
      const [code, out] = await new Promise(ok => { const p = spawn(py, [path.join(root, 'photo3d/make.py'), path.join(d, 'in'), path.join(d, 'out.glb')], { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] }); let o = '', e = ''; const t = setTimeout(() => p.kill(), 240000); p.stdout.on('data', x => o += x); p.stderr.on('data', x => e = (e + x).slice(-1500)); p.on('error', x => ok([1, String(x)])); p.on('close', c => { clearTimeout(t); if (c && c !== 3) console.error('photo3d', e); ok([c, o]); }); });
      if (code) { let m; try { m = JSON.parse(out.trim().split('\n').pop()).error; } catch {} return say(res, 422, { error: m ?? 'This photo could not be turned into 3D.' }); }
      const b = fs.readFileSync(path.join(d, 'out.glb')); res.writeHead(200, { 'content-type': 'model/gltf-binary', 'content-length': b.length }); res.end(b);
    } finally { busy = false; fs.rmSync(d, { recursive: true, force: true }); }
  });
};
