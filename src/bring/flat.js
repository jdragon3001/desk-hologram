// Pictures, videos and splats as holograms you can hold.
import * as THREE from 'three';
const E = m => { const e = new Error(m); e.friendly = m; return e; }, V = (...a) => new THREE.Vector3(...a);
export async function splatDef(ctx, buf, x) {
  const S = await import('@sparkjsdev/spark'), T = S.SplatFileType ?? {}; let mesh, busy = false;
  try { mesh = new S.SplatMesh({ fileBytes: new Uint8Array(buf), fileType: { ply: T.PLY, splat: T.SPLAT, spz: T.SPZ, ksplat: T.KSPLAT, sog: T.PCSOGSZIP }[x] }); await mesh.initialized; } catch (e) { console.warn(e); throw E('This splat file could not be read. It may be damaged.'); }
  const b = mesh.getBoundingBox(true), c = b.getCenter(V()), z = b.getSize(V()), k = .22 / Math.max(z.x, z.y, z.z); if (!Number.isFinite(k)) throw E('This splat file is empty.');
  return { blurb: 'A captured thing, in the air', radius: .11, body: 'float', hover: .15, color: 0xd8c8b0, create(ctx) {
    if (!ctx.splats) { ctx.splats = new S.SparkRenderer({ renderer: ctx.renderer }); ctx.scene.add(ctx.splats); } const g = new THREE.Group(), m = busy ? new S.SplatMesh({ packedSplats: mesh.packedSplats }) : mesh; busy = true; m.scale.setScalar(k); m.rotation.x = Math.PI; m.position.set(-c.x * k, c.y * k, c.z * k); g.add(m); let q = 0, v = 0;
    return { object: g, emitters: [{ pos: V(), color: new THREE.Color(1, .95, .85), power: .06 }], update(ctx) { v += (-q * 140 - v * 6) * ctx.dt; q += v * ctx.dt; g.scale.set(1 - q * .5, 1 + q, 1 - q * .5); }, poke() { v -= 2.2; }, bounce(h) { v -= h * 2; }, snap() { v += 3; }, dispose() { g.remove(m); if (m === mesh) busy = false; } };
  } };
}
export async function imageDef(blob) {
  let src; try { src = await createImageBitmap(blob); } catch { src = new Image(); src.src = URL.createObjectURL(blob); try { await src.decode(); } catch { throw E('This picture could not be read.'); } }
  const w0 = src.width || 1024, h0 = src.height || 1024, k = Math.min(1, 2048 / Math.max(w0, h0)), w = Math.max(1, w0 * k | 0), h = Math.max(1, h0 * k | 0), c = new OffscreenCanvas(w, h); c.getContext('2d').drawImage(src, 0, 0, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return panel(t, w / h, 'A picture you can hold');
}
export async function screenDef(file) {
  const v = Object.assign(document.createElement('video'), { src: URL.createObjectURL(file), loop: true, playsInline: true, muted: true }); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(E('This video cannot be played here.')); });
  if (!v.videoWidth || !v.videoHeight) throw E('This video has sound but no picture.');
  const t = new THREE.VideoTexture(v); t.colorSpace = THREE.SRGBColorSpace; return panel(t, v.videoWidth / v.videoHeight, 'Tap to pause, swipe to seek', v);
}
const VS = `varying vec2 k; varying vec3 vN,vV; uniform float uB; uniform vec4 uT[10]; uniform int uTN; void main(){ k=uv; vec3 p=position; float a=p.x*uB; if(uB>.01){ p.z=(1.-cos(a))/uB; p.x=sin(a)/uB; } for(int i=0;i<uTN;i++){ vec3 d=p-uT[i].xyz; p.z-=uT[i].w*.018*exp(-dot(d.xy,d.xy)/.0012); } vN=normalize(normalMatrix*vec3(-sin(a),0.,cos(a))); vec4 m=modelViewMatrix*vec4(p,1.); vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }`;
export function panel(tex, asp, blurb, video) {
  const W = asp > 1 ? .26 : .26 * asp, H = W / asp;
  return { blurb, radius: Math.max(W, H) * .5, body: 'float', hover: .16, color: 0xd8dce6, create() {
    const u = { t: { value: tex }, uB: { value: 1.6 }, uT: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uTN: { value: 0 }, uG: { value: 1 } }, m = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 60, 34), new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: VS,
      fragmentShader: `uniform sampler2D t; uniform float uG; varying vec2 k; varying vec3 vN,vV; void main(){ vec4 c=texture2D(t,gl_FrontFacing?k:vec2(1.-k.x,k.y)); if(c.a<.02) discard; float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),3.); vec2 e=min(k,1.-k)*vec2(${asp.toFixed(3)},1.); float r=1.-smoothstep(.0,.006,min(e.x,e.y)); gl_FragColor=vec4((c.rgb*uG+vec3(.6,.75,1.)*(f*.25+r*.35))*c.a,c.a); }` })); let pop = 0, bv = 0; if (video) { video.users = (video.users ?? 0) + 1; video.play().catch(() => {}); }
    return { object: m, solids: [m], emitters: [{ pos: V(0, 0, .02), color: new THREE.Color(.8, .85, 1), power: .12 }], video,
      update(ctx, B) { let n = 0; for (const t of B.touches) if (n < 10 && t.depth > -.01) u.uT.value[n++].set(t.p.x, t.p.y, t.p.z, t.depth > 0 ? 1 : 0); u.uTN.value = n; pop *= Math.exp(-4 * ctx.dt); bv += ((1.6 - u.uB.value) * 90 - bv * 7) * ctx.dt; u.uB.value += bv * ctx.dt; if (B.stretch.amount > .01) B.scale = Math.min(3, Math.max(.4, B.scale * (1 + B.stretch.amount * ctx.dt * 1.2))); u.uG.value = (B.mood.asleep > .5 ? .7 : 1) + .5 * pop; },
      poke() { pop = 1; bv += 9; if (video) video.paused ? video.play() : video.pause(); }, spin(w) { if (video) video.currentTime = Math.max(0, Math.min(video.duration - .1, video.currentTime + Math.sign(w.y) * 5)); }, dispose() { m.geometry.dispose(); m.material.dispose(); if (video && --video.users <= 0) video.pause(); } };
  } };
}
