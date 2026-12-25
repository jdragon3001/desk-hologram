// Every pass after the holograms have moved: clean picture -> surfaces -> light on them -> relit room -> holograms -> camera look.
// API: ctx.render.warps = [{ pos:Vector3, radius, strength, kind:0 black hole | 1 glass ball }] bends the room behind; ctx.settings.light 0..2.
import * as THREE from 'three';
import { material, draw, target, shared } from './pass.js';
import * as S from './shaders.js';
import { createEnv } from './env.js';

export const LOOK = { power: .17, gloss: 3, patch: .8, bloom: .05, soft: .55, tint: .35, grain: 1, body: .35 };      // tuned by eye beside media/ref; see tools/light
const AVG = `uniform sampler2D tV, tPrev; uniform float uK; void main(){ vec3 c = vec3(0.); for (int y = 0; y < 9; y++) for (int x = 0; x < 16; x++) c += texture(tV, (vec2(x, y) + .5) / vec2(16., 9.)).rgb; o = vec4(mix(texture(tPrev, vec2(.5)).rgb, c / 144., uK), 1.); }`;
const V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4(0, 0, 0, 0), V2 = (x = 0, y = 0) => new THREE.Vector2(x, y), arr = (n, f) => Array.from({ length: n }, f);
const HANDS = [0, 2, 3, 4, 5, 6, 8, 9, 10, 12, 14, 16, 20], ease = (r, dt) => 1 - Math.exp(-r * dt);

