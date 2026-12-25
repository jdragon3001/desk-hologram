// Bodies: where each hologram is, how it moves as a whole, what mood it is in. Holograms only draw themselves.
import * as THREE from 'three';
import { get } from './registry.js';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp;
const _h = V(), _h2 = V(), _a = V(), _b = V(), _c = V(), _q = Q(), _q2 = Q(), _m = new THREE.Matrix4();
const noise = (s, t) => Math.sin(t * .53 + s * 7.1) * .5 + Math.sin(t * .31 + s * 13.7) * .3 + Math.sin(t * .97 + s * 3.3) * .2;
let nid = 1;
export function createHost(ctx) {
  const host = { bodies: [], kinds: {}, looks: null, motions: null, lastActive: 0 }; // import track fills kinds / looks / motions
  const call = (b, n, ...a) => { try { b.inst?.[n]?.(...a); } catch (e) { report(b, n, e); } };
  const seen = new Set(), report = (b, n, e) => { const k = b.type + n + e.message; if (!seen.has(k)) { seen.add(k); console.error('hologram', b.type, n, e); ctx.errors.push(`${b.type}.${n}: ${e.stack || e}`); } };
    // you are in the picture: it floats beside your head, on the side with more room, whole
  function beside(b, head, out) {
    const c = ctx.camera, r = b.radius * 1.12, z = ctx.person.z + .02, ty = Math.tan(c.fov * Math.PI / 360) * .95, tx = ty * c.aspect; _h.copy(head).applyMatrix4(c.matrixWorldInverse);
    if (!b.side || Math.abs(_h.x) > .12 && Math.sign(_h.x) === b.side) b.side = _h.x > 0 ? -1 : 1;      // a head that sways does not send it back and forth
    out.set(clamp(_h.x + b.side * (.17 + r), -tx * z + r, tx * z - r), clamp(_h.y + .02, -ty * z + r, ty * z - r), -z).applyMatrix4(c.matrixWorld); if (b.slot) out.add(b.slot); return out;
  }
  // Nothing goes through you. Where it meets your outline it passes behind you, or in front when it was clearly nearer than you are.
  const share = (x, y, r) => Math.max(ctx.person.at(x, y), ctx.person.at(x - r, y), ctx.person.at(x + r, y), ctx.person.at(x, y - r), ctx.person.at(x, y + r));
  function pass(b, p, dt) {
    if (!ctx.person?.here) { b.over = 0; return p; } const c = ctx.camera, ty = Math.tan(c.fov * Math.PI / 360); _h.copy(p).applyMatrix4(c.matrixWorldInverse); const z = Math.max(.05, -_h.z), u = _h.x / z / ty / c.aspect * .5 + .5, v = _h.y / z / ty * .5 + .5;
    const on = share(u, v, b.radius / z / ty * .4), Z = ctx.person.z, r = b.radius; b.over = damp(b.over ?? 0, on > .4 ? 1 : 0, 9, dt);
    if (on < .1 && b.over < .1) b.behind = z > Z - .1; else if (z > Z + .02) b.behind = true; else if (z < Z - .18) b.behind = false; if (b.behind == null) b.behind = true;
    if (b.over < .02) return p; const wall = ctx.room?.raycast?.(clamp(u, 0, 1), 1 - clamp(v, 0, 1)), far = wall ? Math.max(Z + .16, -wall.point.applyMatrix4(c.matrixWorldInverse).z - r * .6) : 9;
    const want = b.behind ? Math.min(Math.max(z, Z + .1 + r), far) : Math.min(z, Math.max(.2, Z - .1 - r)); return p.copy(_h.multiplyScalar(1 + (want / z - 1) * b.over)).applyMatrix4(c.matrixWorld);
  }
  // round your head: higher behind you, lower in front, so it never covers your face
  function orbit(b, out) {
    const c = ctx.camera, r = .24 + b.radius, a = b.turn += ctx.dt * .7; _h.copy(ctx.person.head).applyMatrix4(c.matrixWorldInverse); const s = Math.sin(a), k = Math.cos(a);      // k > 0: behind
    const z = ctx.person.z + k * (k > 0 ? r : Math.min(r, ctx.person.z * .24)), ty = Math.tan(c.fov * Math.PI / 360) * z, tx = Math.max(0, ty * c.aspect - b.radius * 1.1);      // it stays in the picture all the way round
    return out.set(clamp(_h.x + s * r * 1.15, -tx, tx), Math.max(_h.y + (k > 0 ? .05 : .2) * k + .01, b.radius * .9 - ty), -z).applyMatrix4(c.matrixWorld);
  }
  const inside = (b, p) => { const c = ctx.camera, r = b.radius * .7; _h.copy(p).applyMatrix4(c.matrixWorldInverse); const z = clamp(-_h.z, .2, 3), ty = Math.tan(c.fov * Math.PI / 360) * z, tx = ty * c.aspect; return p.set(clamp(_h.x, r - tx, tx - r), clamp(_h.y, r - ty, ty - r), -z).applyMatrix4(c.matrixWorld); };
  host.orbit = (b, on = !b.laps) => { if (on && !ctx.person?.here) return false; if (on) { const c = ctx.camera; _h.copy(b.pos).applyMatrix4(c.matrixWorldInverse); _h2.copy(ctx.person.head ?? b.pos).applyMatrix4(c.matrixWorldInverse); b.turn = Math.atan2(_h.x - _h2.x, _h2.z - _h.z); b.laps = Infinity; } else b.laps = 0; return !!on; };
  /** nearer (< 1) or further along the line you look down; it stays there */
  host.push = (b, k) => { const c = ctx.camera; _h.copy(b.held?.pos ?? b.home ?? b.pos).applyMatrix4(c.matrixWorldInverse); const z = clamp(-_h.z * k, .22, 2.6); _h.multiplyScalar(z / -_h.z); const p = _h.applyMatrix4(c.matrixWorld); if (b.held) b.held.pos.copy(p); else { b.laps = 0; b.home = (b.home ?? V()).copy(p); } };
  host.home = (b, out, dodge) => {
    const you = !b.home && ctx.person?.here && ctx.person.head; if (you) return beside(b, you, out);
    if (!b.home && ctx.person && !ctx.stage && ctx.person.resultId == null && ctx.person.state !== 'failed') { const c = ctx.camera, t = Math.tan(c.fov * Math.PI / 360) * .6; return out.set(t * c.aspect * .56, t * .15, -.6).applyMatrix4(c.matrixWorld); }      // it does not know yet where you are: not in your face
    const s = ctx.room?.spot, desk = ctx.room?.desk; out.copy(b.home ?? s?.pos ?? _a.set(0, -.05, -.65));
    if (!b.home && s?.mode === 'desk' && desk) out.y = desk.y + b.hover * b.scale;
    if (b.slot) out.add(b.slot); if (dodge && b.dodge) out.add(b.dodge); // makes room for busy hands (set by touch), before the picture's edge and the face are kept clear
    // stay whole inside the picture: lower it first (never into the desk), then further away
    if (!b.home) { const c = ctx.camera, r = b.radius * 1.12, ty = Math.tan(c.fov * Math.PI / 360) * .95, low = desk ? desk.y + b.radius * .9 : -9; for (let i = 0; i < 3; i++) { _h.copy(out).applyMatrix4(c.matrixWorldInverse); const over = _h.y + r - ty * -_h.z; if (over <= 0) break; const drop = Math.min(over, Math.max(0, out.y - low)); out.y -= drop; if (drop < over - 1e-4) { _h2.copy(out).sub(c.position); _h2.y = 0; out.addScaledVector(_h2.normalize(), Math.min(.12, (over - drop) / ty)); } } }
    return out;
  };
  host.setKind = (b, id) => { if (!host.kinds[id] || b.bodyKind === id) return; b.kindState?.dispose?.(); b.kindState = null; b.bodyKind = id; b.vel.set(0, 0, 0); b.free = 0; };
  /** put a body somewhere: 'desk' (over the table), 'air' (in front of you), 'palm' (comes to your open hand) */
  host.place = (b, mode) => { b.place = mode; b.free = 0; if (mode === 'air') { b.home = V().set(0, -.02, -.55).applyMatrix4(ctx.camera.matrixWorld); } else b.home = null; if (mode === 'palm') { const h = ctx.hands?.list?.find(h => h.present && !h.mouse); if (h) b.calling = { hand: h, t: 6 }; } };
  /** bring it home, whatever it is made of: heavy things are lifted back over the desk, floating ones drift */
  const off = (p, r = 0) => { const c = ctx.camera; _h.copy(p).applyMatrix4(c.matrixWorldInverse); const z = -_h.z, ty = Math.tan(c.fov * Math.PI / 360); return z < .05 || Math.abs(_h.x) + r * .8 > z * ty * c.aspect || Math.abs(_h.y) + r * .8 > z * ty; }; // cut off by the picture's edge
  host.offPicture = off; host.recall = b => { b.home = null; b.laps = 0; b.was = false; b.free = 0; b.vel.set(0, 0, 0); b.angVel.set(0, 0, 0); b.calling = null; b.away = 0; if (b.bodyKind === 'float') return; b.kindState?.dispose?.(); b.kindState = null; host.home(b, b.pos); b.quat.identity(); b.appear = .25; };
  host.add = async (id, opt = {}) => {
    const def = await get(id);
    const b = { id: nid++, type: id, def, seed: Math.random() * 100, pos: V(), quat: Q(), vel: V(), angVel: V(), scale: opt.scale ?? 1, baseRadius: def.radius ?? .1, hover: opt.hover ?? def.hover ?? .16,
      mood: { idle: 1, curious: 0, startled: 0, playful: 0, asleep: 0 }, energy: .5, attention: null, touches: [], held: null, stretch: { amount: 0, a: V(), b: V(), axis: V().set(1, 0, 0) },
      look: opt.look ?? 'own', bodyKind: opt.bodyKind ?? def.body ?? 'float', motion: opt.motion ?? 'own', home: opt.home ?? null, slot: opt.slot ?? null, age: 0, appear: 0, free: 0, calm: 0, leaving: false,
      get radius() { return this.baseRadius * this.scale; },
      toLocal(v, o = V()) { return o.copy(v).sub(this.pos).applyQuaternion(_q.copy(this.quat).invert()).divideScalar(this.scale); },
      toWorld(v, o = V()) { return o.copy(v).multiplyScalar(this.scale).applyQuaternion(this.quat).add(this.pos); },
      dirToLocal(v, o = V()) { return o.copy(v).applyQuaternion(_q.copy(this.quat).invert()); } };
    host.home(b, b.pos); if (opt.pos) b.pos.copy(opt.pos);
    b.group = new THREE.Group(); b.inst = await def.create(ctx, b); b.group.add(b.inst.object);
    // shaders compile off to the side first, so the picture never freezes while a new one arrives
    if (host.bodies.length) await Promise.race([ctx.renderer.compileAsync(b.group, ctx.camera, ctx.scene).catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
    ctx.scene.add(b.group); b.emitters = b.inst.emitters ?? [];
    host.bodies.push(b); ctx.bus.emit('body-added', b); ctx.sound?.play?.('appear', { pos: b.pos, id }); return b;
  };
  host.remove = (b, now) => { if (now) { drop(b); } else b.leaving = true; };
  const drop = b => { const i = host.bodies.indexOf(b); if (i < 0) return; host.bodies.splice(i, 1); b.kindState?.dispose?.(); ctx.scene.remove(b.group); call(b, 'dispose'); ctx.bus.emit('body-removed', b); };
  host.start = async id => { let b; try { b = await host.add(id); } catch (e) { console.error(e); ctx.errors.push(`start ${id}: ${e.message}`); b = await host.add('thread'); } host.focus = b; return b; };
  // swap the hologram in place: the old one shrinks away while the new one arrives
  let swapping = 0;
  host.swap = async (id, opt = {}) => { const my = ++swapping, old = host.focus, b = await host.add(id, { slot: old?.slot, home: old?.home, ...opt, pos: old?.pos.clone() }); if (my !== swapping) { host.remove(b, true); return host.focus; } if (old) host.remove(old); host.focus = b; if (!/^file-/.test(id)) { ctx.settings.holo = id; ctx.saveSettings(); } ctx.bus.emit('swapped', b); return b; };
  // events from the touch engine: ctx.bus.emit('touch', {type, body, ...})
  ctx.bus.on('touch', e => {
    const b = e.body; host.lastActive = ctx.t; if (!b) return; const m = b.mood; b.calm = 0;
    if (e.type === 'poke') { const s = clamp((e.touch?.speed ?? e.touch?.v?.length?.() ?? .3) / .8, .15, 1); if (b.bodyKind === 'float' && e.touch) { _a.copy(e.touch.p); if (_a.lengthSq() > 1e-8) b.vel.addScaledVector(_a.normalize().applyQuaternion(b.quat), -.22 * s); } m.startled = Math.max(m.startled, s); m.playful = Math.min(1, m.playful + .25); call(b, 'poke', e.touch); }
    else if (e.type === 'throw') { b.vel.copy(e.vel).clampLength(0, 4); b.free = 2.6; b.held = null; b.was = false; m.playful = 1; call(b, 'throw', b.vel); }
    else if (e.type === 'call') { b.calling = { hand: e.hand, t: 2.5 }; b.free = 0; m.curious = 1; call(b, 'call'); }
    else if (e.type === 'wave') { _a.copy(e.dir).setLength(1.1); b.vel.add(_a); b.free = 1.2; m.startled = .6; call(b, 'wave', e.dir); }
    else if (e.type === 'spin') { b.angVel.add(e.angVel); call(b, 'spin', e.angVel); }
    else if (e.type === 'release') { m.playful = Math.max(m.playful, .5); call(b, 'release'); }
    else if (e.type === 'clap') { m.startled = 1; call(b, 'clap'); }
    else call(b, e.type, e.amount ?? e.touch ?? e);
  });
  function moods(b, dt) {
    const m = b.mood, near = b.touches.reduce((s, t) => Math.max(s, t.near ?? 0), 0), quiet = ctx.t - host.lastActive;
    m.startled = damp(m.startled, 0, 2.2, dt); m.playful = damp(m.playful, b.held || b.stretch.amount > .05 ? .8 : 0, b.held ? 2 : .25, dt);
    m.curious = damp(m.curious, near > .02 || b.calling ? 1 : 0, 3, dt); m.asleep = damp(m.asleep, quiet > 75 && !near ? 1 : 0, near ? 6 : .5, dt);
    m.idle = clamp(1 - Math.max(m.startled, m.playful, m.curious, m.asleep), 0, 1);
    b.energy = damp(b.energy, clamp(.45 + m.startled * .8 + m.playful * .35 + m.curious * .15 - m.asleep * .35 + (ctx.audio.on ? ctx.audio.level * .5 : 0), .08, 1.6), 4, dt);
    let best = null, bd = .45; for (const h of ctx.hands?.list ?? []) if (h.present && !h.busy) { const p = h.joints[8], d = p.distanceTo(b.pos); if (d < bd) { bd = d; best = p; } }
    const face = ctx.faces.list[0]?.pos, tgt = best ?? (quiet > 6 || !b.attention ? face : null);
    if (tgt) { b.attention ??= V().copy(tgt); b.attention.lerp(tgt, 1 - Math.exp(-6 * dt)); } else if (!best && !face) b.attention = null;
  }
  const spring = (x, v, target, freq, zeta, dt) => { const w = 2 * Math.PI * freq; // stable semi-implicit
    const f = 1 + 2 * dt * zeta * w, oo = w * w, hoo = dt * oo, hhoo = dt * hoo, det = 1 / (f + hhoo);
    for (const k of ['x', 'y', 'z']) { const nx = (f * x[k] + dt * v[k] + hhoo * target[k]) * det, nv = (v[k] + hoo * (target[k] - x[k])) * det; x[k] = nx; v[k] = nv; } };
  function float(b, dt) {
    const r = b.radius, desk = ctx.room?.desk;
    if (b.held) { b.free = 0; b.calling = null; b.laps = 0; b.was = true; pass(b, _a.copy(b.held.pos), dt); spring(b.pos, b.vel, _a, b.held.mode === 'cup' ? 3.2 : 5.5, .85, dt); if (b.held.quat) { b.quat.slerp(b.held.quat, 1 - Math.exp(-18 * dt)); b.angVel.multiplyScalar(.8); } }
    else if (b.calling) { const h = b.calling.hand, p = h?.present ? h.palm : null; b.calling.t -= dt; if (!p || b.calling.t < 0) b.calling = null; else { _a.copy(p.pos).addScaledVector(p.normal, r * .9 + .03); spring(b.pos, b.vel, _a, 1.5, .8, dt); } }
    else if (b.free > 0) { b.free -= dt; b.vel.multiplyScalar(Math.exp(-(b.free < 1 ? 2.2 : .5) * dt)); b.pos.addScaledVector(b.vel, dt); bounce(b, r, desk); }
    else {
      if (b.was) { b.was = false; b.home = inside(b, b.pos.clone()); }      // it stays where you leave it
      if (!b.met && ctx.person?.here && ctx.person.head && ctx.person.seenZ && b.age > 1.2) { b.met = true; if (!b.home && !b.slot && !host.greeted) { host.greeted = true; host.orbit(b, true); b.laps = b.turn + Math.PI * 2; } }      // hello: once round you
      if (b.laps && ctx.person?.here) { if (b.turn > b.laps) b.laps = 0; orbit(b, _a); pass(b, _a, dt); spring(b.pos, b.vel, _a, 1.6, .9, dt); }
      else {
      const t = ctx.t * (.6 + b.energy * .5), wander = .018 + .012 * b.mood.playful; host.home(b, _a, true);
      _a.x += noise(b.seed, t) * wander * 1.5; _a.y += noise(b.seed + 5, t * 1.3) * wander - b.mood.asleep * r * .35; _a.z += noise(b.seed + 9, t) * wander;
      if (b.attention && b.mood.asleep < .5) { _b.copy(b.attention).sub(b.pos); const d = _b.length(); if (d > r * 1.2 && d < .5) _a.addScaledVector(_b.normalize(), .035 * b.mood.curious * (1 - b.mood.startled * 2)); }
      pass(b, _a, dt); spring(b.pos, b.vel, _a, .55 + .5 * b.mood.startled, .62, dt); }
      if (desk && b.pos.y < desk.y + r * .55) { b.pos.y = desk.y + r * .55; if (b.vel.y < 0) b.vel.y *= -.4; }
    }
    // facing: turn toward what it is looking at, keep any spin the hand gave it
    const w = b.angVel.length(); if (w > .01) { b.quat.premultiply(_q.setFromAxisAngle(_b.copy(b.angVel).divideScalar(w), w * dt)); b.angVel.multiplyScalar(Math.exp(-(w > 1 ? .7 : 1.6) * dt)); }
    if (!b.held && w < 1) { _c.copy(ctx.camera.position).sub(b.pos); if (b.attention) { _b.copy(b.attention).sub(b.pos); if (b.def.family === 'creature') _c.copy(_b); else _c.normalize().addScaledVector(_b.normalize(), .16); } _c.y *= .5; if (_c.lengthSq() > 1e-6) { _m.lookAt(_c, _a.set(0, 0, 0), UP); b.quat.slerp(_q2.setFromRotationMatrix(_m), 1 - Math.exp(-1.6 * dt * (1 - w))); } }
  }
  function bounce(b, r, desk) {
    const e = .72, cam = ctx.camera; let hit = 0;
    if (desk && b.pos.y < desk.y + r * .8 && b.vel.y < 0) { const inside = !desk.polygon || Math.abs(b.pos.x - desk.center.x) < 1.2; if (inside) { b.pos.y = desk.y + r * .8; hit = -b.vel.y; b.vel.y *= -e; } }
    for (const w of ctx.room?.walls ?? []) { const d = _a.copy(b.pos).sub(w.point).dot(w.normal) - r * .8; if (d < 0) { b.pos.addScaledVector(w.normal, -d); const vn = b.vel.dot(w.normal); if (vn < 0) { b.vel.addScaledVector(w.normal, -(1 + e) * vn); hit = Math.max(hit, -vn); } } }
    // the picture's edges are soft walls, so a throw never loses it
    _b.copy(b.pos).applyMatrix4(cam.matrixWorldInverse); const z = Math.max(.15, -_b.z), hy = Math.tan(cam.fov * Math.PI / 360) * z, hx = hy * cam.aspect; _c.set(0, 0, 0);
    if (Math.abs(_b.x) > hx - r * .6) _c.x = -Math.sign(_b.x); if (Math.abs(_b.y) > hy - r * .6) _c.y = -Math.sign(_b.y); if (z < .28) _c.z = -1; if (z > 2.5) _c.z = 1;
    if (_c.lengthSq()) { _c.normalize().transformDirection(cam.matrixWorld); const vn = b.vel.dot(_c); if (vn < 0) { b.vel.addScaledVector(_c, -(1 + e) * vn); hit = Math.max(hit, -vn); } else b.vel.addScaledVector(_c, .06); }
    if (hit > .25) { b.angVel.add(_a.set(noise(b.seed, ctx.t * 9), noise(b.seed + 2, ctx.t * 9), noise(b.seed + 4, ctx.t * 9)).multiplyScalar(hit * 4)); ctx.sound?.play?.('bounce', { gain: clamp(hit / 2, .1, 1), pos: b.pos, id: b.type }); call(b, 'bounce', hit); }
  }
  host.kinds.float = { step: float };
  host.update = () => {
    const dt = ctx.dt, kinds = host.kinds;
    for (const k of new Set(host.bodies.map(b => b.bodyKind))) kinds[k]?.begin?.(ctx, dt);
    for (const b of [...host.bodies]) {
      b.age += dt; b.appear = damp(b.appear, b.leaving ? 0 : 1, b.leaving ? 9 : 5, dt); if (b.leaving && b.appear < .03) { drop(b); continue; }
      moods(b, dt); if (ctx.audio.clap) ctx.bus.emit('touch', { type: 'clap', body: b }); if (ctx.audio.on && ctx.audio.beat > .95) call(b, 'beat', ctx.audio.beat);
      try { (kinds[b.bodyKind] ?? kinds.float).step(b, dt, ctx); } catch (e) { report(b, 'body', e); }
      if (!Number.isFinite(b.pos.x + b.pos.y + b.pos.z + b.quat.w)) { host.home(b, b.pos); b.vel.set(0, 0, 0); b.angVel.set(0, 0, 0); b.quat.identity(); }
      if (b.bodyKind !== 'float' && !b.held) { _b.copy(b.pos).applyMatrix4(ctx.camera.matrixWorldInverse); const z = -_b.z, h = Math.tan(ctx.camera.fov * Math.PI / 360) * z; b.away = z > 1.25 || z < .2 || Math.abs(_b.x) > h * ctx.camera.aspect * .97 || Math.abs(_b.y) > h ? (b.away ?? 0) + dt : 0; if (b.away > 4) host.recall(b); } // out of reach: it comes back by itself
      b.group.position.copy(b.pos); b.group.quaternion.copy(b.quat); b.group.scale.setScalar(Math.max(1e-4, b.scale * b.appear)); b.group.updateMatrixWorld(true);
      try { host.motions?.apply?.(b, dt, ctx); const cam = ctx.camera; if (ctx.viewCamera) ctx.camera = ctx.viewCamera; try { b.inst.update?.(ctx, b); host.looks?.apply?.(b, dt, ctx); } finally { ctx.camera = cam; } } catch (e) { report(b, 'update', e); }
    }
  };
  // all light sources in the scene, in world space, for the light pass
  const list = []; host.emitters = () => { list.length = 0; for (const b of host.bodies) for (const e of b.inst.emitters ?? []) { const o = e._w ??= { pos: V(), color: e.color, power: 0, radius: 0, body: b }; b.toWorld(e.pos, o.pos); o.color = e.color; o.power = e.power * b.appear; o.radius = e.radius ?? b.radius; list.push(o); } return list; };
  return host;
}
