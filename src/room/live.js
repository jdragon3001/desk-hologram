// Live room: the worker learns and measures; this side draws depthRT for the frame on screen. The picture's own edges decide where a finger ends.
import * as THREE from 'three';
import { hfOf } from './geometry.js';
import { Pass, rt, depthTexture, putFlipped } from './passes.js';
import { behindYou } from './person.js';

// learned depth at picture size, once per learning: each pixel takes the side of an edge its colour belongs to
const SHARP = `uniform sampler2D D, C, F, O, P; uniform vec2 px; uniform float keep;
void main(){ if (keep > .5) { float m = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 u = vUv + vec2(x, y) * px; float a = texture(D, u).r; m = max(m, abs(a - texture(O, u).r) / a); } if (m < 1e-4) { o = vec4(texture(P, vUv).r); return; } }     // relearned in one place: the rest stays bit for bit
  vec3 c = sqrt(max(texture(F, vUv).rgb, 0.)); float lo = 1e9, hi = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float d = texture(D, vUv + vec2(x, y) * px).r; lo = min(lo, d); hi = max(hi, d); }
  if (hi < lo * 1.06) { o = vec4(texture(D, vUv).r); return; }
  float m = sqrt(lo * hi), wn = 0., wf = 0., sn = 0., sf = 0.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 u = (floor(vUv / px) + .5 + vec2(x, y)) * px, e = (u - vUv) / px; float d = texture(D, u).r; vec3 q = sqrt(max(texture(C, u).rgb, 0.)) - c; float w = exp(-dot(q, q) * 160. - dot(e, e) * .22) + 1e-6; if (d < m) { wn += w; sn += w * d; } else { wf += w; sf += w * d; } }
  o = vec4(wn > wf ? sn / wn : sf / wf); }`;
// state at the small size. x: 0..1 something stands in front of the room, y: its depth, z: colour differs from the room
const STATE = `uniform sampler2D F, C, D, L, G, P; uniform vec2 px, lpx; uniform vec3 gain, noise; uniform float hasLive, reset;
vec3 S(sampler2D t, vec2 u){ return sqrt(max(texture(t, u).rgb, 0.)); }
void main(){ vec3 f = (S(F, vUv + px * vec2(.25, .25)) + S(F, vUv + px * vec2(-.25, .25)) + S(F, vUv + px * vec2(.25, -.25)) + S(F, vUv + px * vec2(-.25, -.25))) * .25;
  vec3 lo = vec3(9.), hi = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 b = S(C, vUv + vec2(x, y) * px) * gain; lo = min(lo, b); hi = max(hi, b); }
  float l = dot(lo + hi, vec3(.1667)), sig = sqrt(noise.x + noise.y * l * l) / (2. * l + .06); vec3 e = max(max(lo - f, f - hi), 0.) / (.022 + 2.5 * sig); float s = length(e);
  vec4 p = texture(P, vUv); float was = reset > .5 ? 0. : p.x, zb = texture(D, vUv).r;
  s = mix(s, p.w, reset > .5 ? 0. : .25);                                              // a little memory against single-frame sparkle
  float z = zb, wn = 0., cov = 0., wt = 0.;
  if (hasLive > .5) { float zn = 0.; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 u = (floor(vUv / lpx) + .5 + vec2(x, y) * 1.5) * lpx; vec4 g = texture(G, u); vec3 q = g.rgb - f; float w = exp(-dot(q, q) * 90. - float(x * x + y * y) * .09) + 1e-5; wt += w; if (g.a > .25) { wn += w; zn += w * texture(L, u).r; } } cov = wn / wt; if (wn > 0.) z = zn / wn; }
  float solid = hasLive > .5 ? step(.9, texture(G, vUv).a) : 0.;
  bool near = z < zb * (was > .5 ? .985 : .965) || z > zb * (was > .5 ? 1.04 : 1.07), differs = s > (was > .5 ? .55 : 1.);
  float on = near && (differs || solid > .5) && cov > (was > .5 ? .3 : .45) ? 1. : 0.;
  if (on > .5 && was > .5 && abs(p.y - z) < .06 * z) z = mix(p.y, z, .3);
  o = vec4(on, on > .5 ? z : zb, clamp(s, 0., 4.) * .25, s); }`;
