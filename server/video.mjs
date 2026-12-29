// Phone video: upload a clip, solve its camera with video/solve.py, export the finished film.
//   POST /api/video/upload?name=clip.mov   raw body            -> { id }
//   GET  /api/video/job?id=                                     -> { id, name, state: queued|running|done|failed, stage, progress, message, reason, dir }
//   POST /api/video/export/begin?job=&fps=&w=&h=                -> { id }
//   POST /api/video/export/frame?id=       raw jpeg/png, in order -> { n }
//   POST /api/video/export/end?id=                              -> { url }
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process'; import { pipeline } from 'node:stream/promises'; import { once } from 'node:events';

const MAX_UPLOAD = 4e9, OK_EXT = /^\.(mp4|mov|m4v|webm|mkv|avi|hevc|mts|3gp)$/;

export default function (route, { root }) {
  const jobsDir = path.join(root, 'media/jobs'); fs.mkdirSync(jobsDir, { recursive: true });
  const jobs = new Map(), queue = [], exports_ = new Map(), children = new Set(); let running = false;
  const bin = n => ['/opt/homebrew/bin/', '/usr/local/bin/', '/usr/bin/'].map(d => d + n).find(fs.existsSync) || n;
  const send = (res, o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  const fail = (res, msg, code = 400) => send(res, { error: msg }, code);
  const save = j => fs.writeFileSync(path.join(jobsDir, j.id, 'job.json'), JSON.stringify(j));
  const child = (cmd, args, opt) => { const c = spawn(cmd, args, opt); children.add(c); c.on('close', () => children.delete(c)); return c; };
  process.on('exit', () => { for (const c of children) try { c.kill('SIGTERM'); } catch {} });

  function getJob(id) {
    if (!/^[a-f0-9]{12}$/.test(id || '')) return null;
    if (jobs.has(id)) return jobs.get(id);
    try {
      const j = JSON.parse(fs.readFileSync(path.join(jobsDir, id, 'job.json')));
      if (j.state === 'running' || j.state === 'queued') { j.state = 'failed'; j.reason = j.message = 'The app was closed while this clip was being solved. Drop it in again.'; save(j); }
      jobs.set(id, j); return j;
    } catch { return null; }
  }

  async function pump() {
    if (running) return; const j = queue.shift(); if (!j) return; running = true;
    const dir = path.join(jobsDir, j.id); let errTail = '';
    j.state = 'running'; j.stage = 'start'; j.message = 'Starting'; j.started = Date.now(); save(j);
    await new Promise(done => {
      const p = child(path.join(root, 'video/.venv/bin/python'), [path.join(root, 'video/solve.py'), path.join(dir, j.input), dir], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
      const log = fs.createWriteStream(path.join(dir, 'solve.log')); let buf = '';
      p.stdout.on('data', d => { log.write(d); buf += d; const lines = buf.split('\n'); buf = lines.pop(); for (const l of lines) try { const m = JSON.parse(l); if (m.stage) Object.assign(j, { stage: m.stage, progress: m.progress ?? j.progress, message: m.message ?? j.message }); } catch {} });
      p.stderr.on('data', d => { log.write(d); errTail = (errTail + d).slice(-2000); });
      p.on('error', e => { errTail = String(e); done(); });
      p.on('close', code => {
        log.end(); let q = null; try { q = JSON.parse(fs.readFileSync(path.join(dir, 'solve.json'))).quality; } catch {}
        j.seconds = (Date.now() - j.started) / 1000;
        if (q && q.verdict !== 'fail') Object.assign(j, { state: 'done', progress: 1, quality: q, message: q.reason || 'Ready' });
        else Object.assign(j, { state: 'failed', quality: q, reason: q?.reason || 'Something went wrong while solving this clip.', detail: q ? undefined : errTail.slice(-600), code });
        if (j.state === 'failed') { j.message = j.reason; return done(); }
        // the solved points, for the height of the desk at one spot; without them the app uses the plane as a whole
        const e = child(path.join(root, 'video/.venv/bin/python'), [path.join(root, 'video/points.py'), dir], { stdio: 'ignore' }); e.on('error', done); e.on('close', done);
      });
    });
    if (j.state === 'running') Object.assign(j, { state: 'failed', reason: 'The solver could not be started.', message: 'The solver could not be started.', detail: errTail.slice(-600) });
    save(j); running = false; pump();
  }

  route('POST', '/api/video/upload', async (req, res, url) => {
    if (!fs.existsSync(path.join(root, 'video/.venv/bin/python'))) { req.resume(); return fail(res, 'Phone videos are not set up here. Run video/setup.sh once.', 503); }
    const name = path.basename(url.searchParams.get('name') || 'clip.mp4').slice(0, 120), ext = path.extname(name).toLowerCase();
    if (!OK_EXT.test(ext)) { req.resume(); return fail(res, 'That file is not a video this can read. Use an mp4 or mov from your phone.'); }
    if (+req.headers['content-length'] > MAX_UPLOAD) { req.resume(); return fail(res, 'That video is over 4 GB. Trim it to the part you need, 5 to 20 seconds is best.', 413); }
    const id = crypto.randomBytes(6).toString('hex'), dir = path.join(jobsDir, id), input = 'input' + ext; fs.mkdirSync(dir);
    let n = 0;
    try { await pipeline(req, async function* (src) { for await (const c of src) { if ((n += c.length) > MAX_UPLOAD) throw new Error('too large'); yield c; } }, fs.createWriteStream(path.join(dir, input))); }
    catch (e) { fs.rmSync(dir, { recursive: true, force: true }); return res.destroyed ? undefined : fail(res, 'The upload was cut short: ' + e.message); }
    if (!n) { fs.rmSync(dir, { recursive: true, force: true }); return fail(res, 'That file is empty.'); }
    const j = { id, name, input, dir: `/media/jobs/${id}/`, state: 'queued', stage: 'queued', progress: 0, message: running ? 'Waiting for the clip before it' : 'Queued', created: Date.now() };
    jobs.set(id, j); save(j); queue.push(j); pump(); send(res, { id });
  });
  route('GET', '/api/video/job', (req, res, url) => { const j = getJob(url.searchParams.get('id')); j ? send(res, j) : fail(res, 'No such clip', 404); });

  route('POST', '/api/video/export/begin', async (req, res, url) => {
    req.resume(); const q = url.searchParams, j = getJob(q.get('job')); if (!j) return fail(res, 'No such clip', 404);
    const fps = +q.get('fps'), w = +q.get('w'), h = +q.get('h');
    if (!(fps > 0 && fps <= 240) || !(w >= 16 && w <= 8192) || !(h >= 16 && h <= 8192)) return fail(res, 'Bad fps, w or h');
    for (const [k, x] of exports_) if (x.job === j.id) { x.p.kill('SIGKILL'); exports_.delete(k); }      // one export per clip
    const dir = path.join(jobsDir, j.id), src = path.join(dir, j.input), part = path.join(dir, 'out.part.mp4');
    let start = 0; try { start = JSON.parse(fs.readFileSync(path.join(dir, 'solve.json'))).start || 0; } catch {}
    let audio = false; try { audio = execFileSync(bin('ffprobe'), ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', src]).toString().trim() !== ''; } catch {}
    const W = w & ~1, H = h & ~1;
    const p = child(bin('ffmpeg'), ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', 'pipe:0', ...(audio ? ['-ss', String(start), '-i', src] : []), '-map', '0:v', ...(audio ? ['-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-shortest'] : []),
      '-vf', `scale=${W}:${H}:out_color_matrix=bt709:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', part], { stdio: ['pipe', 'ignore', 'pipe'] });
    const x = { job: j.id, p, n: 0, err: '', part, out: path.join(dir, 'out.mp4'), chain: Promise.resolve() };
    p.stderr.on('data', d => { x.err = (x.err + d).slice(-1500); }); p.stdin.on('error', () => {}); p.on('error', e => { x.err += e; });
    x.closed = new Promise(r => p.on('close', c => { x.code = c; r(c); }));
    const id = crypto.randomBytes(6).toString('hex'); exports_.set(id, x); send(res, { id });
  });
  route('POST', '/api/video/export/frame', async (req, res, url) => {
    const x = exports_.get(url.searchParams.get('id')); if (!x) { req.resume(); return fail(res, 'No such export', 404); }
    const parts = []; let n = 0; for await (const c of req) { if ((n += c.length) > 1e8) return fail(res, 'Frame too large', 413); parts.push(c); }
    if (!n) return fail(res, 'Empty frame');
    x.chain = x.chain.then(async () => { if (x.code === undefined && !x.p.stdin.write(Buffer.concat(parts))) await Promise.race([once(x.p.stdin, 'drain'), x.closed]); });
    await x.chain; if (x.code !== undefined) return fail(res, 'The film encoder stopped: ' + x.err, 500);
    send(res, { n: ++x.n });
  });
  route('POST', '/api/video/export/end', async (req, res, url) => {
    req.resume(); const id = url.searchParams.get('id'), x = exports_.get(id); if (!x) return fail(res, 'No such export', 404);
    await x.chain; x.p.stdin.end(); const code = await x.closed; exports_.delete(id);
    if (code !== 0) return fail(res, 'The film could not be written: ' + x.err, 500);
    fs.renameSync(x.part, x.out); send(res, { url: `/media/jobs/${x.job}/out.mp4`, frames: x.n });
  });
}
