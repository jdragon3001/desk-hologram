// The thread creature: about 800 field lines strung between hubs that never stop moving. One number, the length of the
// lines, turns it from a jellyfish of hair into a shell of glass dashes. This file is its mind; kit/threads.js is its body.
import * as THREE from 'three';
import { createThreads, fieldLines, MAX_BREAK, MAX_BURST, TRAIL } from '../kit/threads.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, damp = THREE.MathUtils.damp;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const HUBS = 5, R = .11;                                                     // hub slot 5 belongs to the finger
// Poses it passes through: [x, y, z, pull] per hub in ball radii. Every visit is turned, jittered and mixed, so none repeats.
const POSES = {
  jelly:  { len: 1.05, h: [[.05, .6, .45, 1.9], [-.55, -.75, .2, -.5], [.6, -.7, -.2, -.45], [-.3, .85, -.3, .35]] },
  burst:  { len: .95, h: [[-.1, .1, .75, 1.9], [.7, .5, -.4, -.3], [-.7, -.3, -.5, -.35], [.2, -.9, 0, -.3]] },
  two:    { len: 1.1, h: [[-.72, .5, .25, 1.9], [.72, -.35, .35, -.9]] },
  three:  { len: 1.1, h: [[-.6, .35, .55, .8], [.12, .22, .85, 2.1], [.55, -.72, .3, -.9], [.2, .5, -.8, -.3]] },
  fan:    { len: 1.15, h: [[-.62, -.3, .6, 2.4], [.9, .3, .1, -.5], [.5, -.65, .4, -.35]] },
  dome:   { len: 1, h: [[0, .92, 0, 1.2], [-.85, -.2, .3, -.6], [.85, -.25, .3, -.6], [0, -.3, .9, .5], [0, -.2, -.9, -.5]] },
  cage:   { len: 1.1, h: [[0, .85, .25, .7], [0, -.85, .3, -1.7], [.9, .1, 0, .3]] },
  heart:  { len: .9, h: [[-.5, .7, .35, .8], [.5, .7, .35, 1], [0, -.9, .25, -1.7]] },
  flat:   { len: .6, h: [[0, .05, .5, 1.6], [-.85, 0, .1, -.7], [.85, .1, .1, -.7], [0, 0, -.8, -.5]] },
};
const NAMES = Object.keys(POSES);