// picture size: whose colour is this pixel, the thing in front or the room behind it?
const FINAL = `uniform sampler2D F, S, B, H, Q; uniform vec2 px; uniform float ready;
void main(){ vec4 hd = texture(H, vUv); float zb = texture(B, vUv).r, any = 0., all = 1., m = 0., z = zb;
  if (ready < .5) { m = smoothstep(.46, .54, hd.g); o = vec4(m > .5 ? min(hd.r, zb) : zb, m, 0., 1.); return; }
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float a = texture(S, vUv + vec2(x, y) * px).x; any = max(any, a); all = min(all, a); }
  if (any > .5) { vec3 c = sqrt(max(texture(F, vUv).rgb, 0.)); float w1 = 0., w0 = 0., zz = 0., wz = 0.;
    vec2 b = (floor(vUv / px) + .5) * px; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 u = b + vec2(x, y) * px, e = (u - vUv) / px; vec4 s = texture(S, u); vec3 q = sqrt(max(texture(F, u).rgb, 0.)) - c; float w = exp(-dot(q, q) * 120. - dot(e, e) * .35) + 1e-5; if (s.x > .5) { w1 += w; zz += w * s.y; } else w0 += w; }
    m = all > .5 ? 1. : smoothstep(.35, .65, w1 / (w1 + w0)); if (w1 > 0.) z = zz / w1; }
  // hands: the tracker knows their depth and which way they go, the picture knows their outline
  // near the outline a pixel joins the hand if its colour is nearer to the hand's middle than to what lies outside; between two fingers or in the palm there is no outside, so no cracks
  float core = smoothstep(.62, .8, hd.g), hand = hd.r > 0. ? core : 0., front = m;
  if (hd.r > 0. && core < 1. && hd.g > .3) { vec3 c = sqrt(max(texture(F, vUv).rgb, 0.)); float a = 0., b = 0., out_ = 0.; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 u = vUv + vec2(x, y) * px * 1.5; float g = texture(H, u).g; vec3 q = sqrt(max(texture(F, u).rgb, 0.)) - c; float w = exp(-dot(q, q) * 90. - float(x * x + y * y) * .06); if (g > .66) a += w; else if (g < .3) { b += w; out_ += 1.; } }
    hand = max(hand, out_ < 3. ? 1. : smoothstep(.55, .8, (a + 1e-4 * hd.g) / (a + b + 1e-4))); }
  float zo = hand > .5 ? hd.r : front > .5 ? z : zb;
  o = vec4(zo, hand, front, 1.); }`;

// you: the outline says where, the face says how far, the depth model says how the body curves. o: like FINAL, w = how much of the pixel is you
const YOU = `uniform sampler2D D, Y, R; uniform float zy, mid; 
float a(vec2 u){ return texture(Y, u).r; }
void main(){ vec4 d = texture(D, vUv); float m = a(vUv), near = m; vec2 e = vec2(.012, .02); float r = 0., w = 0.;
  for (int i = 0; i < 9; i++) { vec2 u = vUv + (i == 0 ? vec2(0.) : vec2(cos(float(i) * .785), sin(float(i) * .785)) * e * (i % 2 == 0 ? 1. : .5)); float k = a(u); near = max(near, k); k = smoothstep(.5, .95, k) * (i == 0 ? 6. : 1.); r += texture(R, u).r * k; w += k; }
  if (near < .03) { o = vec4(d.xyz, 0.); return; }
  float z = zy * (w > .01 ? clamp(r / w / mid, .5, 1.4) : 1.); if (d.g > .3 && d.r > 0. && d.r < zy * 1.6) z = d.r; o = vec4(z, d.g, max(d.b, m), m); }`;
// the same place without you: things in front of the room stay, you go
const BACK = `uniform sampler2D D, B, Y; void main(){ float n = 0.; for (int i = 0; i < 9; i++) n = max(n, texture(Y, vUv + (i == 0 ? vec2(0.) : vec2(cos(float(i) * .785), sin(float(i) * .785)) * vec2(.014, .024))).r); vec4 d = texture(D, vUv); o = vec4(n > .06 ? texture(B, vUv).r : d.r, 0., 0., 1.); }`;

