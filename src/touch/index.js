// Turns hands into meaning for every hologram body: nearness, contact, poke, hold, stretch, throw, call, spin, wave, clap.
// Fills body.touches / body.held / body.stretch, emits ctx.bus 'touch' events. Numbers and reasons: research/touch-feel.md.
import { Vector3, Quaternion, Matrix4 } from 'three';

export const FEEL = {
  hover: .15,                              // nearness starts this far from the surface
  on: .003, off: .012, lead: .035,         // contact: starts at 3 mm (looking 35 ms ahead), ends 12 mm out
  viewJump: .012,                          // in a tenth of a second the measured depth moves this much by itself
  viewSlack: .010, pointSlack: .010,                         // distance along the line of sight is the least sure: forgive this much
  pokeIn: .13, pokeAgain: .22, pokeDeep: .02,            // m/s of its own towards the middle; quiet time per hand and body
  tapSize: .008, workTime: 1.5,          // typing: a fingertip going this far up or down in the picture against its knuckle, metres; for this long in one place
  seenOpen: .03, known: .3,              // before a first hold: seen open for this long, and in view for this long
  pinchOn: .74, pinchOff: .5, pinchReach: .022,
  gripOn: .62, gripOff: .34, gripEase: .5, gripReach: .012,
  dwell: .055, letGo: .1, swing: .08,                  // two and three camera frames; a hand moving fast lets go at once
  trayUp: .3, cupUp: .55, cupOff: .2, cupDwell: .2, cupDrop: .5,
  throwAt: .6, depthDoubt: .18, throwBack: .16,             // m/s; how far back to look for the real speed of the hand
  callOpen: .5, callStill: .2, callAway: .3, callHome: .8,   // seconds of open palm: when it is away / when it is at home
  waveSpeed: .62, spinSpeed: .3, clapSpeed: .7,
  lost: .3,                                // keep holding this long after the hand vanishes
};
const V = () => new Vector3(), a = V(), b = V(), c = V(), d = V(), u = V(), m = new Matrix4(), q = new Quaternion(), q2 = new Quaternion();
const clamp = (x, l = 0, h = 1) => x < l ? l : x > h ? h : x, smooth = x => (x = clamp(x), x * x * (3 - 2 * x));
const TIP = [4, 8, 12, 16, 20], ONE = V().set(1, 1, 1);

function frameOf(h, out) { // the palm as a rotation
  a.copy(h.palm.normal); b.copy(h.palm.fingers).addScaledVector(a, -a.dot(h.palm.fingers)).normalize(); c.crossVectors(b, a);
  return out.setFromRotationMatrix(m.makeBasis(c, b, a));
}
const pointing = (c, was) => was ? c[1] < .4 && c[3] - c[1] > .2 : c[1] < .3 && c[2] + c[3] > 1.1 && c[3] - c[1] > .33;

const typing = s => s.stays && s.work > .4;       // a finger straight for a moment while the hand stays at the keys is not pointing

