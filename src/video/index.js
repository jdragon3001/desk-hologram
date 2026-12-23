// Phone video: a solved clip (video/solve.py) stands in for the live room. Same engine, moving camera.
import * as THREE from 'three';
import { Pass, HandPass, rt, depthTexture } from '../room/passes.js';
import { localDesk, onDesk as deskAt } from './anchor.js';
const V = a => new THREE.Vector3(...a);
export async function upload(ctx, file, onProgress = () => {}) {
  const r = await fetch('/api/video/upload?name=' + encodeURIComponent(file.name || 'clip.mp4'), { method: 'POST', body: file }).then(r => r.json());
  if (r.error) throw new Error(r.error); return wait(r.id, onProgress);
}
export async function wait(id, onProgress = () => {}) {
  for (;;) { const j = await fetch('/api/video/job?id=' + encodeURIComponent(id)).then(r => r.json()); onProgress(j); if (j.state === 'done') return id; if (j.state === 'failed' || j.error) throw new Error(j.message || j.reason || j.error || 'This clip could not be solved.'); await new Promise(r => setTimeout(r, 700)); }
}
export async function openJob(ctx, id) {
  const base = `/media/jobs/${encodeURIComponent(id)}`, solve = await fetch(`${base}/solve.json`).then(r => { if (!r.ok) throw new Error('This clip is not solved yet.'); return r.json(); });
  await ctx.source.openClip(`${base}/frames.mp4`, { mirror: false, play: !ctx.params.has('t0'), max: 1920 });
  const old = ctx.room; ctx.room = createVideoRoom(ctx, base, solve); old?.dispose?.(); ctx.videoJob = { id, solve, base }; await ctx.room.settle();
  // a close-up of a few cups gets a small hologram, not one that fills the picture
  ctx.room.fit = b => { const f = solve.frames[0], d = ctx.room.spot.pos.distanceTo(V(f.pos)); if (b && solve.desk && d > .05) b.scale = Math.min(b.scale, Math.max(.3, .28 * d * Math.min(solve.w, solve.h) / 2 / f.fy / b.radius * b.scale)); }; ctx.room.fit(ctx.host?.focus);
  ctx.bus.emit('video-open', ctx.videoJob); return ctx.room;
}
export function createVideoRoom(ctx, base, S) {
  const F = S.frames, N = F.length, { w, h } = S.depth, bytes = w * h * 2, cache = new Map(), wait = new Map(), K = 48;
  const up = Math.min(1, 1920 / Math.max(S.w, S.h)), W = ctx.source.w, H = ctx.source.h;
  const room = { state: 'ready', progress: 1, fovY: 0, pitch: 0, depthTex: depthTexture(w, h), depthRT: rt(W, H, { type: THREE.FloatType, format: THREE.RGBAFormat }), bgColorTex: null, video: true, solve: S, i: 0,
    desk: S.desk ? { found: true, y: S.desk.y, center: V(S.desk.center), polygon: (S.desk.polygon ?? []).map(V), confidence: 1 } : null, walls: (S.walls ?? []).map(x => ({ point: V(x.point), normal: V(x.normal), extent: x.extent ?? 2 })),
    light: S.light ? { dir: V(S.light.dir), color: new THREE.Color(...S.light.color), ambient: new THREE.Color(...S.light.ambient), level: S.light.level ?? .3 } : { dir: V([.3, .8, .5]).normalize(), color: new THREE.Color(1, .95, .88), ambient: new THREE.Color(.35, .36, .4), level: .3 },
    camera: { noise: S.noise ?? { a: 1e-5, b: 4e-4 }, blur: S.blur ?? .8, black: S.black ?? .005 }, spot: { mode: S.desk ? 'desk' : 'air', pos: S.desk ? V(S.desk.center) : new THREE.Vector3() } };
  if (S.desk) { const c = S.desk.center, p = F[0].pos; room.spot.pos.y += localDesk(S.points, c[0], c[2], S.desk.y, Math.hypot(c[0] - p[0], S.desk.y - p[1], c[2] - p[2])).h; }   // the desk just there, not the plane as a whole
  room.bgDepthTex = room.depthTex; const hand = new HandPass(W, H);
  // chunked range reads of depth.bin (uint16 millimetres), top row first
  const load = c => { if (cache.has(c)) return cache.get(c); if (wait.has(c)) return wait.get(c);
    const a = c * K * bytes, b = Math.min(N, (c + 1) * K) * bytes - 1; const p = fetch(`${base}/depth.bin`, { headers: { Range: `bytes=${a}-${b}` } }).then(r => r.arrayBuffer()).then(x => { const u = new Uint16Array(x); cache.set(c, u); wait.delete(c); if (cache.size > 6) for (const k of cache.keys()) if (Math.abs(k - c) > 2) { cache.delete(k); break; } return u; }); wait.set(c, p); return p; };
  const index = t => Math.min(N - 1, Math.max(0, Math.floor((t ?? 0) * S.fps + 1e-3)));
  let shownDepth = -1;
  const putDepth = i => { const c = Math.floor(i / K), u = cache.get(c); load(c); if (c * K + K - i < 20 && c * K + K < N) load(c + 1); if (!u || shownDepth === i) return; shownDepth = i;
    const o = room.depthTex.image.data, off = (i - c * K) * w * h; for (let y = 0; y < h; y++) { const s = off + (h - 1 - y) * w, d = y * w; for (let x = 0; x < w; x++) o[d + x] = (u[s + x] || 20000) * .001; } room.depthTex.needsUpdate = true; };
  const pose = i => { const f = F[i], c = ctx.camera, n = c.near, r = c.far, k = 1; c.position.fromArray(f.pos); c.quaternion.fromArray(f.quat); c.aspect = S.w / S.h; c.fov = 2 * Math.atan(S.h / 2 / f.fy) * 180 / Math.PI;
    const l = -f.cx / f.fx * n, rr = (S.w - f.cx) / f.fx * n, t = f.cy / f.fy * n, b = -(S.h - f.cy) / f.fy * n; c.projectionMatrix.makePerspective(l, rr, t, b, n, r); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld(true); room.fovY = c.fov; room.i = i; };
  // depth edges follow the picture's edges: joint bilateral over the 5x5 low-resolution neighbours
  const pass = new Pass(`uniform sampler2D D, C, HT; uniform vec2 px;
    void main(){ vec3 c0=sqrt(texture(C,vUv).rgb); float s=0., W=0.; vec2 g=vUv/px-.5, b=floor(g);
      for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){ vec2 q=(b+vec2(x,y)+.5)*px; float d=texture(D,q).r; vec3 e=sqrt(texture(C,q).rgb)-c0; vec2 r=(q-vUv)/px; float k=exp(-dot(r,r)*.6-dot(e,e)*220.)+1e-6; s+=k/d; W+=k; }
      vec4 hd=texture(HT,vUv); float z=W/s, m=hd.r>0.?smoothstep(.4,.56,hd.g)*(1.-smoothstep(.15,.3,abs(hd.r-z))):0.;   // a tracked hand counts only where the solved depth agrees
      o=vec4(m>.5?hd.r:z,m,0.,1.); }`, { D: room.depthTex, C: null, HT: null, px: new THREE.Vector2(1 / w, 1 / h) });
  room.update = () => { pose(index(ctx.source.latest?.mediaTime)); if (!room.desk && !room.placed) { room.placed = true; ctx.camera.getWorldDirection(room.spot.pos).multiplyScalar(.8).add(ctx.camera.position); } };
  room.compose = () => { const i = index(ctx.frame.mediaTime); pose(i); putDepth(i); hand.render(ctx.renderer, ctx.camera, ctx.hands?.list); pass.u.C.value = ctx.frame.tex; pass.u.HT.value = hand.rt.texture; pass.render(ctx.renderer, room.depthRT); };
  room.settle = () => load(Math.floor(index(ctx.source.latest?.mediaTime) / K));
  const ray = new THREE.Vector3();
  room.raycast = (u, v) => { const x = Math.min(w - 1, u * w | 0), y = Math.min(h - 1, (1 - v) * h | 0), z = room.depthTex.image.data[y * w + x]; const cam = ctx.camera; ray.set(u * 2 - 1, 1 - v * 2, .5).applyMatrix4(cam.projectionMatrixInverse); ray.multiplyScalar(z / -ray.z); const point = ray.clone().applyMatrix4(cam.matrixWorld);
    const onDesk = room.desk && Math.abs(point.y - room.desk.y) < .03; if (onDesk) { const o = cam.matrixWorld.elements, d = point.clone(), q = [o[12], o[13], o[14]]; const a = deskAt(S.points, room.desk.y, q, [d.x - q[0], d.y - q[1], d.z - q[2]]); a ? point.fromArray(a) : point.setY(room.desk.y); }
    return { point, normal: new THREE.Vector3(0, 1, 0), kind: onDesk ? 'desk' : 'object' }; };
  room.heightAt = () => room.desk ? room.desk.y : -1e3;
  room.dispose = () => { cache.clear(); room.depthTex.dispose(); room.depthRT.dispose(); hand.rt.dispose(); };
  pose(0); return room;
}
// Render every frame of the solved clip exactly once and get an mp4 back.
export async function exportVideo(ctx, { onProgress = () => {}, signal } = {}) {
  const { id, solve: S } = ctx.videoJob, api = (p, b) => fetch('/api/video/export/' + p, { method: 'POST', body: b }).then(async r => { const j = await r.json(); if (j.error) throw new Error(j.error); return j; });
  const canvas = ctx.canvas, was = ctx.settings.outH; ctx.paused = true; ctx.source.video.pause(); ctx.settings.outH = Math.min(2160, S.h);
  try {
    await new Promise(r => setTimeout(r, 100)); await ctx.stepAt(.5 / S.fps, 0);
    const { id: ex } = await api(`begin?job=${encodeURIComponent(id)}&fps=${S.fps}&w=${canvas.width}&h=${canvas.height}`); let pend = Promise.resolve();
    for (let i = 0; i < S.frames.length; i++) { if (signal?.aborted) throw new Error('stopped'); await ctx.stepAt((i + .5) / S.fps, 1 / S.fps);
      const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', .96)); await pend; pend = api(`frame?id=${encodeURIComponent(ex)}`, blob); onProgress((i + 1) / S.frames.length); }
    await pend; return (await api(`end?id=${encodeURIComponent(ex)}`)).url;
  } finally { ctx.settings.outH = was; ctx.source.exact = undefined; ctx.paused = false; ctx.source.video.play().catch(() => {}); }
}
