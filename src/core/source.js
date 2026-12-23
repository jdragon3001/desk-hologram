// The camera (or a clip) → a small ring of linear, already-mirrored frames, plus a small canvas for the ML workers.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const FS = `uniform sampler2D t; uniform float mir; varying vec2 vUv;
 vec3 lin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c)); }
 void main(){ vec2 u=vUv; if(mir>.5) u.x=1.-u.x; gl_FragColor=vec4(lin(clamp(texture2D(t,u).rgb,0.,1.)),1.); }`;
export async function createSource(ctx) {
  const { settings, renderer, bus } = ctx, N = 6;
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, loop: true, crossOrigin: 'anonymous' });
  const src = { video, kind: 'none', w: 1280, h: 720, mirror: true, ring: [], error: null, small: document.createElement('canvas'), latest: null };
  const vt = new THREE.VideoTexture(video); vt.colorSpace = THREE.NoColorSpace; vt.minFilter = vt.magFilter = THREE.LinearFilter; vt.generateMipmaps = false;
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { t: { value: vt }, mir: { value: 1 } }, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.Camera();
  let g = src.small.getContext('2d'), n = 0, dirty = false, tag = 0, mt = 0, stream = null;
  const arm = () => { const my = ++tag; const f = (_, m) => { if (my !== tag) return; dirty = true; mt = m.mediaTime; video.requestVideoFrameCallback(f); }; video.requestVideoFrameCallback(f); };
  let cap = 1280; function size() {
    const vw = video.videoWidth || 1280, vh = video.videoHeight || 720, k = Math.min(1, cap / Math.max(vw, vh));
    src.w = Math.round(vw * k / 2) * 2; src.h = Math.round(vh * k / 2) * 2;
    src.ring.forEach(r => r.rt.dispose());
    src.ring = Array.from({ length: N }, () => ({ id: -1, time: 0, rt: new THREE.WebGLRenderTarget(src.w, src.h, { type: THREE.HalfFloatType, depthBuffer: false }) }));
    const s = 640 / Math.max(src.w, src.h); src.small.width = Math.round(src.w * s); src.small.height = Math.round(src.h * s); g = src.small.getContext('2d');
    ctx.camera.aspect = src.w / src.h; ctx.camera.updateProjectionMatrix(); bus.emit('source-size', src);
  }
  const ready = () => new Promise((ok, no) => { if (video.readyState >= 2) ok(); else { video.addEventListener('loadeddata', ok, { once: true }); video.addEventListener('error', () => no(new Error('This video cannot be played.')), { once: true }); } });
  const drop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
  let turn = 0; // asked for twice at once: only the last one counts, the others are switched off again
  src.openCamera = async deviceId => { cap = 1280; const my = ++turn;
    drop(); src.error = null;
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, min: 24 } } })
        .catch(e => { if (e.name === 'OverconstrainedError') return navigator.mediaDevices.getUserMedia({ video: true }); throw e; });
      if (my !== turn) { got.getTracks().forEach(t => t.stop()); return; }
      stream = got; video.removeAttribute('src'); video.srcObject = stream; await video.play(); await ready();
      if (my !== turn) return; const track = got.getVideoTracks()[0]; src.label = track.label; track.addEventListener('ended', () => { if (stream !== got) return; src.error = 'ended'; bus.emit('source-lost', src); });
      src.kind = 'camera'; src.mirror = settings.mirror ?? true; size(); arm(); bus.emit('source', src);
    } catch (e) { if (my !== turn) return; src.kind = 'none'; src.error = e.name || String(e); bus.emit('source-error', src); }
  };
  src.openClip = async (url, { mirror = false, play = true, max = 1280 } = {}) => { cap = max;
    drop(); src.error = null; src.exact = undefined; video.srcObject = null; video.src = url;
    try { await ready(); if (play) await video.play().catch(() => {}); src.kind = 'clip'; src.mirror = mirror; size(); arm(); dirty = true; bus.emit('source', src); }
    catch (e) { src.kind = 'none'; src.error = e.message; bus.emit('source-error', src); }
  };
  src.seek = t => new Promise(ok => { const d = video.duration || 1; const x = Math.min(((t % d) + d) % d, d - 0.001); src.exact = x; if (Math.abs(video.currentTime - x) < 1e-4) { dirty = true; return ok(); }
    video.addEventListener('seeked', () => { dirty = true; ok(); }, { once: true }); video.currentTime = x; });
  // returns true when a new camera frame was taken in
  src.tick = (now) => {
    if (!dirty || video.readyState < 2 || !src.ring.length) return false;
    if (video.videoWidth && Math.abs(video.videoWidth / video.videoHeight - src.w / src.h) > .02) size();
    dirty = false; const slot = src.ring[n % N]; slot.id = n; slot.time = now; slot.mediaTime = src.exact ?? mt; n++;
    vt.needsUpdate = true; mat.uniforms.mir.value = src.mirror ? 1 : 0;
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(slot.rt); renderer.render(qs, qc); renderer.setRenderTarget(prev);
    g.setTransform(src.mirror ? -1 : 1, 0, 0, 1, src.mirror ? src.small.width : 0, 0); g.drawImage(video, 0, 0, src.small.width, src.small.height);
    src.latest = slot; return true;
  };
  // The frame to SHOW: the newest one the hand tracker has already answered for, so hologram and hand never separate.
  src.shown = (handId) => {
    if (!src.latest) return null; if (handId == null || !settings.sync) return src.latest;
    const want = Math.max(handId, src.latest.id - 4); return src.ring.find(r => r.id === want) || src.latest;
  };
  return src;
}
