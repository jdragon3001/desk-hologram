// understand() on true depth: node tools/room/geo-test.mjs
import fs from 'node:fs'; import { understand } from '../../src/room/learn.js';
const b = fs.readFileSync('assets/stage/depth.bin'), u = new Uint16Array(b.buffer, b.byteOffset, b.length / 2), f = x => { const e = x >> 10 & 31, m = x & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024; }, d = Float32Array.from(u, f);
const t = performance.now(), r = understand(d, 640, 360, 45); console.log((performance.now() - t).toFixed(0) + ' ms', 'pitch', r.pitch * 57.2958, 'roll', r.roll * 57.2958, JSON.stringify({ ...r, k: 0 }, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));

// straight down on a desk 0.6 m away, camera tilted by a few degrees, a mug and a keyboard on it
let bad = 0; for (const tilt of [0, 4, 12]) { const W = 640, H = 360, T = Math.tan(22.5 * Math.PI / 180), a = tilt * Math.PI / 180, z = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = (1 - (y + .5) / H * 2) * T, plane = h => (.6 - h) / (Math.cos(a) - v * Math.sin(a)); let q = plane(0); if (Math.hypot(x - 520, y - 110) < 40) q = plane(.09); if (x > 160 && x < 420 && y > 190 && y < 290) q = plane(.02); z[y * W + x] = q * (1 + .004 * Math.sin(x * .02)); }
  const r = understand(z, W, H, 45), ok = r.desk && Math.abs(r.desk.y + .6) < .03 && Math.abs(r.pitch * 57.2958 + 90 - tilt) < 3 && r.spot.mode === 'desk'; if (!ok) bad++; console.log('from above, tilt', tilt, ok ? 'ok' : 'FAIL', 'pitch', (r.pitch * 57.2958).toFixed(1), 'roll', (r.roll * 57.2958).toFixed(1), 'desk', r.desk?.y.toFixed(3), r.spot.mode, r.spot.pos.map(v => v.toFixed(2)).join()); }
// and a wall seen straight on from 2 m stays a wall
{ const z = new Float32Array(640 * 360).fill(2), r = understand(z, 640, 360, 45); console.log('wall at 2 m: pitch', (r.pitch * 57.2958).toFixed(1), 'desk', r.desk); if (r.desk || Math.abs(r.pitch) > .1) bad++; } process.exit(bad ? 1 : 0);