export function createLive(ctx, room, q) {
  const w0 = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), im = { stats: {}, worker: w0 };
  const deg = Math.PI / 180, fovFix = +q.get('fov') || undefined, V = a => new THREE.Vector3(a[0], a[1], a[2]);
  let busy = 0, sent = -1, lastPost = 0, waiters = [], S = null, W = 0, H = 0, live = false, reset = 1, failed = null, warm = 0, loaded = false, dirty = 0;
  const R = ctx.renderer, sharp = new Pass(SHARP, { D: null, C: null, F: null, O: null, P: null, keep: 0, px: new THREE.Vector2() }), state = new Pass(STATE, { F: null, C: null, D: null, L: null, G: null, P: null, px: new THREE.Vector2(), lpx: new THREE.Vector2(), gain: new THREE.Vector3(1, 1, 1), noise: new THREE.Vector3(), hasLive: 0, reset: 1 });
  const fin = new Pass(FINAL, { F: null, S: null, B: null, H: null, Q: null, px: new THREE.Vector2(), ready: 0 });
  const slow = new Pass(`uniform sampler2D F, P, M; uniform float k, u; void main(){ vec3 f = texture(F, vUv).rgb, p = texture(P, vUv).rgb; o = vec4(mix(p, f, u > .5 && texture(M, vUv).x > .02 ? 0. : k), 1.); }`, { F: null, P: null, M: null, k: 1, u: 0 });
  const youPass = new Pass(YOU, { D: null, Y: null, R: null, zy: 1, mid: 1 }), backPass = new Pass(BACK, { D: null, B: null, Y: null }); let plain = null, raw = null, filledFor = null, relief = null, reliefMid = 1;
  let full = null, fullB = null, oldD = null, partial = false, avg = null, avgN = 0, guide = null;
  const sizeFull = () => { const a = room.depthRT.width, b = room.depthRT.height; if (full?.width === a && full.height === b) return; full?.dispose(); fullB?.dispose(); avg?.forEach(t => t.dispose()); plain?.dispose(); room.backRT?.dispose(); plain = rt(a, b, { type: THREE.FloatType }); room.backRT = rt(a, b, { type: THREE.FloatType }); full = rt(a, b, { type: THREE.FloatType }); fullB = rt(a, b, { type: THREE.FloatType }); partial = false; avg = [0, 1].map(() => rt(a, b, { filter: THREE.LinearFilter })); avgN = 0; dirty = 1; };
  const sizeState = (w, h) => { if (W === w && H === h) return; W = w; H = h; S?.forEach(t => t.dispose()); S = [0, 1].map(() => rt(w, h, { type: THREE.FloatType })); room.bgColorTex?.dispose(); room.bgColorTex = depthTexture(w, h, THREE.RGBAFormat, 4); reset = 1; };
  const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  const colour = (rgb, w, h) => { const d = room.bgColorTex.image.data; for (let y = 0; y < h; y++) { let a = y * w * 4, b = (h - 1 - y) * w * 4; for (let x = 0; x < w; x++, a += 4, b += 4) { d[b] = LIN[rgb[a]]; d[b + 1] = LIN[rgb[a + 1]]; d[b + 2] = LIN[rgb[a + 2]]; d[b + 3] = 1; } } room.bgColorTex.needsUpdate = true; };
  // the learned room without you in it
  const without = m => { raw = m; const you = ctx.person?.here ? ctx.person : null; filledFor = you?.stay ?? null; if (!you) return m; return { ...m, d: behindYou(m.d, m.w, m.h, you, 1, you.z + .3), rgb: behindYou(m.rgb, m.w, m.h, you, 4) }; };
  // how far each part of you is against your face: the middle value round the face
  function curve(m) { const r = m.relief; if (!r) return; if (!relief || relief.image.width !== m.mw || relief.image.height !== m.mh) { relief?.dispose(); relief = depthTexture(m.mw, m.mh); relief.image.data.fill(0); }
    const d = relief.image.data, first = !d[0]; for (let y = 0; y < m.mh; y++) for (let x = 0; x < m.mw; x++) { const i = (m.mh - 1 - y) * m.mw + x, v = r[y * m.mw + x]; d[i] = first || Math.abs(v - d[i]) > .12 * v ? v : d[i] + (v - d[i]) * .35; } relief.needsUpdate = true;
    const f = ctx.faces.list[0]?.pos, a = []; if (f) { face.copy(f).project(ctx.camera); const X = (face.x + 1) / 2 * m.mw, Y = (face.y + 1) / 2 * m.mh; for (let q = -6; q <= 6; q++) for (let k = -6; k <= 6; k++) { const x = X + k | 0, y = Y + q | 0; if (x >= 0 && y >= 0 && x < m.mw && y < m.mh) a.push(d[y * m.mw + x]); } }
    if (a.length < 20) for (let y = 4; y < m.mh; y += 9) for (let x = 4; x < m.mw; x += 9) if (ctx.person?.at(x / m.mw, y / m.mh) > .8) a.push(d[y * m.mw + x]);
    if (a.length) { a.sort((p, q) => p - q); reliefMid = a[a.length >> 1]; } }
  const face = new THREE.Vector3();
  function learned(m0) { const m = without(m0);
    sizeState(m.w, m.h); colour(m.rgb, m.w, m.h);
    room.desk = m.desk ? { found: true, y: m.desk.y, center: V([m.desk.center[0], m.desk.y, m.desk.center[1]]), polygon: m.desk.polygon.map(p => V([p[0], m.desk.y, p[1]])), confidence: m.desk.confidence, area: m.desk.area } : null;
    room.walls = m.walls.map(a => ({ point: V(a.point), normal: V(a.normal), extent: a.extent })); room.spot = { mode: m.spot.mode, pos: V(m.spot.pos) };
    if (m.light) { room.light.dir.copy(V(m.light.dir)); room.light.color.setRGB(...m.light.color); room.light.ambient.setRGB(...m.light.ambient); room.light.level = m.light.level; }
    if (m.camera) room.camera = m.camera;
    room.setBackground(m.d, m.w, m.h, m.fov, m.pitch, m.roll, hfOf(m.hf)); Object.assign(room.stats, m.stats, { fov: m.fov, pitch: m.pitch / deg, roll: m.roll / deg, early: m.early });
    if (!room.live) { room.live = m.d; putFlipped(room.depthTex, m.d, m.w, m.h); } reset = 1; live = false; dirty = 1; partial = false; if (!m.early) { room.state = 'ready'; room.progress = 1; } else room.progress = Math.max(room.progress, .3); ctx.bus?.emit('room', room);
  }
  w0.onmessage = ({ data }) => { let m = data;
    if (m.type === 'loaded') { loaded = true; im.stats.load = m.ms; im.stats.gpu = m.gpu; }
    else if (m.type === 'state') { room.state = m.state; room.progress = Math.max(m.state === 'moved' ? 0 : room.progress, m.progress); if (m.state === 'moved') { live = false; } ctx.bus?.emit('room-state', room); }
    else if (m.type === 'room') { if (!m.early) lensSeen(m.lens); learned(m); }
    else if (m.type === 'heal') { m = without(m); colour(m.rgb, m.w, m.h); if (m.hf) { if (!dirty) { if (oldD?.image.width !== m.w || oldD?.image.height !== m.h) { oldD?.dispose(); oldD = depthTexture(m.w, m.h); } oldD.image.data.set(room.bgDepthTex.image.data); oldD.needsUpdate = true; partial = true; } room.bg = m.d; putFlipped(room.bgDepthTex, m.d, m.w, m.h); room.hf = hfOf(m.hf); dirty = 1; } }
    else if (m.type === 'relief') curve(m); else if (m.type === 'live') { if (!guide || guide.image.width !== m.mw || guide.image.height !== m.mh) { guide?.dispose(); guide = new THREE.DataTexture(new Uint8Array(m.mw * m.mh * 4), m.mw, m.mh); guide.minFilter = guide.magFilter = THREE.NearestFilter; }
      if (room.depthTex.image.width !== m.mw || room.depthTex.image.height !== m.mh) { room.depthTex.dispose(); room.depthTex = depthTexture(m.mw, m.mh); }
      putFlipped(room.depthTex, m.z, m.mw, m.mh); putFlipped(guide, m.rgba, m.mw, m.mh, 4); room.live = m.z; state.u.gain.value.fromArray(m.gain); live = true; im.stats.ms = m.ms; im.stats.any = m.any; im.stats.out = m.out; im.stats.liveId = m.id; }
    else if (m.type === 'done') { busy = 0; if (m.quiet) { live = false; state.u.gain.value.fromArray(m.gain); } im.stats.worker = m.ms; im.stats.changed = m.changed; const f = waiters; waiters = []; f.forEach(a => a()); }
    else if (m.type === 'error') { console.error('room worker:', m.error); ctx.errors?.push('room: ' + m.error); if (!loaded) fail(m.error); }
  };
  w0.onerror = e => { ctx.errors?.push('room worker: ' + e.message); fail(e.message); };
  const fail = e => { if (failed) return; failed = e; busy = 0; const f = waiters; waiters = []; f.forEach(a => a()); room.error = e; standIn(); room.state = 'ready'; room.progress = 1; };      // no depth model here: a plain guess keeps the hologram alive in mid-air
  const standIn = () => { const w = ctx.source?.small?.width || 640, h = ctx.source?.small?.height || 360; sizeState(w, h); room.setBackground(new Float32Array(w * h).fill(2.5), w, h, 45, -8 * deg); putFlipped(room.depthTex, room.bg, room.depthTex.image.width, room.depthTex.image.height); dirty = 1; };
  standIn(); W = 0;
  const src = ctx.source, up = Math.max(1, (src?.w || 1280) / (src?.small?.width || 640));
  w0.postMessage({ type: 'init', fov: fovFix, up, rich: q.get('rich') || undefined, fast: q.get('fast') || undefined, long: +q.get('long') || undefined });
  const onSource = () => { if (!failed) { w0.postMessage({ type: 'relearn' }); reset = 1; avgN = 0; live = false; room.state = 'learning'; room.progress = 0; } }; ctx.bus?.on?.('source-size', onSource);
  im.relearn = onSource;
  const fixed = q.has('t0');
  // where the tracker sees slow, sure hands: picture place (from the top left) and distance along the view
  // A webcam keeps its lens: every learning adds one reading to what is known about this camera. A webcam starts from what webcams are (about 43 degrees tall, softly); a clip starts from nothing.
  const WEBCAM = { m: Math.log(Math.tan(21.5 * deg)), w: 1 / .2 ** 2 }, lensKey = () => src?.kind === 'camera' && src.label ? 'desk-hologram.lens.' + src.label : null;
  const lens = () => { const k = lensKey(); if (src?.kind !== 'camera') return { m: 0, w: 0 }; let L = null; try { L = JSON.parse(localStorage.getItem(k)); } catch {} return Number.isFinite(L?.m) && L.w > 0 ? L : WEBCAM; };
  const lensSeen = m => { const k = lensKey(); if (!k || !Number.isFinite(m)) return; const L = lens(), w = 70, W = L.w + w; try { localStorage.setItem(k, JSON.stringify({ m: (L.m * L.w + m * w) / W, w: Math.min(W, 420) })); } catch {} };
  const p = new THREE.Vector3(), seenHands = c => { const out = []; for (const h of c.hands?.list ?? []) { if (!h.present || !(h.confidence > .6) || h.palm.vel.length() > .5) continue; for (const j of [0, 5, 9, 13, 17]) { p.copy(h.joints[j]).applyMatrix4(c.camera.matrixWorldInverse); const z = -p.z; if (!(z > .12 && z < 3)) continue; p.applyMatrix4(c.camera.projectionMatrix); out.push([(p.x + 1) / 2, (1 - p.y) / 2, z]); } } return out; };
  let asked = 0; im.update = c => {
    const s = c.source?.latest, small = c.frame.small; if (!s || busy || failed || s.id === sent || !small?.width) return; if (!loaded && !fixed && warm++ > 0) return;
    if (!fixed && room.state === 'ready' && c.person?.here) { const n = performance.now(); if (n - asked < (c.hands?.list?.some(h => h.present) ? 70 : 170)) return; asked = n; }      // your outline carries the edge now; the shape of your face can wait, so the outline gets the graphics card
    busy = 1; sent = s.id; const t = c.t, id = s.id, hands = seenHands(c); im.pending = createImageBitmap(small).then(bitmap => w0.postMessage({ type: 'frame', bitmap, id, t, hands, you: !!ctx.person?.here, lens: room.state === 'ready' ? undefined : lens(), exact: fixed }, [bitmap])).catch(() => { busy = 0; });
  };
  im.settle = () => busy ? new Promise(ok => waiters.push(ok)) : undefined;
  im.compose = c => {
    const f = c.frame.tex; if (!f || !room.bgDepthTex) return; sizeFull();
    // slow average of the picture = clean guide for edges; stops at pixels that are covered
    if (c.frame.fresh || !avgN) { if (avgN < 40 || dirty) { avg.reverse(); slow.u.F.value = f; slow.u.P.value = avg[1].texture; slow.u.M.value = S?.[0].texture ?? null; slow.u.u.value = room.state === 'ready' && S ? 1 : 0; slow.u.k.value = 1 / Math.min(++avgN, 20); slow.render(R, avg[0]); } }
    if (dirty && room.bgColorTex) { sharp.u.D.value = room.bgDepthTex; sharp.u.C.value = room.bgColorTex; sharp.u.F.value = room.bgColorTex && room.state === 'ready' ? avg[0].texture : f; sharp.u.px.value.set(1 / room.bgDepthTex.image.width, 1 / room.bgDepthTex.image.height); sharp.u.keep.value = partial ? 1 : 0; sharp.u.O.value = partial ? oldD : room.bgDepthTex; sharp.u.P.value = full.texture; sharp.render(R, fullB); [full, fullB] = [fullB, full]; dirty = 0; partial = false; }
    const ok = S && room.state === 'ready' && !failed;
    if (ok && im.shown !== c.frame.id) { im.shown = c.frame.id; S.reverse(); const u = state.u, n = room.camera.noise; u.F.value = f; u.C.value = room.bgColorTex; u.D.value = room.bgDepthTex; u.L.value = room.depthTex; u.G.value = guide; u.P.value = S[1].texture; u.px.value.set(1 / W, 1 / H); u.lpx.value.set(1 / room.depthTex.image.width, 1 / room.depthTex.image.height); u.noise.value.set(n.a, n.b, 0); u.hasLive.value = live && guide ? 1 : 0; u.reset.value = reset; state.render(R, S[0]); reset = 0; }
    const u = fin.u; u.F.value = f; u.S.value = S?.[0].texture ?? null; u.B.value = full.texture; u.H.value = room.hand.rt.texture; u.px.value.set(1 / (W || 1), 1 / (H || 1)); u.ready.value = ok ? 1 : 0;
    const you = ctx.person?.here && relief && room.bg ? ctx.person : null; fin.render(R, you ? plain : room.depthRT); room.you = !!you; if (!you) return;
    if (raw && filledFor !== you.stay && room.state === 'ready') { const m = without(raw); colour(m.rgb, m.w, m.h); room.bg = m.d; putFlipped(room.bgDepthTex, m.d, m.w, m.h); dirty = 1; reset = 1; }
    const y = youPass.u; y.D.value = plain.texture; y.Y.value = you.tex; y.R.value = relief; y.zy.value = you.z; y.mid.value = reliefMid; youPass.render(R, room.depthRT);
    const b = backPass.u; b.D.value = plain.texture; b.B.value = full.texture; b.Y.value = you.tex; backPass.render(R, room.backRT);
  };
  im.dispose = () => { w0.terminate(); plain?.dispose(); room.backRT?.dispose(); relief?.dispose(); full?.dispose(); fullB?.dispose(); oldD?.dispose(); avg?.forEach(t => t.dispose()); S?.forEach(t => t.dispose()); };
  room.stats = im.stats; return im;
}
