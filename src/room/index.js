import * as THREE from 'three';
import { camOf, rayDir, normalAt, sample, heightField } from './geometry.js';
import { Pass, HandPass, rt, depthTexture, putFlipped } from './passes.js';
import { createLive } from './live.js';

// See docs/CONTRACTS.md. All room textures use the screen's uv (v=0 at the bottom).
// Call room.compose(ctx) once after hands.update for hand depth without a frame of lag; if nobody does, room.update uses last frame's hands.
export function createRoom(ctx, opt = {}) {
  const q = new URLSearchParams(globalThis.location?.search || ''), fake = opt.fake ?? q.get('room') === 'fake';
  const V = (a = [0, 0, 0]) => new THREE.Vector3(...a);
  const room = {
    state: 'learning', progress: 0, fovY: 45, pitch: 0, depthTex: null, bgDepthTex: null, bgColorTex: null, depthRT: null,
    desk: null, walls: [], light: { dir: V([.3, .8, .5]).normalize(), color: new THREE.Color(1, .95, .88), ambient: new THREE.Color(.35, .36, .4), level: .4 },
    camera: { noise: { a: 1e-5, b: 4e-4 }, blur: .8, black: .01 }, spot: { mode: 'air', pos: V([0, -.02, -.6]) },
    stats: {}, bg: null, k: null, hf: null,
    settle() { return room.impl.settle?.(); },
    raycast(u, v) {
      const k = room.k; if (!k) return null; const o = rayDir(k, u, v, [0, 0, 0]), z = sample(room.bg, k.w, k.h, u, v), point = V(o).multiplyScalar(z);
      let normal = V(normalAt(room.bg, k, u, v)), kind = 'object';
      if (room.desk && Math.abs(point.y - room.desk.y) < .02 + z * .012 && normal.y > .7) { kind = 'desk'; normal.set(0, 1, 0); }
      else for (const w of room.walls) if (Math.abs(point.clone().sub(w.point).dot(w.normal)) < .03 + z * .03 && normal.dot(w.normal) > .75) { kind = 'wall'; normal = w.normal.clone(); break; }
      return { point, normal, kind };
    },
    heightAt(x, z) { const base = room.desk ? room.desk.y : -1e3, h = room.hf?.at(x, z) ?? -1e9; return Math.max(base, h > base + .015 ? h : base); },
    normalAt(u, v) { return V(normalAt(room.bg, room.k, u, v)); },
    relearn() { room.impl.relearn?.(); }, dispose() { room.impl.dispose?.(); },
  };
  // used by both sources: a learned background arrived
  room.setBackground = (bg, w, h, fovY, pitch, roll = 0, hf = null) => {
    if (!room.bgDepthTex || room.bgDepthTex.image.width !== w || room.bgDepthTex.image.height !== h) { room.bgDepthTex = depthTexture(w, h); room.depthTex ??= depthTexture(w, h); }
    room.bg = bg; room.k = camOf(w, h, fovY, pitch, roll); putFlipped(room.bgDepthTex, bg, w, h); room.setCamera(fovY, pitch, roll); room.hf = hf ?? heightField(bg, room.k, room.desk ? room.desk.y : -.4);
  };
  room.setCamera = (fovY, pitch, roll = 0) => { room.fovY = fovY; room.pitch = pitch; room.roll = roll; const c = ctx.camera; c.fov = fovY; c.position.set(0, 0, 0); c.rotation.set(pitch, 0, roll); c.updateProjectionMatrix(); c.updateMatrixWorld(true); };

  const size = () => { const w = ctx.frame?.w || 1280, h = ctx.frame?.h || 720; if (room.depthRT?.width === w && room.depthRT.height === h) return; room.depthRT?.dispose(); room.hand?.rt.dispose(); room.depthRT = rt(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat }); room.hand = new HandPass(w, h); room.impl?.resize?.(w, h); };
  size();
  room.impl = fake ? createFake(ctx, room) : createLive(ctx, room, q);
  let composed = -1, external = false, n = 0;
  room.compose = (c = ctx) => { external = true; composed = n; draw(c); };
  const draw = c => { room.hand.render(c.renderer, c.camera, c.hands?.list); room.impl.compose(c); };
  room.update = (c = ctx) => { n++; size(); room.impl.update(c); if (!external || composed < n - 1) draw(c); };
  return room;
}

// ?room=fake: a flat desk 0.35 m below the camera, pitch -12 degrees, wall 2 m ahead. No ML.
function createFake(ctx, room) {
  const w = 512, h = 288, k = camOf(w, h, 45, -12 * Math.PI / 180), bg = new Float32Array(w * h), o = [0, 0, 0], Y = -.35, Z = -2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { rayDir(k, (x + .5) / w, (y + .5) / h, o); const a = o[1] < 0 ? Y / o[1] : 1e9, b = Z / o[2]; bg[y * w + x] = Math.min(a, b > 0 ? b : 1e9, 20); }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  room.desk = { found: true, y: Y, center: V(0, Y, -.75), polygon: [V(-.45, Y, -.5), V(.45, Y, -.5), V(.8, Y, -1.1), V(-.8, Y, -1.1)], confidence: 1 };
  room.walls = [{ point: V(0, 0, Z), normal: V(0, 0, 1), extent: 2 }]; room.spot = { mode: 'desk', pos: V(0, Y, -.75) };
  room.setBackground(bg, w, h, 45, k.pitch); putFlipped(room.depthTex, bg, w, h);
  room.state = 'ready'; room.progress = 1;
  // analytic per pixel, so edges and depth are exact at any size
  const pass = new Pass(`uniform sampler2D H; uniform vec2 T; uniform vec2 R; uniform float Y, Z;
    void main(){ vec2 p = (vUv * 2. - 1.) * T; vec3 d = vec3(p.x, p.y * R.y + R.x, p.y * R.x - R.y);
      float z = min(d.y < 0. ? Y / d.y : 20., Z / d.z); vec4 hd = texture(H, vUv); float m = smoothstep(.46, .54, hd.g);
      o = vec4(m > .5 ? hd.r : z, m, 0., 1.); }`, { H: null, T: new THREE.Vector2(), R: new THREE.Vector2(Math.sin(k.pitch), Math.cos(k.pitch)), Y, Z });
  return {
    update() { const c = ctx.camera; pass.u.T.value.set(Math.tan(c.fov * Math.PI / 360) * c.aspect, Math.tan(c.fov * Math.PI / 360)); },
    compose(c) { pass.u.H.value = room.hand.rt.texture; pass.render(c.renderer, room.depthRT); },
  };
}
