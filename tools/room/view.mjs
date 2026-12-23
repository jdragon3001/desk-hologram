// Look at the live room on clips. q.sh node tools/room/view.mjs <clip[@frame,frame][?extra=params]> ...   -> out/raw/room/view/<name>-<frame>.png (picture+desk grid, depth, room | live, normals, mask) + stats
import { open, root } from './lib.mjs'; import fs from 'node:fs'; import path from 'node:path';
const out = path.join(root, 'out/raw/room/view'); fs.mkdirSync(out, { recursive: true });
let o = null; for (const a of process.argv.slice(2)) { const [, clip, fr, ex] = /^([^@?]+)(?:@([\d,]+))?(?:\?(.*))?$/.exec(a), name = path.basename(clip).replace(/\.\w+$/, '') + (ex ? '-' + ex.replace(/\W+/g, '_') : '');
  const url = `test/room.html?clip=/${clip}&t0=1&${ex || ''}`; if (!o) o = await open(url, { port: 5141 }); else await o.page.goto('http://localhost:5141/' + url);
  await o.page.waitForFunction('window.__app?.booted', null, { timeout: 90000 }); let at = 0;
  for (const f of (fr || '24').split(',').map(Number)) { const t = Date.now(); await o.page.evaluate(n => __app.step(n), f - at); fs.writeFileSync(`${out}/${name}-${f}.png`, await o.page.locator('#c').screenshot());
    console.log(name, f, `${((Date.now() - t) / (f - at)).toFixed(0)} ms/step`, await o.page.evaluate(() => { const r = __app.room, z = (k, v) => typeof v === 'number' ? +v.toFixed(3) : v; return JSON.stringify({ state: r.state, stats: r.stats, desk: r.desk && { y: r.desk.y, c: r.desk.center, conf: r.desk.confidence, area: r.desk.area }, walls: r.walls.length, spot: r.spot, light: r.light, camera: r.camera, err: __app.errors }, z); })); at = f; } }
await o.close(); process.exit(0);
