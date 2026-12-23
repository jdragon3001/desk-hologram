// The learned room against rendered rooms with exact depth. tools/q node tools/room/rooms.mjs [name ...]   -> out/raw/room/rooms/<name>.png + one line each
import { open, root } from './lib.mjs'; import fs from 'node:fs'; import path from 'node:path';
const base = path.join(root, 'media/truth/rooms'), out = path.join(root, 'out/raw/room/rooms'); fs.mkdirSync(out, { recursive: true });
const names = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(base).filter(n => fs.existsSync(`${base}/${n}/truth.json`) && fs.existsSync(`${base}/${n}/clip.mp4`)).sort().reverse(); let o, bad = 0;
for (const name of names) { const D = `/media/truth/rooms/${name}`;
  if (!o) { o = await open(`test/room.html?clip=${D}/clip.mp4&t0=1`, { port: 5142 }); await o.page.waitForFunction('window.__app?.booted', null, { timeout: 90000 }); }
  else await o.page.evaluate(async c => { const a = __app; await a.source.openClip(c, { play: false }); a.t = 0; a.errors.length = 0; a.room.relearn(); }, D + '/clip.mp4');
  await o.page.evaluate(() => __app.step(24)); fs.writeFileSync(`${out}/${name}.png`, await o.page.locator('#c').screenshot());
  const r = await o.page.evaluate(async D => { const t = await (await fetch(D + '/truth.json')).json(), { w, h } = t.depth, u = new Uint16Array(await (await fetch(D + '/' + t.depth.file)).arrayBuffer()), R = __app.room, k = R.k, q = [];
    for (let y = 4; y < h; y += 7) for (let x = 4; x < w; x += 7) { const g = u[y * w + x] / 1000; if (g > .15 && g < 6) q.push(R.bg[(y * k.h / h | 0) * k.w + (x * k.w / w | 0)] / g); }
    q.sort((a, b) => a - b); const m = q[q.length >> 1], e = q.map(a => Math.abs(a / m - 1)).sort((a, b) => a - b), pc = a => +(100 * a).toFixed(1), T = t.room.desk;
    return { state: R.state, desk: R.desk && +R.desk.y.toFixed(3), deskTrue: T?.y ?? null, deskOffPct: R.desk && T ? pc(R.desk.y / T.y - 1) : null, conf: R.desk?.confidence, pitch: +(R.pitch * 57.2958).toFixed(1), pitchTrue: +t.camera.pitch.toFixed(1), fov: +R.fovY.toFixed(1), fovTrue: t.camera.fovY, sizeOffPct: pc(m - 1), shapeErrMed: pc(e[e.length >> 1]), shapeErr90: pc(e[e.length * .9 | 0]), spot: R.spot.mode, err: __app.errors.map(a => a.slice(0, 160)) }; }, D);
  if (r.state !== 'ready' || r.err.length || Math.abs(r.pitch - r.pitchTrue) > 5 || (r.deskTrue != null && !(Math.abs(r.deskOffPct) < 25))) bad++; console.log(name, JSON.stringify(r)); }
await o.close(); console.log(bad ? `${bad} rooms outside the bars` : 'pass'); process.exit(bad ? 1 : 0);