export function createRender(ctx) {
  const r = ctx.renderer, look = { ...LOOK };
  const flat = new THREE.DataTexture(new Float32Array([1.8, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); flat.needsUpdate = true;     // no room yet: a wall 1.8 m away
  const noise = (() => { const n = 256 * 256 * 4, d = new Uint8Array(n); let s = 1234567; const f = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    for (let i = 0; i < n; i++) d[i] = Math.max(0, Math.min(255, 127.5 + 73.6 * (f() + f() + f() + f() - 2)));        // std 1/3 of the range
    const t = new THREE.DataTexture(d, 256, 256, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
  const cam = { uCamW: shared(new THREE.Matrix3()), uCamP: shared(V3()), uTan: shared(V2()) }, uTop = shared(V4()), uW = shared(arr(4, V4)), uWk = shared(arr(4, V4)), uWn = shared(0), uAsp = shared(1.78), tAvg = shared(null), noiseU = shared(V2(1e-5, 4e-4));
  const warp = { uW, uWk, uWn, uAsp }, N = 5;
  let w = 0, h = 0, W = 0, H = 0, T = null, ci = 0, gi = 0, ai = 0, lastId = -1, expo = 1, seen = -1, first = true;

  const m = {
    clean: material(S.CLEAN, { tV: null, tPrev: null, uPx: V2(), uNoise: noiseU, uReset: 1 }), down: material(S.DOWN, { tV: null, uPx: V2() }), blur: material(S.BLUR, { tV: null, uDir: V2() }), avg: material(AVG, { tV: null, tPrev: null, uK: 1 }),
    gbuf: material(S.GBUF, { ...cam, tDepth: flat, tBg: flat, uHasBg: 0, uDeskY: -.35, uDeskOn: 0, tPrev: null, uK: 1, uPx: V2() }, 2), dens: material(S.DENSITY, { tV: null }), grid: material(S.GRID, { tV: null, tPrev: null, uK: 1 }),
    light: material(S.LIGHT, { ...cam, tG: null, tM: null, tGrid: null, tBg: flat, tDepth: flat, tSolid: null, uN: 0, uL: arr(8, V4), uC: arr(8, V4), uMain: V4(), uTot: V3(), uTop, uGridOn: 0, uHasBg: 0, uNS: 0, uSolidOn: 0, uS: arr(26, V4), uVI: new THREE.Matrix4(), uSolidBox: V4() }, 3),
    room: material(S.ROOM, { ...cam, tV: null, tClean: null, tLow: null, tLow2: null, tE: null, tS: null, tI: null, tG: null, tTop: null, tMir: null, tMirB: null, tYou: null, uYou: 0, tAvg, uPx: V2(), uLight: 1, uGloss: 1, uPatch: 0, uGridOn: 0, uExpo: 1, uTop, uMirM: new THREE.Matrix4(), uDeskY: 0, uTot: V3(), uFoot: V4() }),
    bright: material(S.BRIGHT, { ...warp, tHolo: null, tRoom: null, uPx: V2() }), bdown: material(S.BLOOMDOWN, { tV: null, uPx: V2() }), bup: material(S.BLOOMUP, { tV: null, tB: null, uPx: V2(), uK: .7 }),
    join: material(S.JOIN, { tA: null, tB: null, tY: null }), final: material(S.FINAL, { ...warp, tHolo: null, tRoom: null, tBloom: null, tLow2: null, tNoise: noise, tDepth: flat, tAvg, uPx: V2(), uCam: V2(), uSeed: V2(), uNoise: noiseU, uSoft: 1, uBloom: 1, uBlack: .004, uGrain: 1, uTintK: 0, uBody: 0, tBody: null }), drop: material(S.BACKDROP, { ...cam, uDeskY: -.35 }, 2),
  };
  const bg = new THREE.Mesh(new THREE.BufferGeometry(), material(S.BG, { ...warp, tRoom: null, tDepth: flat, uJit: V2(), uNF: V2(.02, 30), uDepthOn: 0 }, 1, { vertexShader: S.BGV, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth }));
  bg.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); bg.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); bg.frustumCulled = false; bg.renderOrder = -1e6; bg.visible = false; bg.name = 'room picture'; ctx.scene.add(bg);
  const topCam = new THREE.PerspectiveCamera(10, 1, 1, 4), FAR = 3, mirCam = new THREE.PerspectiveCamera(), solScene = new THREE.Scene(); mirCam.matrixAutoUpdate = mirCam.matrixWorldAutoUpdate = false; solScene.matrixWorldAutoUpdate = false; topCam.up.set(0, 0, -1);
  solScene.overrideMaterial = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.SOLIDV, fragmentShader: S.SOLIDF, uniforms: { uY: { value: 0 } }, side: THREE.DoubleSide, depthFunc: THREE.GreaterDepth });
  const reflect = new THREE.Matrix4(), flipX = new THREE.Matrix4().makeScale(-1, 1, 1), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), black = new THREE.Color(0), solids = [], env = createEnv(ctx), v = V3();
  { const s = new THREE.Scene(); for (const k in m) s.add(new THREE.Mesh(bg.geometry, m[k])); r.compile(s, topCam); }
  const crisp = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const fix = { avg: arr(2, () => target(1, 1)), grid: arr(2, () => target(8, 8, crisp)), top: target(128, 128, { depthBuffer: true }), topB: arr(2, () => target(64, 64)), solid: target(128, 128, { depthBuffer: true }), solidB: arr(2, () => target(128, 128)) };

  function size() {                                                                          // only when the picture or the output changes size
    const cw = ctx.frame.w, ch = ctx.frame.h, oh = Math.min(ctx.settings.outH, 2160), ow = Math.round(oh * cw / ch / 2) * 2;
    if (cw === w && ch === h && ow === W && oh === H) return; w = cw; h = ch; W = ow; H = oh; first = true;
    for (const t of Object.values(T ?? {})) for (const x of [t].flat()) x.dispose(); const q = n => [Math.max(2, Math.round(w / n)), Math.max(2, Math.round(h / n))];
    T = { clean: arr(2, () => target(w, h)), d2: target(...q(2)), low: arr(2, () => target(...q(4))), d8: target(...q(8)), low2: arr(2, () => target(...q(16))), g: target(...q(2), { count: 2, type: THREE.FloatType, ...crisp }), gOld: target(...q(2), { count: 2, type: THREE.FloatType, ...crisp }), li: target(...q(2), { count: 3 }), mask: arr(2, () => target(...q(2))), room: target(w, h), drop: target(w, h, { count: 2, type: THREE.FloatType, ...crisp }),
      mir: target(...q(2), { depthBuffer: true }), mirA: target(...q(4)), mirB: arr(2, () => target(...q(4))), holo: target(W, H, { samples: 4, depthBuffer: true }), back: target(W, H, { samples: 4, depthBuffer: true }), joined: target(W, H), bd: arr(N, (_, i) => target(Math.max(2, W >> i + 1), Math.max(2, H >> i + 1))), bu: arr(N - 1, (_, i) => target(Math.max(2, W >> i + 1), Math.max(2, H >> i + 1))) };
    r.setPixelRatio(1); r.setSize(W, H, false); ctx.settings.outW = W; uAsp.value = W / H;
  }
  const down = (from, to) => { m.down.uniforms.tV.value = from.texture; m.down.uniforms.uPx.value.set(.5 / from.width, .5 / from.height); draw(r, m.down, to); };
  const blur = (from, to, x, y) => { m.blur.uniforms.tV.value = from.texture; m.blur.uniforms.uDir.value.set(x / from.width, y / from.height); draw(r, m.blur, to); };
  const scene = (camera, rt) => { r.setRenderTarget(rt); r.setClearColor(black, 0); r.clear(); r.render(ctx.scene, camera); };
  // Ray-marched holograms keep the eye in uniforms (uEye local, uMV, uPr) for ctx.camera. Seen from another camera they need that camera's eye, or they come out cut by their own box.
  const eyes = []; let ne = 0;
  const find = o => { const u = o.material?.uniforms; if (!u?.uEye?.value?.isVector3) return; const e = eyes[ne] ??= { o: null, u: null, eye: V3(), mv: new THREE.Matrix4(), pr: new THREE.Matrix4() }; ne++; e.o = o; e.u = u; e.eye.copy(u.uEye.value); if (u.uMV) e.mv.copy(u.uMV.value); if (u.uPr) e.pr.copy(u.uPr.value); };
  const lookFrom = c => { for (let i = 0; i < ne; i++) { const { o, u } = eyes[i]; o.worldToLocal(u.uEye.value.setFromMatrixPosition(c.matrixWorld)); if (u.uMV) u.uMV.value.multiplyMatrices(c.matrixWorldInverse, o.matrixWorld); if (u.uPr) u.uPr.value.copy(c.projectionMatrix); } };
  const lookBack = () => { for (let i = 0; i < ne; i++) { const e = eyes[i]; e.u.uEye.value.copy(e.eye); if (e.u.uMV) e.u.uMV.value.copy(e.mv); if (e.u.uPr) e.u.uPr.value.copy(e.pr); e.o = e.u = null; } };

  const api = { warps: [], look, targets: () => ({ ...T, ...fix }), frame(ctx) {
    size(); const { camera, room, settings } = ctx, dt = ctx.dt, tex = ctx.frame.tex, L = settings.light ?? 1, desk = tex ? (room?.desk?.found ? room.desk : null) : (room?.desk ?? DROP), dk = desk?.y ?? -10;
    camera.updateMatrixWorld(); cam.uCamW.value.setFromMatrix4(camera.matrixWorld); cam.uCamP.value.setFromMatrixPosition(camera.matrixWorld); const ty = Math.tan(camera.fov * Math.PI / 360); cam.uTan.value.set(ty * camera.aspect, ty);
    if ((tex ? 1 : 0) !== seen) { seen = tex ? 1 : 0; first = true; }
    // 1. the picture, without its noise
    let pic = tex, depth = tex ? room?.depthRT?.texture : null; const newPic = !tex || ctx.frame.id !== lastId || first; lastId = ctx.frame.id;
    if (!tex) { m.drop.uniforms.uDeskY.value = dk; draw(r, m.drop, T.drop); pic = T.drop.textures[0]; depth = T.drop.textures[1]; }
    const nz = room?.camera?.noise; if (nz) noiseU.value.set(nz.a, nz.b);
    if (newPic) { const u = m.clean.uniforms; ci ^= 1; u.tV.value = pic; u.tPrev.value = T.clean[ci ^ 1].texture; u.uPx.value.set(1 / w, 1 / h); u.uReset.value = first ? 1 : 0; draw(r, m.clean, T.clean[ci]);
      down(T.clean[ci], T.d2); down(T.d2, T.low[0]); down(T.low[0], T.d8); down(T.d8, T.low2[0]); blur(T.low[0], T.low[1], 1, 0); blur(T.low[1], T.low[0], 0, 1); blur(T.low2[0], T.low2[1], 1.6, 0); blur(T.low2[1], T.low2[0], 0, 1.6);
      ai ^= 1; const a = m.avg.uniforms; a.tV.value = T.low2[0].texture; a.tPrev.value = fix.avg[ai ^ 1].texture; a.uK.value = first ? 1 : .06; draw(r, m.avg, fix.avg[ai]); tAvg.value = fix.avg[ai].texture; m.final.uniforms.uSeed.value.set(Math.random(), Math.random()); }
    const clean = T.clean[ci].texture, low2 = T.low2[0].texture; env.update(T.low[0].texture, low2, tAvg.value);
    // 2. surfaces
    const D = depth ?? flat, B = tex && room?.bgDepthTex ? room.bgDepthTex : null; { const u = m.gbuf.uniforms, old = T.g; T.g = T.gOld; T.gOld = old; u.tPrev.value = old.textures[0]; u.uK.value = first ? 1 : ease(2, dt); u.tDepth.value = D; u.tBg.value = B ?? D; u.uHasBg.value = B ? 1 : 0; u.uDeskY.value = dk; u.uDeskOn.value = desk ? 1 : 0; u.uPx.value.set(1 / w, 1 / h); draw(r, m.gbuf, T.g); m.blur.uniforms.tV.value = T.g.textures[1]; m.blur.uniforms.uDir.value.set(1.2 / T.g.width, 0); draw(r, m.blur, T.mask[0]); blur(T.mask[0], T.mask[1], 0, 1.2); }
    // 3. the lamps
    const em = ctx.host?.emitters() ?? NONE, u = m.light.uniforms, main = u.uMain.value.set(0, 0, 0, 0), tot = u.uTot.value.set(0, 0, 0); let n = 0, pw = 1e-6;
    for (const e of em) { if (n >= 8 || !(e.power > 1e-4)) continue; const k = e.power * look.power * (ctx.person?.here ? 2 : 1); u.uL.value[n].set(e.pos.x, e.pos.y, e.pos.z, Math.max(e.radius, .015)); u.uC.value[n].set(e.color.r * k, e.color.g * k, e.color.b * k, 0); tot.x += e.color.r * k; tot.y += e.color.g * k; tot.z += e.color.b * k; main.x += e.pos.x * e.power; main.y += e.pos.y * e.power; main.z += e.pos.z * e.power; main.w += e.radius * e.power; pw += e.power; n++; }
    main.multiplyScalar(1 / pw); const lum = tot.x * .2126 + tot.y * .7152 + tot.z * .0722; expo += (1 + Math.min(ctx.person?.here ? .4 : .12, lum * L * (ctx.person?.here ? 5 : 1.2)) - expo) * ease(1.5, dt);
    // the holograms from above, and from below the varnish
    const bodies = ctx.host?.bodies ?? NONE; let x0 = 9, x1 = -9, z0 = 9, z1 = -9, big = .05, yMax = -9, yLow = 9, solidOn = false; solids.length = 0;
    for (const b of bodies) { const R = b.radius * 1.9; x0 = Math.min(x0, b.pos.x - R); x1 = Math.max(x1, b.pos.x + R); z0 = Math.min(z0, b.pos.z - R); z1 = Math.max(z1, b.pos.z + R); yMax = Math.max(yMax, b.pos.y + R); yLow = Math.min(yLow, Math.max(dk, b.pos.y - b.radius)); big = Math.max(big, b.radius); if (b.inst?.solids) for (const s of b.inst.solids) if (!s.material?.uniforms?.uEye) solids.push(s); }
    const over = desk && bodies.length > 0, grid = over && n > 0; bg.visible = false;
    if (over) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hs = Math.max(x1 - x0, z1 - z0) / 2; uTop.value.set(cx, cz, hs, 0); const yc = Math.max(dk, main.w > 0 ? main.y : dk + .15); topCam.fov = Math.atan(hs / FAR) * 360 / Math.PI; topCam.position.set(cx, yc + FAR, cz); topCam.near = 1; topCam.far = FAR + yc - dk + .05; topCam.lookAt(v.set(cx, yc, cz)); topCam.updateProjectionMatrix(); topCam.updateMatrixWorld(true);
      ne = 0; for (const b of bodies) b.group.traverse(find); lookFrom(topCam); scene(topCam, fix.top); gi ^= 1; const g = m.grid.uniforms; g.tV.value = fix.top.texture; g.tPrev.value = fix.grid[gi ^ 1].texture; g.uK.value = first ? 1 : ease(12, dt); draw(r, m.grid, fix.grid[gi]);
      m.dens.uniforms.tV.value = fix.top.texture; draw(r, m.dens, fix.topB[0]);
      const s = Math.min(2, Math.max(.3, (.012 + .24 * (yLow - dk)) / (2 * hs) * 64 / 3.4)); for (let i = 0; i < 3; i++) { blur(fix.topB[0], fix.topB[1], s, 0); blur(fix.topB[1], fix.topB[0], 0, s); }      // the higher it floats, the softer its shadow
      reflect.makeScale(1, -1, 1).setPosition(0, 2 * dk, 0); mirCam.matrixWorld.multiplyMatrices(reflect, camera.matrixWorld).multiply(flipX); mirCam.matrixWorldInverse.copy(mirCam.matrixWorld).invert(); mirCam.near = camera.near; mirCam.far = camera.far; mirCam.fov = Math.atan(ty * 1.7) * 360 / Math.PI; mirCam.aspect = camera.aspect; mirCam.updateProjectionMatrix();   // wider than the picture: a reflection must not end where the picture does
     
      m.room.uniforms.uMirM.value.copy(bias).multiply(mirCam.projectionMatrix).multiply(mirCam.matrixWorldInverse); lookFrom(mirCam); scene(mirCam, T.mir); lookBack();
      down(T.mir, T.mirA); blur(T.mirA, T.mirB[1], .7, 0); blur(T.mirB[1], T.mirB[0], 0, 1.3); blur(T.mirB[0], T.mirB[1], 1.3, 0); blur(T.mirB[1], T.mirB[0], 0, 3.2); blur(T.mirB[0], T.mirB[1], 0, 1);      // varnish smears far more up and down than sideways
      if (solids.length) { solidOn = true; u.uSolidBox.value.set(cx, cz, hs, dk); solScene.children = solids; solScene.overrideMaterial.uniforms.uY.value = dk; r.setRenderTarget(fix.solid); r.setClearColor(black, 0); r.state.buffers.depth.setClear(0); r.clear(); r.render(solScene, topCam); r.state.buffers.depth.setClear(1); blur(fix.solid, fix.solidB[0], .8, 0); blur(fix.solidB[0], fix.solidB[1], 0, .8); }
    }
    // 4. light on every surface
    let ns = 0; for (const hd of ctx.hands?.list ?? NONE) if (hd.present) for (const j of HANDS) if (ns < 26) { const p = hd.joints[j]; u.uS.value[ns++].set(p.x, p.y, p.z, hd.radii[j] * 1.1); }
    u.uN.value = n; u.uNS.value = ns; u.tG.value = T.g.textures[0]; u.tM.value = T.mask[1].texture; u.tGrid.value = fix.grid[gi].texture; u.tBg.value = B ?? D; u.tDepth.value = D; u.tSolid.value = fix.solidB[1].texture; u.uSolidOn.value = solidOn ? 1 : 0; u.uGridOn.value = grid ? 1 : 0; u.uHasBg.value = B ? 1 : 0; u.uVI.value.copy(camera.matrixWorldInverse); draw(r, m.light, T.li);
    { const q = m.room.uniforms; q.tYou.value = ctx.person?.tex ?? null; q.uYou.value = tex && room?.you && ctx.person?.tex ? 1 : 0; q.tV.value = pic; q.tClean.value = clean; q.tLow.value = T.low[0].texture; q.tLow2.value = low2; q.tE.value = T.li.textures[0]; q.tS.value = T.li.textures[1]; q.tI.value = T.li.textures[2]; q.tG.value = T.g.textures[0]; q.tTop.value = fix.topB[0].texture; q.tMir.value = T.mirA.texture; q.tMirB.value = T.mirB[1].texture; q.uPx.value.set(1 / w, 1 / h); q.uLight.value = L; q.uGloss.value = look.gloss; q.uPatch.value = look.patch; q.uGridOn.value = over ? 1 : 0; q.uExpo.value = expo; q.uDeskY.value = dk; q.uTot.value.copy(n ? tot : v.set(1, 1, 1)); q.uFoot.value.set(main.x, main.z, big, 0); draw(r, m.room, T.room); }
    // 5. the holograms in front of the relit room
    let holo;
    uWn.value = Math.min(4, api.warps.length); for (let i = 0; i < uWn.value; i++) { const p = api.warps[i]; v.copy(p.pos).applyMatrix4(camera.matrixWorldInverse); const z = Math.max(-v.z, .05); uW.value[i].set(v.x / z / cam.uTan.value.x * .5 + .5, v.y / z / ty * .5 + .5, v.z < 0 ? p.radius / z / ty * .5 : 1e-4, z); uWk.value[i].set(p.strength ?? 1, p.kind === 'glass' ? 1 : +p.kind || 0, 0, 0); }
    { const q = bg.material.uniforms; q.tRoom.value = T.room.texture; q.tDepth.value = D; q.uDepthOn.value = depth ? 1 : 0; q.uNF.value.set(camera.near, camera.far); bg.visible = true; scene(camera, T.holo);
      // you are a soft outline, not a cut-out: once with you in the way, once without you, joined by how much of each pixel is you
      holo = T.holo; if (tex && room?.you && room.backRT) { q.tDepth.value = room.backRT.texture; scene(camera, T.back); const j = m.join.uniforms; j.tA.value = T.back.texture; j.tB.value = T.holo.texture; j.tY.value = ctx.person.tex; draw(r, m.join, T.joined); holo = T.joined; } bg.visible = false; }
    // 6. the camera
    { const q = m.bright.uniforms; q.tHolo.value = holo.texture; q.tRoom.value = T.room.texture; q.uPx.value.set(.5 / W, .5 / H); draw(r, m.bright, T.bd[0]);
      for (let i = 1; i < N; i++) { m.bdown.uniforms.tV.value = T.bd[i - 1].texture; m.bdown.uniforms.uPx.value.set(1 / T.bd[i - 1].width, 1 / T.bd[i - 1].height); draw(r, m.bdown, T.bd[i]); }
      for (let i = N - 2; i >= 0; i--) { const from = i === N - 2 ? T.bd[N - 1] : T.bu[i + 1], k = m.bup.uniforms; k.tV.value = from.texture; k.tB.value = T.bd[i].texture; k.uPx.value.set(1 / from.width, 1 / from.height); draw(r, m.bup, T.bu[i]); } }
    { const q = m.final.uniforms; q.tHolo.value = holo.texture; q.tRoom.value = T.room.texture; q.tBloom.value = T.bu[0].texture; q.tLow2.value = low2; q.tDepth.value = D; q.uPx.value.set(1 / w, 1 / h); q.uCam.value.set(w, h); q.uSoft.value = look.soft * (room?.camera?.blur ?? .8); q.uBloom.value = look.bloom; q.uBlack.value = room?.camera?.black ?? .004; q.uGrain.value = 3 * look.grain; q.uTintK.value = look.tint; q.uBody.value = look.body; q.tBody.value = T.bu[1].texture; draw(r, m.final, null); }
    first = false;
  } };
  return api;
}
const NONE = [], DROP = { y: -.35 };