export default {
  id: 'thread', name: 'Thread creature', family: 'creature', blurb: 'A living ball of light threads. It leans toward your finger, and shivers when you poke it.', color: 0xffb8d8, radius: R, hover: .165, body: 'float',
  create(ctx, body) {
    let s0 = (body?.seed ?? 1) * 1e4 | 0; if (ctx.params?.has?.('t0')) s0 = +(ctx.params.get('seed') ?? 1) * 7919;
    const rnd = () => { s0 = s0 + 0x6D2B79F5 | 0; let t = Math.imul(s0 ^ s0 >>> 15, 1 | s0); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, r = (a, b) => a + (b - a) * rnd();
    const field = fieldLines({ radius: R, points: 40, loose: .03, stray: .09 }), U = field.uniforms;
    const th = createThreads({ count: 2400, points: 40, shape: field.shape, uniforms: U, dashLayers: 6, glows: 6, glass: 1, cover: 1, bold: 1, width: .00042, minPx: 1.05, dim: [.86, .46, .76], light: .23, dashLight: .46, depthR: R, back: .4, shutter: .6, inertia: .55 });

    const hubs = Array.from({ length: HUBS }, (_, i) => ({ p: V(r(-.6, .6), r(-.6, .6), r(-.6, .6)), v: V(), to: V(), w: 0, tw: 0, wv: 0, s: r(0, 99), kick: V() }));
    const pulses = [];                                                       // { t, depth, down, hold, up }
    const hist = new Float32Array(64), histT = new Float64Array(64).fill(-1e9); let hn = 0;
    let t = r(0, 500), poseT = 0, pose = null, last = '', pulseT = 1, turn = r(0, 6.28), taut = 0, tautV = 0, stretchK = 1, stretchV = 0, calm = 0, held = 0, bi = 0, bright = 1, fingerW = 0, forced = null, lockLen = null, wind = 0, sweepNow = V(), pinch = 0, skinTo = .7, squashTo = .86, kTo = 1, kIdle = 1, amtNow = 0, half = 0, halfTo = .6, halfT = 0; const side = V(.6, -.6, .5).normalize(), sideTo = side.clone(), axisTo = V(1, 0, 0);
    const finger = V(0, 1, 0), pinchP = V(), axis = V(1, 0, 0), lastVel = V(), acc = V(), a = V(), b = V(), c = V(), gust = V(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const motion = { acc: V(), vel: V(), spin: V() }, A = V(-R, 0, 0), B = V(R, 0, 0);
    for (let i = 0; i < MAX_BURST; i++) U.uBurst.value[i].w = 99;
    let still = 0, attn = 0, touchK = 0, ki = 0, hitT = -9, armed = true, lastHit = -1, jab = 0; const palm = V(), hitP = V();
    // A jab: the threads around the contact break, a dent, a ring of light, and the brightest knot under the finger. speed in m/s.
    function hit(p, speed) {
      const k = clamp((speed - .12) / .75, 0, 1); localR(p, hitP); const l = hitP.length(); if (l < .05) hitP.set(0, 0, 1); const deep = Math.min(l, 1);
      const again = t - hitT < .22 && lastHit >= 0, i = again ? lastHit : ki++ % MAX_BREAK, B = U.uBreak.value[i], S = U.uBreakS.value[i], reach = 2 * Math.sqrt(lerp(.2, .47, k));   // a cap of that share of the ball
      if (again && reach <= S.x + .02) return; if (!again) { a.copy(hitP).setLength(Math.max(deep, .82)); B.set(a.x, a.y, a.z, 0); th.ripple(p, .7 + .9 * k); }
      S.set(reach, .3 + .3 * k, 1.2 + 1.5 * k, 0); lastHit = i; hitT = t; finger.copy(hitP); touchK = fingerW = 1; poseT = Math.max(poseT, 1.1); pulses.length = 0;
      a.copy(hitP).normalize(); kickHubs(hitP, .25 + .7 * k); spray(b.copy(a).multiplyScalar(.9), a, 1.2 + 2.2 * k);
    }
    const emitters = [0, 1, 2].map(() => ({ pos: V(), color: new THREE.Color(1, .35, .56), power: 0, radius: .06 }));

    function take(name) {
      if (!name) do name = NAMES[rnd() * NAMES.length | 0]; while (name === last); last = name; pose = POSES[name]; turn += forced ? 0 : r(-2.6, 2.6);
      const flip = !forced && rnd() < .25 ? -1 : 1, tilt = forced ? 0 : r(-.35, .35), order = [0, 1, 2, 3, 4]; if (!forced) order.sort(() => rnd() - .5);
      q.setFromEuler(e.set(tilt, forced ? 0 : turn, tilt * .7));
      order.forEach((hi, i) => { const h = hubs[hi], d = pose.h[i]; if (d) { h.to.set(d[0], d[1] * flip, d[2]).applyQuaternion(q); if (!forced) h.to.add(a.set(r(-.18, .18), r(-.18, .18), r(-.18, .18))); if (h.to.length() > .96) h.to.setLength(.96); h.tw = d[3] * (forced ? 1 : r(.75, 1.2)); if (Math.abs(h.w) < .05) h.p.copy(h.to); } else h.tw = 0; });
    }
    function pulse(depth, from, hold = .06, delay = 0, fast = 0) { pulses.push({ t: t + delay, depth, down: fast ? .06 : r(.13, .19), hold, up: fast ? .2 : r(.18, .3) }); if (pulses.length > 8) pulses.shift(); sweepNow.copy(from ?? hubs[rnd() * HUBS | 0].p); if (!delay) U.uSweep.value.set(sweepNow.x, sweepNow.y, sweepNow.z, fast || r(.07, .15)); }
    function spray(p, d, speed) { const i = bi++ % MAX_BURST; U.uBurst.value[i].set(p.x, p.y, p.z, 0); U.uBurstD.value[i].set(d.x, d.y, d.z, speed); }
    const localR = (p, o) => o.copy(p).divideScalar(R);
    const kickHubs = (from, k) => { for (const h of hubs) { c.copy(h.p).sub(from); const d = c.length() + .15; h.v.addScaledVector(c.divideScalar(d), k / (.35 + d)); } };

    function update(ctx, body) {
      const dt = Math.min(ctx.dt || 1 / 60, 1 / 20), m = body.mood, hub = ctx.host?.focus === body, nrg = body.energy; t += dt;
      const asleep = m.asleep, excite = (1 - still) * (1 - .6 * attn) * clamp(m.playful * .7 + m.startled * .6 + (ctx.audio.on ? ctx.audio.level * .6 : 0), 0, 1.2);
      const cup = body.held?.mode === 'cup'; calm = damp(calm, cup ? 1 : 0, cup ? 2.5 : 1.5, dt); held = damp(held, body.held && !cup ? 1 : 0, 9, dt);
      // a palm turned up below it is a cup even before the hold is sure: no beads, no jabs, the knot low by the palm
      let bowl = null; if (cup) bowl = body.held.hands?.[0] ?? null; else if (!body.held) for (const x of body.touches) { const P = x.hand?.palm; if (P && !x.justEnded && x.depth > -.045 && P.up > .5 && P.pos.y < body.pos.y - R * .5 && Math.hypot(P.pos.x - body.pos.x, P.pos.z - body.pos.z) < R) { bowl = x.hand; break; } }
      still = damp(still, bowl ? 1 : 0, bowl ? 14 : 2.5, dt); if (bowl?.palm) body.toLocal(bowl.palm.pos, palm); U.uStill.value = still;
      const quiet = Math.max(asleep, calm * .85, still * .8);

      // ---- where the hubs want to be
      if (!forced) { poseT -= dt * (.45 + nrg * .9) * (1 - quiet * .75); if (poseT <= 0) { take(); poseT = r(.75, 1.75); skinTo = r(.15, 1); squashTo = r(.58, 1); kTo = r(.72, 1.38); if (amtNow < .01) axisTo.set(r(-1, 1), r(-1, 1), r(-1, 1)).normalize(); } }
      let near = null, best = 0; for (const x of body.touches) { if (x.justEnded) continue; const n = (x.depth > 0 ? 1 : x.near ?? 0) * (x.finger === 1 || x.finger == null ? 1 : .7); if (n > best) { best = n; near = x; } }
      if (still > .3 && bowl) { a.copy(palm).divideScalar(R).clampLength(0, .86); finger.lerp(a, 1 - Math.exp(-14 * dt)); } else if (near) { localR(near.p, a); finger.lerp(a, 1 - Math.exp(-(near.depth > 0 ? 45 : 22) * dt)); }
      const touching = near && near.depth > 0 ? 1 : 0;
      if (near && !body.held && !bowl && !body.stretch?.amount) { const v = near.v, sp = v?.length?.() ?? 0, l = near.p.length() || 1e-6, into = v ? -v.dot(near.p) / l : 0, go = near.depth > R * .35 ? Math.max(into, sp * .8) : into;   // the hand may stay inside between two jabs, so speed decides, not the surface
        jab = Math.max(jab * Math.exp(-7 * dt), into, sp * .6);                // a finger already slows down as it lands: its best speed just before counts
        if (near.justBegan && t - hitT > .3) hit(near.p, Math.max(jab, .1)); else if (near.depth > -.004 && go > .24 && (armed && t - hitT > .3 || t - hitT < .2)) { hit(near.p, go); armed = false; } if (go < .12) armed = true; }
      touchK = damp(touchK, touching || bowl ? 1 : 0, touching || bowl ? 20 : t - hitT < .5 ? .8 : 2.5, dt); attn = Math.max(touchK, damp(attn, 0, 1.2, dt));
      fingerW = damp(fingerW, touching || bowl ? 1 : near ? best * .4 : 0, touching || bowl ? 25 : near ? 9 : t - hitT < .5 ? .8 : 3, dt);
      const slow = 1 - quiet * .8, speed = .55 + excite * .9, k = 42 * (1 + excite), dmp = 6.2;
      for (const h of hubs) {
        const s = h.s, w = t * speed * slow; a.set(Math.sin(w * 1.31 + s) + .6 * Math.sin(w * 2.17 + s * 3.1), Math.sin(w * 1.13 + s * 1.7) + .6 * Math.sin(w * 2.41 + s * 2.3), Math.sin(w * 1.47 + s * .6) + .6 * Math.sin(w * 1.93 + s * 4.7)).multiplyScalar(forced ? .02 : .13 + .06 * excite).add(h.to);
        if (quiet > .01) { a.y = lerp(a.y, a.y * .55 - .18, quiet); a.y = lerp(a.y, a.y * .6 - .3, still); }
        if (fingerW > .02 && !touching && !bowl) { b.copy(finger).normalize().multiplyScalar(.9); const d = b.distanceTo(a); a.lerp(b, .42 * fingerW * m.curious * Math.exp(-d * 1.1)); }   // it comes to look
        if (a.length() > .98) a.setLength(.98);
        h.v.addScaledVector(b.copy(a).sub(h.p), k * dt).multiplyScalar(Math.exp(-dmp * dt)); h.p.addScaledVector(h.v, dt); const l = h.p.length(); if (l > 1.05) { h.p.multiplyScalar(1.05 / l); h.v.multiplyScalar(.6); }
        h.w = damp(h.w, h.tw, 3.2, dt);
      }
      // ---- length of the lines: long hair <-> glass dashes
      if (!forced) { pulseT -= dt * (1 - quiet * .8); if (pulseT <= 0) {
        const big = rnd() < .07 + .16 * excite, depth = big ? 1 : r(.15, .5) + excite * r(.1, .4); if (quiet < .6 && attn < .25) { const h = hubs[rnd() * HUBS | 0]; pulse(Math.min(depth, 1), h.p, big ? r(.08, .3) : r(0, .08)); if (rnd() < .5 + excite) { spray(h.p, a.copy(h.p).add(b.set(r(-.4, .4), r(-.1, .5), r(-.4, .4))).normalize(), r(1, 2.2) + excite); } if (rnd() < .4) h.v.add(a.set(r(-1, 1), r(-1, 1), r(-1, 1)).multiplyScalar(1.6)); }
        pulseT = lerp(r(.5, 2.1), r(.18, .7), clamp(excite, 0, 1)); } }
      let cut = 0; for (let i = pulses.length - 1; i >= 0; i--) { const p = pulses[i], x = t - p.t; if (x < 0) continue; if (x > p.down + p.hold + p.up) { pulses.splice(i, 1); continue; } const v = x < p.down ? smooth(x / p.down) : x < p.down + p.hold ? 1 : 1 - smooth((x - p.down - p.hold) / p.up); cut = Math.max(cut, v * p.depth); }
      cut *= (1 - held * .75) * (1 - still) * (1 - attn);                                                 // in a hand it keeps its hair: grip, throw and idle cuts would add up to bare beads
      const breath = Math.sin(t * .9) * .05 + quiet * Math.sin(t * 1.55) * .12, L = lockLen ?? clamp((pose?.len ?? 1) * (1 + breath) * (1 - held * .06) - cut * 1.12 * (pose?.len ?? 1) - excite * .12 - asleep * .15, 0, 1.25);
      hist[hn % 64] = L; histT[hn % 64] = t; hn++;
      for (let i = 0, j = hn - 1; i < TRAIL; i++) { const want = t - i / 40; while (j > 0 && j > hn - 60 && histT[j % 64] > want) j--; const n = Math.min(j + 1, hn - 1), ta = histT[j % 64], tb = histT[n % 64]; U.uLen.value[i] = tb > ta && want >= ta ? lerp(hist[j % 64], hist[n % 64], clamp((want - ta) / (tb - ta), 0, 1)) : hist[j % 64]; }

      // ---- one side is often dashes while the rest is hair; the side wanders
      halfT -= dt * slow; if (halfT <= 0) { halfT = r(1.2, 3.2); halfTo = rnd() < .3 ? 0 : r(.7, 1.05); sideTo.copy(hubs[rnd() * HUBS | 0].p).add(b.set(r(-.5, .5), r(-.6, .3), r(-.3, .6))).normalize(); }
      half = damp(half, forced ? 0 : halfTo * (1 - quiet * .7) * (1 - attn) * (1 - still), attn > .3 || bowl ? 9 : 2.6, dt); side.lerp(sideTo, 1 - Math.exp(-1.6 * dt)).normalize(); U.uHalf.value.set(side.x, side.y, side.z, half);
      // ---- write the field
      const fk = Math.max(touchK, fingerW * .55) * (1 - taut) * (1 - held * .5);            // the finger owns the knot
      for (let i = 0; i < HUBS; i++) { const h = hubs[i]; U.uHub.value[i].set(h.p.x, h.p.y, h.p.z, h.w * (1 - held * .3) * (1 - .72 * fk)); }
      const fl = Math.max(finger.length(), 1e-3); a.copy(finger).multiplyScalar(Math.min(1, 1.12 / fl)); U.uHub.value[5].set(a.x, a.y, a.z, fingerW > .02 ? -(1.15 * fingerW + 1.5 * fk) : 0);
      U.uClock.value = t; U.uSkin.value = damp(U.uSkin.value, skinTo, 1.5, dt); { const f = dt * (.26 + .5 * excite + cut * .5) * slow; U.uFlow.value += f; th.style.uRush.value = f; let top = 0; for (const h of hubs) if (Math.abs(h.w) > Math.abs(top)) top = h.w; U.uDom.value = Math.sign(top) || 1; } U.uCarry.value = clamp(.19 + .3 * excite + cut * .5 - quiet * .1 - held * .16 - attn * .12, .03, .8); U.uFuzz.value = .05 + .12 * m.startled * (1 - still);
      U.uSquash.value = damp(U.uSquash.value, lerp(squashTo, .72, quiet) * (1 + still * .07 * Math.sin(t * 1.5)), 3.2, dt);
      if (near) pinchP.lerp(near.p, pinch < .05 ? 1 : 1 - Math.exp(-25 * dt)); pinch = damp(pinch, near ? clamp(best * .1 + touching * .9, 0, 1) * (1 - calm) * (1 - still) * .8 : 0, near ? 12 : 3, dt); U.uPinch.value.set(pinchP.x, pinchP.y, pinchP.z, pinch);

      // ---- pulled between two hands, then let go
      const st = body.stretch, amt = clamp(st?.amount ?? 0, 0, 1); amtNow = Math.max(amt, taut, Math.abs(stretchV) > 1.5 ? 1 : 0); kIdle = damp(kIdle, amtNow > .01 || forced ? 1 : lerp(kTo, 1, Math.max(quiet, held)), 2.6, dt); if (amtNow < .01) axis.lerp(axisTo, 1 - Math.exp(-2 * dt)).normalize(); if (amt > .01) { A.lerp(st.a, 1 - Math.exp(-30 * dt)); B.lerp(st.b, 1 - Math.exp(-30 * dt)); axis.copy(B).sub(A).normalize(); }
      const wantT = smooth(amt * 1.6); if (wantT > taut) { taut = damp(taut, wantT, 14, dt); } else taut = damp(taut, wantT, amt > .01 ? 14 : 24, dt); U.uTaut.value = taut; U.uA.value.copy(A); U.uB.value.copy(B);
      stretchV += (-(stretchK - 1) * 420 - stretchV * 5.5) * dt; stretchK = clamp(stretchK + stretchV * dt, .55, 1.7); U.uPull.value.set(axis.x, axis.y, axis.z, stretchK * kIdle * (1 - held * .12));

      // ---- how the whole body moves, seen from inside
      acc.copy(body.vel).sub(lastVel).divideScalar(dt).clampLength(0, 22); lastVel.copy(body.vel); motion.acc.lerp(body.dirToLocal(acc, a), 1 - Math.exp(-30 * dt)); body.dirToLocal(body.vel, motion.vel); motion.vel.add(gust); gust.multiplyScalar(Math.exp(-4 * dt)); body.dirToLocal(body.angVel, motion.spin);
      const sp = body.vel.length(); wind += sp * dt; if (sp > .5 && wind > .09 && still < .3) { wind = 0; body.dirToLocal(body.vel, a).normalize().negate(); spray(b.copy(a).multiplyScalar(.7).add(c.set(r(-.4, .4), r(-.4, .4), r(-.4, .4))), a, sp / R * .35); }
      for (let i = 0; i < MAX_BURST; i++) U.uBurst.value[i].w += dt; for (let i = 0; i < MAX_BREAK; i++) { const B = U.uBreak.value[i], S = U.uBreakS.value[i]; if (S.x > 0) { B.w += dt; if (B.w > 1.7) S.x = 0; } }

      // ---- light
      bright = damp(bright, (1 + .35 * m.startled + .2 * m.playful + (ctx.audio.on ? ctx.audio.level * .5 : 0)) * (1 - .55 * asleep) * (1 - .12 * calm) * (1 + still * .1 * Math.sin(t * 1.5)) * (ctx.settings.light ?? 1), 5, dt);
      th.style.uLight.value = .23 * bright * (1 + taut * .5); th.style.uDashLight.value = .46 * bright;
      let peak = .05; for (const u of U.uHub.value) peak = Math.max(peak, Math.abs(u.w)); for (let i = 0; i < 6; i++) { const u = U.uHub.value[i], g = th.glow[i], y = Math.pow(Math.abs(u.w) / peak, 2.2) * 1.5 * Math.min(1, peak) * (i === 5 ? 1.25 + 1.1 * Math.exp(-Math.max(0, t - hitT) * 2.5) : smooth(L * 1.6)) * (1 - taut); const k = U.uPull.value.w, s = 1 / Math.sqrt(Math.max(k, .2)); c.set(u.x, u.y * U.uSquash.value, u.z); const al = c.dot(axis); c.addScaledVector(axis, -al).multiplyScalar(s).addScaledVector(axis, al * k).multiplyScalar(R); g.set(c.x, c.y, c.z, y * .55 * bright); }   // the knot's glow sits where the threads meet, stretched body and all
      if (taut > .02) { th.glow[0].set(A.x, A.y, A.z, taut * bright * .9); th.glow[1].set(B.x, B.y, B.z, taut * bright * .9); }
      const order = [0, 1, 2, 3, 4].sort((x, y) => th.glow[y].w - th.glow[x].w); for (let i = 0; i < 3; i++) { const g = th.glow[order[i]], em = emitters[i]; em.pos.lerp(a.set(g.x, g.y, g.z), 1 - Math.exp(-10 * dt)); em.power = damp(em.power, bright * (.16 + g.w * .45), 10, dt); }

      th.touches(body.touches, dt); th.backdrop(ctx.renderer, ctx.frame?.tex, dt); th.update(ctx.renderer, dt, motion);
    }
    return {
      object: th.object, emitters, update, threads: th,
      poke(x) { hit(x?.p ?? a.set(0, 0, R).clone(), Math.max(x?.speed ?? x?.v?.length?.() ?? .3, .15)); },
      hold() { if (body.held?.mode !== 'cup') pulse(.35, null, .1); }, release() { th.ripple(a.set(0, 0, 0), .7); stretchV += 3; },
      stretch() {}, snap() { stretchV += 5; stretchK = 1.22; th.ripple(a.copy(A).add(B).multiplyScalar(.5), .9); pulse(.9, V(), .05, .12); spray(localR(A, b), a.copy(A).normalize(), 2); spray(localR(B, b), a.copy(B).normalize(), 2); poseT = .2; },
      throw(v) { pulse(.3, null, .05); spray(a.set(0, 0, 0), body.dirToLocal(v, V()).normalize().negate(), 3); },
      wave(d) { body.dirToLocal(d, a).normalize(); gust.addScaledVector(a, -1.6); pulse(.5, a.clone().negate(), .05); spray(a.clone().multiplyScalar(-.6), a, 3); },
      call() { pulse(.4, null); }, clap() { th.ripple(a.set(0, 0, 0), 1.3); pulse(1, V(), .22); for (let i = 0; i < 3; i++) { a.set(r(-1, 1), r(-1, 1), r(-1, 1)).normalize(); spray(b.copy(a).multiplyScalar(.6), a, 2.6); } },
      bounce(h) { th.ripple(a.set(0, -R * .8, 0), clamp(h, .3, 1.2)); pulse(.5, V(0, -1, 0)); stretchV -= h * 4; axis.set(0, 1, 0); }, beat(x) { if (pulses.length < 2) pulse(.35 + .4 * x, null, 0); },
      /** For film and tests: hold one pose (see POSES) and one line length; show() with nothing sets it free. */
      show(name, len = null) { forced = name ?? null; lockLen = len; if (name) { take(name); for (const h of hubs) { h.p.copy(h.to); h.v.set(0, 0, 0); h.w = h.tw; } hn = 0; histT.fill(-1e9); } },
      dispose() { th.dispose(); },
    };
  },
};