export function createTouch(ctx) {
  const hands = new Map(), bodies = new Map(), F = FEEL; let muddle = -9;      // when any palm last flipped: a hand that turns up then is not trusted at once
  const emit = (type, body, e) => { const o = { type, body, t: ctx.t, ...e }; T.count[type] = (T.count[type] ?? 0) + 1; ctx.bus.emit('touch', o); };

  // ---- what each hand is doing, whatever is near it ------------------------------------------------
  function readHand(h, t, dt) {
    let s = hands.get(h.id); if (!s) hands.set(h.id, s = { h, id: h.id, work: 0, pinchOpen: { t: -9, p: V() }, gripOpen: { t: -9, p: V() }, trail: [], still: 0, seen: t, born: t, quiet: 0, waved: -9, pin: V(), pinV: V(), carry: 0 });
    s.h = h; s.seen = t; const P = h.palm, desk = ctx.room?.desk, y = desk && desk.found !== false ? desk.y : null;
    if (h.pinch.strength < .5) { s.pinchOpen.t = t; s.pinchOpen.p.copy(h.pinch.pos); }
    // a hand that was never seen open is most often a ghost the tracker draws inside a blurred real one: it may not take hold
    s.loose = h.grip < .5 && h.pinch.strength < .7 ? (s.loose ?? 0) + dt : 0; if (s.loose > F.seenOpen) s.real = true;
    if (h.grip < .5) { s.gripOpen.t = t; s.gripOpen.p.copy(P.pos); }
    const kc = s.c ? 1 - Math.exp(-dt / .05) : 1; s.c ??= [0, 0, 0, 0, 0]; for (let i = 0; i < 5; i++) s.c[i] += (h.curl[i] - s.c[i]) * kc;   // one shaky frame does not change what the hand is doing
    s.point = pointing(s.c, s.point); s.swipe = s.c[1] < .3 && (s.c[3] > .42 || P.open > .4); s.speed = P.vel.length();
    // a palm that turns over from one picture to the next is not a hand (yet): the tracker is guessing at something half hidden
    if (!s.nor) s.nor = P.normal.clone(); if (s.nor.dot(P.normal) < .45) s.odd = muddle = t; s.nor.lerp(P.normal, 1 - Math.exp(-dt / .12)).normalize();
    // working at the desk: palm down, fingertips on or just over it. Slow to believe, slower to forget.
    let low = 9; for (const i of TIP) low = Math.min(low, h.joints[i].y); const down = P.up < -.3 || (P.up < .25 && h.joints[9].y > low + .02);
    const atDesk = y != null ? down && low - y < .05 : down && P.up < -.6 && s.speed < .15;
    // a palm that has faced down in one place for a while is resting or typing, wherever the desk is thought to be
    if (!s.post || s.holding || P.pos.distanceTo(s.post) > (s.work > .7 ? .11 : .07)) { (s.post ??= V()).copy(P.pos); s.postAt = t; }
    let rests = t - s.postAt > .9 && P.up < -.3; if (!rests && P.up < -.3 && s.drift < .1) for (const k of hands.values()) if (k !== s && k.seen > t - .1 && k.work > .7 && k.h.palm.up < -.3 && Math.abs(k.h.palm.pos.y - P.pos.y) < .07) rests = true;   // both hands at the keyboard
    s.stays = t - s.postAt > 1.3; if (s.stays) for (const k of hands.values()) if (k !== s && k.seen > t - .1 && k.stays && !k.holding) rests = true;   // two hands that both stay where they are, whichever way the camera looks
    s.work = clamp(s.work + ((atDesk || rests) && !s.point ? dt / .25 : -dt / (s.point ? (s.stays ? .9 : .12) : .45))); s.lift = y != null ? low - y : 1;
    // carrying something: closed for a while without holding a hologram
    s.carry = !s.holding && !s.point && (h.grip > .5 || h.pinch.strength > .85) ? Math.min(.6, s.carry + dt) : Math.max(0, s.carry - dt * 2.5);
    s.intent = s.point && !typing(s) ? 1 : 1 - Math.max(s.work, s.carry > .25 ? .85 : 0);
    // how far it drifted in the last third of a second: steadier than speed
    s.trail.push({ t, p: P.pos.clone() }); while (s.trail.length > 2 && t - s.trail[0].t > .3) s.trail.shift(); s.drift = s.trail[0].p.distanceTo(P.pos) / Math.max(.1, t - s.trail[0].t);
    return s;
  }
  // ---- distance from a fingertip to a body's surface -------------------------------------------------
  // <0 inside. A hologram may give its own shape: inst.distance(localPoint) -> local metres. Depth is the direction the camera knows badly, so some of it is forgiven, whatever the shape.
  function gap(B, p, r, slack = F.viewSlack) {
    rayTo(p); d.copy(p).sub(B.pos); const z = d.dot(ray), k = z > 0 ? Math.min(z, slack) : Math.max(z, -slack); d.addScaledVector(ray, -k);      // along the finger's own line of sight: that is where the camera errs
    const f = B.inst?.distance; if (f) { const l = d.length(); B.toLocal(d.add(B.pos), d); const s = f.call(B.inst, d); if (Number.isFinite(s)) return s * B.scale - r; return l - B.radius - r; }
    return d.length() - B.radius - r;
  }
  const ray = V(), rayTo = p => ray.copy(p).sub(ctx.camera?.position ?? V()).normalize();
  const viewTo = B => u.copy(B.pos).sub(ctx.camera?.position ?? a.set(0, 0, 0)).normalize();
  const over = (B, p, r) => { rayTo(p); d.copy(p).sub(B.pos); return d.addScaledVector(ray, -d.dot(ray)).length() < B.radius + r; };       // covers it in the picture
  function stateOf(B) {
    let s = bodies.get(B); if (!s) bodies.set(B, s = { touches: new Map(), poked: new Map(), grips: [], two: null, call: new Map(), quiet: -9, lastWave: -9, lastSpin: -9, letGo: -9, waveSide: new Map() }); return s;
  }

  function touchBody(B, S, list, t, dt) {
    viewTo(B); const R = B.radius, out = B.touches; out.length = 0;
    for (const s of list) {
      const h = s.h, far = h.palm.pos.distanceTo(B.pos) - R > .4, mine = S.grips.some(g => g.s === s);
      for (let f = 0; f < 6; f++) {
        const key = h.id + ':' + f; let T = S.touches.get(key); if (far && !T) continue;
        const j = f < 5 ? h.joints[TIP[f]] : h.palm.pos, v = f < 5 ? h.vel[TIP[f]] : h.palm.vel, r = f < 5 ? h.radii[TIP[f]] : .018 * (h.size || 1);
        const slack = h.mouse ? 0 : f === 1 && s.point && !typing(s) && !s.busy && over(B, j, r) ? F.pointSlack : F.viewSlack; let g = gap(B, j, r, slack); if (g > F.hover && !T) continue;
        if (!T) S.touches.set(key, T = { key, hand: h, finger: f, p: V(), v: V(), r, depth: -g, near: 0, age: 0, on: false, justBegan: false, justEnded: false, speed: 0, intent: 1, last: j.clone(), out: t - 1, swept: 0, told: false, began: 0, deep: 0, trail: [] });
        T.trail.push({ t, p: j.clone() }); while (T.trail.length > 2 && t - T.trail[0].t > .1) T.trail.shift();
        T.hand = h; T.r = r; b.copy(v).sub(B.vel); a.copy(j).sub(B.pos); const L = a.length() || 1e-6, into = -b.dot(a) / L, speed = b.length();
        // did it cross the ball between two frames?
        if (!T.on && T.age && speed > .8) { c.copy(j).sub(T.last); const l2 = c.lengthSq(); if (l2 > 1e-6 && l2 < .06) { const k = clamp(d.copy(B.pos).sub(T.last).dot(c) / l2); g = Math.min(g, gap(B, d.copy(T.last).addScaledVector(c, k).clone(), r, slack)); } }
        const intent = f === 5 ? s.intent : Math.max(s.intent, s.point && f === 1 && !typing(s) ? 1 : 0), ahead = g - clamp(into, 0, 1.4) * F.lead * intent;
        const was = T.on; T.on = was ? ahead < F.off : ahead < (intent > .5 ? F.on : -.012);     // a busy hand must really be in it
        T.justBegan = T.on && !was; T.justEnded = was && !T.on; if (T.justEnded && (T.told || T.deep > .005)) T.out = t; if (T.justBegan) { T.age = 0; T.began = t; T.swept = 0; T.told = false; T.into = into; T.radial = into / Math.max(speed, .02); T.fresh = t - T.out > .09; }
        T.age += dt; T.depth = -g; T.speed = speed; T.intent = intent; T.near = smooth(1 - Math.max(0, g) / F.hover) * (T.on ? 1 : .25 + .75 * intent);
        B.toLocal(j, T.p); B.dirToLocal(b, T.v).divideScalar(B.scale || 1); T.last.copy(j);
        if (f < 5) poke(B, S, s, T, mine, into, speed, t, dt);
        if (g > F.hover * 1.33 && !T.justEnded) { S.touches.delete(key); continue; } out.push(T);
      }
    }
    for (const [k, T] of S.touches) if (!T.hand.present || !list.some(s => s.h === T.hand)) { if (T.on) { T.on = false; T.justBegan = false; T.justEnded = true; T.near = 0; out.push(T); } S.touches.delete(k); }
  }
  // One finger going in is a poke, felt at once. One brushing across is a spin. A looser hand might be about to grasp,
  // so its touch only counts as a poke when it taps and leaves.
  function poke(B, S, s, T, mine, into, speed, t, dt) {
    const h = s.h, f = T.finger, last = S.poked.get(s.id) ?? -9; if (f === 0 || f === 5) return;
    if (T.justEnded) T.left = t;
    if (h.mouse) { const m = ctx.ui?.mouse; if (f === 1 && T.on && m?.down && S.click !== m.clicks) { S.click = m.clicks; S.poked.set(s.id, t); return tell(B, S, s, T, t); } }   // a click is a clear wish: one click, one poke, whatever the hand did just before
    if (T.tap && !T.told && !T.on) { // a tap has to come clearly away again; a hand about to grasp only flickers at the surface
      if (mine || s.want || t - T.left > .25 || T.left - T.began > .25 || T.deep < .008 || S.held) T.tap = false;
      else if (-T.depth > .022 && h.palm.vel.dot(a.copy(B.pos).sub(h.palm.pos).normalize()) < -.28 && t - last > F.pokeAgain && s.intent > .7 && !S.grips.length) { T.tap = false; S.poked.set(s.id, t); return tell(B, S, s, T, t); }
    }
    if (!T.on || mine || T.told) return; T.deep = Math.max(T.deep, T.depth);
    const tip = h.joints[TIP[f]];
    if (T.justBegan) { T.deep = 0; T.tap = false; T.moved = 0; T.way = 0; T.radial = 0; T.along = 0; T.ok = !s.fold && !s.busy && T.fresh && T.intent > .5 && t - s.born > .08 && !(t - s.odd < .4) && !S.two && t > S.quiet && !B.calling; }
    if (!T.ok || S.two || t < S.quiet || s.c[f] > .6) { T.told = true; return; }
    // how it came in, over the last tenth of a second; the clearest look so far counts
    const e = c.copy(tip).sub(T.trail[0].p), ez = e.dot(u), way = e.addScaledVector(u, -Math.sign(ez) * Math.min(Math.abs(ez), F.viewJump)).length(); // depth jitters: that much is not movement
    if (way > T.way) { T.way = way; a.copy(tip).sub(B.pos).normalize(); T.moved = -e.dot(a); T.radial = T.moved / way; T.along = e.dot(b.copy(tip).sub(h.joints[TIP[f] - 3]).normalize()) / way; }
    if (h.palm.open > .45 && s.speed > F.waveSpeed * .7) return;                    // that is a wave
    const own = h.vel[TIP[f]]; a.copy(tip).sub(B.pos).normalize(); c.copy(own).sub(B.vel); const side = c.addScaledVector(a, -c.dot(a)).length(); T.swept += side * dt;
    const brush = s.swipe && T.way > .012 && T.radial < .85 && T.along < .75;
    if (brush && T.swept > Math.min(.03, B.radius * .4) && side > (s.point ? F.spinSpeed : F.spinSpeed * 1.8) && t - S.lastSpin > .6) {
      b.copy(own).sub(B.vel); const w = V().crossVectors(d.copy(a).multiplyScalar(B.radius), b).divideScalar(B.radius * B.radius).multiplyScalar(.85).clampLength(0, 14);
      T.told = true; S.lastSpin = t; S.poked.set(s.id, t + .4); emit('spin', B, { touch: T, hand: h, angVel: w, vel: b.clone(), amount: w.length() }); return;
    }
    if (t - last < F.pokeAgain) { T.told = true; return; }
    if (!s.point || s.c[3] - s.c[1] < .45) { T.tap = true; T.told = T.age > .4; return; }
    if ((brush || T.moved < F.pokeIn * .06 || T.deep < F.pokeDeep) && T.age < .16) return;                 // not clear yet: look a little longer
    if (T.moved < F.pokeIn * .06 && T.deep < F.pokeDeep) { T.told = T.age > .4; return; }
    S.poked.set(s.id, t); tell(B, S, s, T, t);
  }
  function tell(B, S, s, T, t) {
    const own = s.h.vel[TIP[T.finger]]; T.told = true; a.copy(s.h.joints[TIP[T.finger]]).sub(B.pos).normalize();
    emit('poke', B, { touch: T, hand: s.h, vel: own.clone(), dir: a.clone().negate(), amount: clamp(Math.max(T.into, .1) / .8) });
  }

  // ---- holding ------------------------------------------------------------------------------------------
  const point = (g, o) => o.copy(g.mode === 'pinch' ? g.s.h.pinch.pos : g.s.h.palm.pos);
  function wants(B, S, s, t) {
    if (s.holding && s.holding !== B) return null; const h = s.h, R = B.radius, P = h.palm;
    // an open palm held slowly under it is a sign of its own: typing palms face down. A palm seen edge-on reads far less turned up than it is (.3-.6 instead of 1), so the other guards would refuse it
    a.copy(B.pos).sub(P.pos); const tray = !S.grips.length && !s.fold && !s.busy && !(t - s.odd < .4) && P.up > F.trayUp && P.open > .55 && s.drift < .25 && a.y > R * .45 && a.y < R + .075 && Math.hypot(a.x, a.z) < Math.max(.05, R * .8);
    s.tray = tray ? (s.tray ?? 0) + ctx.dt : Math.max(0, (s.tray ?? 0) - ctx.dt * 3); if (!S.grips.length && h.confidence < .5) return null;      // fading: the camera has lost it and this is a guess
    if (tray && s.tray > .4 - F.cupDwell && t - S.letGo > .8) return 'cup';
    if (s.fold || (s.busy && !S.grips.length) || t - s.odd < .7 || (t - s.born < 1.2 && t - muddle < .7) || (!s.real && !S.grips.length) || (!S.grips.length && t - s.born < F.known) || t - s.born < .07 || (!S.grips.length && t - S.letGo < (S.thrown ? .5 : S.brief ? .25 : .8))) return null;   // just let go: fingers may brush together
    const near = (o, reach) => S.grips.length > 0 ||  t - o.t < .28 || (t - o.t < 1.2 && o.p.distanceTo(B.pos) < R + reach + .04);           // it closed here, not on the way here
    if (s.carry < .4 || S.grips.length) {                                  // a hand that was closed all along is carrying something else
    const pg = h.pinch.strength > F.pinchOn ? gap(B, h.pinch.pos, 0) : 9; if (pg < -.012 && h.pinch.strength > .85 && s.work < .3) s.inIt ??= t; else if (pg > 0) s.inIt = null;   // fingers shut deep inside it for a while: meant, even if the closing was not seen
    if (!s.point && pg < F.pinchReach && (near(s.pinchOpen, F.pinchReach) || (s.inIt && t - s.inIt > .22)) && s.work < .6) return 'pinch';
    if (!s.point && h.curl[1] > .3 && h.grip > F.gripOn && near(s.gripOpen, F.gripReach) && s.work < .6) { a.copy(P.pos).addScaledVector(P.normal, .035); if (gap(B, a, 0) < -Math.min(.02, R * .2)) return 'grab'; }
    }
    if (P.up > F.cupUp && h.grip < .8) { a.copy(B.pos).sub(P.pos); const across = Math.hypot(a.x, a.z); if (a.y > R * .45 && a.y < R + .06 && across < Math.max(.04, R * .75) && Math.abs(P.vel.y - B.vel.y) < .45) return 'cup'; }
    return null;
  }
  function facing(B, S, list) { // the ball between two open palms
    if (list.length < 2) return null; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const p = list[i], k = list[j]; let ok = true;
      for (const s of [p, k]) { const P = s.h.palm; a.copy(B.pos).sub(P.pos); const l = a.length(); if (s.holding || s.work > .5 || s.speed > .5 || l > B.radius + .05 || l < B.radius * .4 || a.dot(P.normal) / l < .6) ok = false; }
      if (ok && p.h.palm.normal.dot(k.h.palm.normal) < -.45) return [p, k]; } return null;
  }
  function take(B, S, s, mode, t) {
    const g = { s, side: s.h.side, mode, off: V(), q: q.copy(B.quat).clone(), hq: frameOf(s.h, new Quaternion()), at: t, bad: 0, open: s.h.pinch.gap ?? 0, last: V(), lastV: V(), trail: [], gone: 0, sm: new Quaternion() };
    g.sm.copy(g.hq); point(g, g.last); g.off.copy(B.pos).sub(g.last); if (mode === 'cup') { g.off.set(0, B.radius + .012, 0); } else if (g.off.length() > B.radius) g.off.setLength(B.radius);
    S.grips.push(g); s.holding = B; if (S.grips.length === 1) { B.held = { hands: [s.h], mode, pos: B.pos.clone(), quat: mode === 'cup' ? null : B.quat.clone(), since: t }; emit('hold', B, { hand: s.h, amount: 1, mode }); } return g;
  }
  function speedOf(g, t, o) { // the fastest steady tenth of a second just before letting go: the hand is already slowing when fingers open
    const L = g.trail, back = Math.min(.32, F.throwBack + (g.loose ? t - g.loose : 0)); o.set(0, 0, 0); let best = 0;
    for (let i = L.length - 1; i > 0; i--) {
      if (t - L[i].t > back) break; let n = 0, mt = 0; b.set(0, 0, 0); for (let k = i; k >= 0 && L[i].t - L[k].t < .085; k--) { n++; mt += L[k].t; b.add(L[k].p); } if (n < 3) { if (i > 0 && L[i].t - L[i - 1].t > .07) { const v = a.copy(L[i].p).sub(L[i - 1].p).divideScalar(L[i].t - L[i - 1].t).length(); if (v > best) { best = v; o.copy(a); } } if (i < 2) break; continue; }   // frames missing: distance over time
      mt /= n; b.divideScalar(n);
      let tt = 0; a.set(0, 0, 0); for (let k = i; k > i - n; k--) { const w = L[k].t - mt; tt += w * w; a.addScaledVector(c.copy(L[k].p).sub(b), w); } a.divideScalar(tt || 1); const v = a.length(); if (v > best) { best = v; o.copy(a); }
    }
    return best;
  }
  function drop(B, S, g, t, lost) {
    S.grips.splice(S.grips.indexOf(g), 1); g.s.holding = null; g.s.carry = 0; g.s.pinchOpen.t = g.s.gripOpen.t = -9;
    if (S.grips.length) { const k = S.grips[0]; endStretch(B, S, k.s.h); point(k, k.last); k.off.copy(B.pos).sub(k.last).clampLength(0, B.radius); k.q.copy(B.quat); frameOf(k.s.h, k.hq); k.sm.copy(k.hq); B.held.mode = k.mode; B.held.hands = [k.s.h]; return; }
    B.held = null; S.letGo = t; S.thrown = false; S.brief = t - g.at < .45; S.quiet = t + .45; S.poked.set(g.s.id, t + .4); const v = V(), sp = speedOf(g, t, v) * .86; v.multiplyScalar(.86); a.copy(B.pos).sub(ctx.camera?.position ?? a.set(0, 0, 0)).normalize(); const vz = v.dot(a), sure = Math.hypot(Math.sqrt(Math.max(0, sp * sp - vz * vz)), Math.max(0, Math.abs(vz) - F.depthDoubt));   // speed along the line of sight is mostly noise until it is large
    if (sure > F.throwAt && g.mode !== 'cup' && t - g.at > .1) S.thrown = true, emit('throw', B, { hand: g.s.h, vel: v, dir: v.clone().normalize(), amount: sp, angVel: V() });
    else if (g.mode === 'cup' && sp > 1 && v.y > .5) emit('throw', B, { hand: g.s.h, vel: v, dir: v.clone().normalize(), amount: sp, angVel: V() });
    else emit('release', B, { hand: g.s.h, vel: v, amount: sp, lost });
  }
  function endStretch(B, S, hand) { const x = B.stretch.amount; S.two = null; B.stretch.amount = 0; if (x > .12) emit('snap', B, { hand, amount: x }); }

  function holdBody(B, S, list, t, dt) {
    // begin
    for (const s of list) {
      if (S.grips.some(g => g.s === s)) continue; const w = S.palms ? null : wants(B, S, s, t), k = s.want?.body === B && s.want.mode === w ? s.want : null;
      if (!w) { if (s.want?.body === B) { s.want.miss = (s.want.miss ?? 0) + dt; if (s.want.miss > .04) s.want = null; } continue; }
      if (!k) { s.want = { body: B, mode: w, t }; continue; } k.miss = 0; if (S.grips.length && (w === 'cup' || S.grips[0].mode === 'cup')) continue;
      if (t - k.t >= (w === 'cup' ? F.cupDwell : F.dwell)) { s.want = null; take(B, S, s, w, t); }
    }
    // a big ball held between two flat hands
    if (!S.grips.length) { const f = facing(B, S, list);
      if (f && !S.palms) { S.palms = { t, f, on: false }; }
      if (S.palms) { const p = S.palms, live = f && f[0] === p.f[0] && f[1] === p.f[1]; p.bad = live ? 0 : (p.bad ?? 0) + dt; a.copy(p.f[0].h.palm.pos).add(p.f[1].h.palm.pos).multiplyScalar(.5);
        if (!p.on) { if (!live) S.palms = null; else if (t - p.t > .22) { p.on = true; p.off = B.pos.clone().sub(a).clampLength(0, B.radius * .5); B.held = { hands: p.f.map(s => s.h), mode: 'two', pos: B.pos.clone(), quat: null, since: t }; emit('hold', B, { hand: p.f[0].h, amount: 1, mode: 'two' }); } }
        else { const apart = p.f[0].h.palm.pos.distanceTo(p.f[1].h.palm.pos) > 2 * B.radius + .14, lostOne = p.f.some(s => !s.h.present); if (apart || lostOne || p.bad > .5) { S.palms = null; B.held = null; S.letGo = t; emit('release', B, { hand: p.f[0].h, vel: V(), amount: 0 }); } else B.held.pos.copy(a).add(p.off); } } }
    // keep or let go
    for (const g of [...S.grips]) {
      const s = g.s, h = s.h, here = h.present && list.includes(s) && s.seen === t;
      if (!here) { // vanished: wait for it, or find it under a new name
        const heir = list.find(k => !k.holding && t - k.born < .4 && point({ mode: g.mode, s: k }, a).distanceTo(b.copy(g.last).addScaledVector(g.lastV, Math.min(.15, g.gone))) < .1 && (g.mode === 'cup' || Math.max(k.h.pinch.strength, k.h.grip) > .4));
        if (heir) { s.holding = null; g.s = heir; heir.holding = B; g.gone = 0; frameOf(heir.h, g.hq); g.sm.copy(g.hq); g.q.copy(B.quat); point(g, g.last); g.off.copy(B.pos).sub(g.last).clampLength(0, B.radius + .02); }
        else { // or it comes back open, somewhere else: it was thrown while the camera could not follow
          const far = list.find(k => !k.holding && t - k.born < .12 && k.h.side === g.side && k.h.palm.pos.distanceTo(g.last) < .5 && Math.max(k.h.pinch.strength, k.h.grip) <= .4);
          if (far) { g.trail.push({ t, p: point({ mode: g.mode, s: far }, V()).add(far.h.palm.pos).multiplyScalar(.5) }); g.s.holding = null; g.s = far; drop(B, S, g, t); continue; }
          g.gone += dt; if (g.gone > (g.lastV.length() > .9 ? .09 : F.lost)) drop(B, S, g, t, true); }
        continue;
      }
      g.gone = 0; const P = h.palm; let bad; g.rush = Math.max((g.rush ?? 0) * Math.exp(-dt / .3), s.speed);
      const pin = h.pinch.firm ?? h.pinch.strength, firm = g.mode === 'pinch' ? Math.max(pin, h.grip) : g.mode === 'grab' ? h.grip : 1; if (firm > .7) g.loose = 0; else if (firm < .62) g.loose ||= t;
      if (g.mode === 'pinch') { { const o = h.pinch.gap ?? 0; g.open = o < g.open ? o : g.open + (o - g.open) * Math.min(1, dt / 2.5); } bad = pin < (S.two ? .3 : F.pinchOff) && (h.pinch.gap ?? 1) > g.open + .011 && h.grip < .72 || (g.rush > .7 && pin < .58 && h.grip < .6);   // fingers opening in a fast move: a throw, do not wait
        }
      else if (g.mode === 'grab') { g.tight = Math.max(h.grip, (g.tight ?? h.grip) * Math.exp(-dt / 5)); bad = h.grip < Math.max(F.gripOff, g.tight * F.gripEase) || (g.rush > .7 && h.grip < .5); }   // a resting hand stays half closed, so letting go is judged against how tight it was;
      else { a.copy(B.pos).sub(P.pos); bad = P.up < F.cupOff || P.vel.y < -F.cupDrop || a.length() > B.radius + .1; }      // a hand that closes around it goes on holding it
      g.bad = bad ? g.bad + dt : 0; point(g, a); if (!(h.lost > .045)) g.trail.push({ t, p: a.clone().add(P.pos).multiplyScalar(.5) }); while (g.trail.length > 1 && t - g.trail[0].t > .5) g.trail.shift();
      g.last.copy(a); g.lastV.copy(P.vel); const rising = s.speed > .5 && s.speed > (g.slow ?? 0) * 1.15; g.slow = (g.slow ?? s.speed) + (s.speed - (g.slow ?? s.speed)) * Math.min(1, dt / .05);
      const wait = g.rush > .7 && !S.two ? .03 : F.letGo; if (g.bad >= wait + (rising ? F.swing : 0)) drop(B, S, g, t);      // still speeding up: a throw in the making, let it reach its peak
    }
    if (!S.grips.length) { if (!S.palms) { B.stretch.amount = 0; S.two = null; } return; }
    if (S.grips.length >= 2) { // both hands: move by the middle, turn by the line between them, stretch by its length
      const [g, k] = S.grips; const p = point(g, V()), r = point(k, V()), line = b.copy(r).sub(p), len = Math.max(.01, line.length());
      if (!S.two) { S.two = { len, dir: line.clone().normalize(), q: B.quat.clone(), mid: p.clone().add(r).multiplyScalar(.5), amount: 0 }; S.two.off = B.pos.clone().sub(S.two.mid).clampLength(0, B.radius); B.held.mode = 'two'; }
      const W = S.two; line.divideScalar(len); q.setFromUnitVectors(W.dir, line); B.held.quat ??= new Quaternion(); B.held.quat.copy(q).multiply(W.q);
      B.held.hands = [g.s.h, k.s.h]; W.off.multiplyScalar(Math.exp(-3 * dt)); B.held.pos.copy(p).add(r).multiplyScalar(.5).add(W.off);
      const X = B.stretch, raw = (len - W.len) / (2 * B.radius), amt = raw > 0 ? Math.max(0, raw - .04) : 0; X.amount = amt; X.squeeze = Math.max(0, -raw); B.toLocal(p, X.a); B.toLocal(r, X.b); X.axis.copy(X.b).sub(X.a).normalize();
      if (amt > .1 && !W.told) { W.told = true; emit('stretch', B, { hand: g.s.h, amount: amt, dir: line.clone() }); }
      return;
    }
    const g = S.grips[0], H = B.held, h = g.s.h; if (S.two) endStretch(B, S, h);
    if (g.mode === 'cup') { g.off.y += (B.radius * .97 + .012 - g.off.y) * Math.min(1, 6 * dt); g.off.x *= Math.exp(-5 * dt); g.off.z *= Math.exp(-5 * dt); H.pos.copy(g.last).add(g.off); H.quat = null; }
    else { g.sm.slerp(frameOf(h, q2), 1 - Math.exp(-14 * dt)); q.copy(g.hq).invert().premultiply(g.sm); H.quat ??= new Quaternion(); H.quat.copy(q).multiply(g.q); a.copy(g.off).applyQuaternion(q);
      // the camera knows depth badly: what it put wrong at the moment of gripping fades, so the hologram ends up between thumb and fingers
      if (ctx.camera) { b.copy(g.last).sub(ctx.camera.position).normalize(); a.addScaledVector(b, -a.dot(b) * (1 - Math.exp(-2.5 * dt))); g.off.copy(a).applyQuaternion(q2.copy(q).invert()); }
      H.pos.copy(a).add(g.last); }
  }

  // ---- signs made with the whole hand ----------------------------------------------------------------------
  function signs(B, S, list, t, dt) {
    const home = ctx.host?.home?.(B, V()) ?? null, away = (home && home.distanceTo(B.pos) > .22) || B.free > 0;
    for (const s of list) {
      const h = s.h, P = h.palm; if (s.holding) { S.call.delete(s.id); continue; } a.copy(B.pos).sub(P.pos); const dist = a.length(); a.divideScalar(dist || 1);
      // call: an open palm, held still, turned up or shown to it or to the camera
      b.copy(ctx.camera?.position ?? b.set(0, 0, 0)).sub(P.pos).normalize(); const show = Math.max(P.normal.dot(a), P.normal.dot(b)), up = P.up > .6, high = s.lift > .03;
      const asks = !s.fold && !s.busy && P.open > .5 && s.drift < F.callStill && high && dist < 1.6 && !B.held && !B.calling5 && (away ? (up || show > .6 || (P.up > F.trayUp && P.open > .55 && !(t - s.odd < .4))) && dist > B.radius + .06 : up && s.drift < .1 && dist < .7 && dist > B.radius + .1 && P.open > .65);
      let k = S.call.get(s.id) ?? 0; k = asks ? k + dt : Math.max(0, k - dt * 3); S.call.set(s.id, k); if (k > (away ? F.callOpen : F.callHome)) { S.call.set(s.id, -1.2); emit('call', B, { hand: h, amount: 1 }); }
      // wave: a flat hand pushing the air through where it floats
      const v = P.vel, sp = s.speed; if (sp > F.waveSpeed && P.open > .4 && !list.some(k => k !== s && k.h.palm.open > .3 && k.speed > .25 && k.h.palm.vel.dot(v) < -.5 * k.speed * sp) && !B.held && !s.fold && !s.busy && !(t - s.odd < .4) && s.work < .4 && t - S.lastWave > .8 && t - s.born > .1) {
        const flat = Math.abs(v.dot(P.normal)) / sp, along = -clamp(-v.dot(d.copy(P.pos).sub(B.pos)) / (sp * sp), 0, .08); c.copy(P.pos).addScaledVector(v, -along).sub(B.pos);
        if (flat > .6 && c.length() < B.radius + .075) { S.lastWave = t; S.quiet = t + .8; emit('wave', B, { hand: h, vel: v.clone(), dir: v.clone().normalize(), amount: sp }); }
      }
    }
  }
  let clapAt = -9, wasApart = 9;
  function claps(list, t) {
    if (list.length < 2) { return; } const p = list[0].h.palm, k = list[1].h.palm; a.copy(k.pos).sub(p.pos); const l = a.length() || 1e-6; a.divideScalar(l); const close = p.vel.dot(a) - k.vel.dot(a);
    if (l > .1) wasApart = t; const flat = p.normal.dot(a) > .45 && k.normal.dot(a) < -.45 && p.open > .3 && k.open > .3;
    if (flat && close > F.clapSpeed && l - close * .045 < .035 && t - wasApart < .3 && t - clapAt > .35 && !list[0].holding && !list[1].holding) { clapAt = t; for (const S of bodies.values()) S.quiet = t + .8; c.copy(p.pos).add(k.pos).multiplyScalar(.5); for (const B of ctx.host.bodies) if (B.pos.distanceTo(c) < 1) emit('clap', B, { hand: list[0].h, amount: clamp(close / 3) }); }
  }

  // Hands folded or rubbed together belong to each other, not to a hologram; the tracker then loses one and guesses the other. Over when they part, or the one left has moved away.
  function folded(list, t, dt) {
    const [s, k] = list; if (s && k && !s.holding && !k.holding) { const p = s.h.palm.pos, o = k.h.palm.pos; a.copy(o).sub(p); const l = a.length(); b.copy(p).sub(ctx.camera?.position ?? b.set(0, 0, 0)).normalize(); const side = c.copy(a).addScaledVector(b, -a.dot(b)).length();
      s.by = side < .09 && l < .17 ? (s.by ?? 0) + dt : Math.max(0, (s.by ?? 0) - dt); if (s.by > .12) for (const x of [s, k]) (x.fold ??= V()).copy(x.h.palm.pos); if (side > .16) s.fold = k.fold = null; }
    for (const x of list) if (x.fold && x.fold.distanceTo(x.h.palm.pos) > .15) x.fold = null;
  }

  // Where hands are working: the palm stays, not open or turned up, while the fingers keep moving. It belongs to the place, not to one hand,
  // because the tracker drops, renames and doubles typing hands. Places are kept as seen by the camera (tangents), as wide as a hand looks there.
  const spots = [], seenAt = (p, o) => o.copy(p).applyMatrix4(ctx.camera.matrixWorldInverse);
  function working(list, t, dt) {
    if (!ctx.camera) return;
    for (const s of list) { const h = s.h, P = h.palm, k = 1 - Math.exp(-dt / .03); s.taps ??= [0, 0, 0, 0].map(() => ({ x: null, ext: 0, dir: 0 }));
      for (let i = 0; i < 4; i++) { const o = s.taps[i], j = 8 + i * 4; seenAt(h.joints[j], a); seenAt(h.joints[j - 3], b); const x = (a.y / -a.z - b.y / -b.z) * -b.z; o.x = o.x == null ? x : o.x + (x - o.x) * k; const e = o.x - o.ext;
        if (!o.dir) { if (Math.abs(e) > F.tapSize) { o.dir = Math.sign(e); o.ext = o.x; } } else if (e * o.dir > 0) o.ext = o.x; else if (-e * o.dir > F.tapSize) { o.dir = -o.dir; o.ext = o.x; s.tapAt = t; } }
      seenAt(P.pos, c); s.vx = c.x / -c.z; s.vy = c.y / -c.z; s.vz = -c.z; if (s.holding) continue;
      const busyLooking = s.drift < .22 && !s.point && P.up < .4 && P.open < .6 && t - (s.tapAt ?? -9) < .5;
      let z = null, d = 9; for (const q of spots) { const l = Math.hypot(q.x - s.vx, q.y - s.vy); if (l < q.r && l < d) { d = l; z = q; } }
      if (!z) { if (!busyLooking) continue; spots.push(z = { x: s.vx, y: s.vy, z: s.vz, r: 0, n: 0, seen: t, on: false }); }
      if (busyLooking) { const e = 1 - Math.exp(-dt / 1.2); z.x += (s.vx - z.x) * e; z.y += (s.vy - z.y) * e; z.z += (s.vz - z.z) * e; if (z.at !== t) { z.at = t; z.n = Math.min(F.workTime + 1.5, z.n + dt); } }
      z.r = clamp(.09 / z.z + .04, .12, .5); }
    for (let i = spots.length; i--;) { const z = spots[i]; if (z.at !== t) z.n -= dt * .35; if (z.n > F.workTime) z.on = true; else if (z.n < .4) z.on = false; if (z.n <= 0) spots.splice(i, 1); }
    for (const s of list) s.busy = s.h.busy = !s.holding && spots.some(q => q.on && Math.hypot(q.x - s.vx, q.y - s.vy) < q.r);
  }

  // A hologram does not sit on hands that are working: it slides to the nearest free place that keeps it whole in the picture, and comes back when they stop.
  const hm = V(), free = V();
  function makeRoom(B, S, t, dt) {
    if (!ctx.camera || !ctx.host?.home) return; const on = spots.filter(z => z.on); if (!on.length && !B.dodge) return;
    if (on.length && !(t - (S.roomAt ?? -9) < .25)) { S.roomAt = t; ctx.host.home(B, hm); seenAt(hm, hm); const Z = -hm.z, x = hm.x / Z, y = hm.y / Z, R = B.radius * 1.12 / Z, ty = Math.tan(ctx.camera.fov * Math.PI / 360) * .96, tx = ty * ctx.camera.aspect;
      const over = (px, py) => on.reduce((m, z) => Math.max(m, R + z.r - Math.hypot(px - z.x, py - z.y)), 0); let best = null, bc = 1e9;
      if (over(x, y) > .02) { const was = S.room; for (const z of on) for (let i = 0; i < 24; i++) { const w = i * Math.PI / 12, l = R + z.r + .01, px = z.x + Math.cos(w) * l, py = z.y + Math.sin(w) * l; if (Math.abs(px) + R > tx || Math.abs(py) + R > ty) continue;
          const cost = Math.hypot(px - x, py - y) + over(px, py) * 6 - Math.sin(w) * .06 + (was ? Math.hypot(px - was.x, py - was.y) * .6 : 0); if (cost < bc) { bc = cost; best = { x: px, y: py }; } } }
      S.room = best; S.roomTo = best ? (S.roomTo ?? V()).set((best.x - x) * Z, (best.y - y) * Z, 0).transformDirection(ctx.camera.matrixWorld).multiplyScalar(Math.hypot(best.x - x, best.y - y) * Z) : null; }
    if (!on.length) S.room = S.roomTo = null;
    B.dodge ??= V(); free.copy(S.roomTo ?? free.set(0, 0, 0)); B.dodge.lerp(free, 1 - Math.exp(-(S.roomTo ? 2.2 : .9) * dt)); if (!S.roomTo && B.dodge.length() < .001) B.dodge = null;
  }

  const live = [];
  const T = {
    feel: F, count: {}, ms: 0, hands, spots,
    update() {
      const t0 = performance.now(), t = ctx.t, dt = Math.max(1e-4, ctx.dt), all = ctx.host?.bodies ?? []; live.length = 0;
      const seen = (ctx.hands?.list ?? []).filter(h => h.present && h.confidence > .25); if (seen.length > 1) seen.sort((p, k) => k.age - p.age);
      seen.forEach((h, i) => { if (h.age > 1.2 || (i < 2 && !(i && seen[0].side === h.side))) live.push(readHand(h, t, dt)); });      // a third hand, or a second left one, is most often a ghost: it has to last
      for (const [k, s] of hands) if (t - s.seen > 1.5) hands.delete(k); folded(live, t, dt); working(live, t, dt);
      for (const B of all) { if (B.leaving) { B.touches.length = 0; B.held = null; continue; } const S = stateOf(B); makeRoom(B, S, t, dt); holdBody(B, S, live, t, dt); touchBody(B, S, live, t, dt); signs(B, S, live, t, dt); }
      claps(live, t);
      for (const [B, S] of bodies) if (!all.includes(B) || B.leaving) { for (const g of S.grips) g.s.holding = null; S.grips.length = 0; if (!all.includes(B)) bodies.delete(B); }
      T.ms = T.ms * .95 + (performance.now() - t0) * .05;
    },
    dispose() { hands.clear(); bodies.clear(); },
  };
  return T;
}
