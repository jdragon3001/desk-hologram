// understand() on true depth: node tools/room/geo-test.mjs
import fs from 'node:fs'; import { understand } from '../../src/room/learn.js';
const b = fs.readFileSync('assets/stage/depth.bin'), u = new Uint16Array(b.buffer, b.byteOffset, b.length / 2), f = x => { const e = x >> 10 & 31, m = x & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024; }, d = Float32Array.from(u, f);
const t = performance.now(), r = understand(d, 640, 360, 45); console.log((performance.now() - t).toFixed(0) + ' ms', 'pitch', r.pitch * 57.2958, 'roll', r.roll * 57.2958, JSON.stringify({ ...r, k: 0 }, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
