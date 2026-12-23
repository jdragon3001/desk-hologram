// Ordinary desk work, filmed for real: the tracker's answers (saved by tools/hands/dump.mjs) must trigger nothing.
// The clips do not say how far the desk is, so each is played with the ball in several places and with the desk known and unknown.
import fs from 'node:fs'; import path from 'node:path'; import * as THREE from 'three'; import { world } from './try.mjs'; import { playback } from './replay.mjs'; import { rng } from '../../src/hands/synthetic.js';
const DRAWS = 5;     // the hologram floats a little, differently each time: every film is played with five different drifts, always the same five
const root = path.resolve(import.meta.dirname, '../..'), TUNED = path.join(root, 'out/raw/hands/clips'), HELD = path.join(root, 'out/raw/hands/clips-held');   // HELD: films never used for tuning. Once a rule is changed because of one, it moves to TUNED
export async function clips(say, v, held = false) {
  const dir = held ? HELD : TUNED;
  const chance = Math.random, list = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^(typing|drinking|desk)/.test(f) && f.endsWith('.json')) : []; let secs = 0, bad = 0, seen = 0; const why = {};
  for (const f of list) { const d = JSON.parse(fs.readFileSync(path.join(dir, f))), len = d.frames.length / d.fps, places = [[0, -.05, -.5], [.12, -.1, -.6], [-.12, 0, -.45]]; secs += len; seen += d.frames.filter(x => x.hands.length).length / d.fps;
    for (const [i, p] of places.entries()) for (let draw = 1; draw <= DRAWS; draw++) { Math.random = rng(draw * 97 + i); const ctx = await world({ fps: 60, r: .11, home: new THREE.Vector3(...p), desk: p[1] - .16, seed: 1, fov: 60, pitch: -.2 }); if (i === 2) ctx.room.desk = null;
      const rec = { script: 'real', seed: 1, size: 1, truth: {}, frames: d.frames.map((x, k) => ({ t: k / d.fps, J: [], det: x.hands })) }; ctx.hands = playback(ctx, rec, { fov: 60, pitch: -.2 }); while (!ctx.hands.done) ctx.tick();
      bad += ctx.events.length; for (const e of ctx.events) why[e.type] = (why[e.type] ?? 0) + 1; if (v && ctx.events.length) console.log(f, 'place', i, 'draw', draw, ctx.events.map(e => `${e.type}@${(e.t - 10).toFixed(1)}`).join(' ')); } }
  Math.random = chance; say(secs >= 300 && bad === 0, `C3 real desk work, films ${held ? 'NEVER used for tuning' : 'used for tuning'}: ${secs.toFixed(0)} s of film (${seen.toFixed(0)} s with hands), ball in 3 places, 5 drifts each: ${bad} false triggers ${JSON.stringify(why)}`);
}
