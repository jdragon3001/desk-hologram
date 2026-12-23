// GPU threads: N curves of M points, pushed by fingers, drawn as hair-thin light with beaded dashes on them.
//
// Three steps per frame, all on the GPU:
//   1. rest   - your GLSL says where each point of each thread wants to be        (texture M x N)
//   2. sim    - a damped spring per point carries it away from that place and back (touch, ripples, throw)
//   3. draw   - ribbons and dashes read both textures; motion blur comes from the previous frame's textures
//
// You write only step 1, as GLSL (positions are BODY-LOCAL METRES):
//   vec4 threadRest(int id, float s, vec4 h)   s 0..1 along the thread, h = 4 random numbers per thread. Returns xyz, light 0..1 (-1 = never drawn as a thread, moves without inertia)
//   vec4 threadDash(int id, int layer, vec4 h) returns (place 0..1 on the thread, length m, radius m, light); light 0 hides it
import * as THREE from 'three';

export const MAX_TOUCH = 12, MAX_RIPPLE = 6;

const HASH = /* glsl */`
vec4 hash4(int id){ uvec4 v = uvec4(uint(id)+1u) * uvec4(1597334673u,3812015801u,2798796415u,1979697957u); v ^= v>>15u; v *= 2246822519u; v ^= v>>13u; v *= 3266489917u; v ^= v>>16u; return vec4(v) / 4294967296.; }
`;
const SAMPLE = /* glsl */`
uniform sampler2D tRest, tOff, tRest0, tOff0; uniform int uM;
vec3 P(int k,int id){ return texelFetch(tRest,ivec2(k,id),0).xyz + texelFetch(tOff,ivec2(k,id),0).xyz; }
vec3 P0(int k,int id){ return texelFetch(tRest0,ivec2(k,id),0).xyz + texelFetch(tOff0,ivec2(k,id),0).xyz; }
`;
const VIEW = /* glsl */`
uniform mat4 uPrevMVP; uniform vec2 uRes; uniform sampler2D tBack; uniform float uScene, uCover, uBold; uniform float uShutter, uBack, uDepthR, uAperture, uFocus, uMinPx, uSize;
float pxPerM(float w){ return projectionMatrix[1][1] * uRes.y * .5 * uSize / w; }
vec2 scr(vec4 c){ return c.xy / max(c.w,1e-4) * uRes * .5; }
float depthFade(vec4 c){ float zc = -(modelViewMatrix * vec4(0,0,0,1)).z; return mix(1., uBack, smoothstep(-uDepthR, uDepthR, (c.w - zc) / uSize)); }
float dayAt(vec4 c){ return uScene * texture(tBack, clamp(c.xy/max(c.w,1e-4)*.5+.5, 0., 1.)).r; }   // brightness of the room behind this point, 0..1
float boldAt(){ return uBold * uScene * texelFetch(tBack, ivec2(16,9), 0).g; }                                            // 0 in a dark room, 1 in a bright one: one eased number for the whole body
float coc(float w){ return uAperture * abs(1./w - 1./uFocus) * uRes.y; }
vec2 smear(vec4 c, vec3 prev){ vec4 q = uPrevMVP * vec4(prev,1); if (q.w < 1e-3) return vec2(0); vec2 v = (scr(c) - scr(q)) * uShutter; float l = length(v), m = uRes.y * .03; return l > m * 6. ? vec2(0) : v * min(1., m / max(l,1e-4)); }
`;

const FS_VERT = `void main(){ gl_Position = vec4(position.xy, 0., 1.); }`;
let fsScene, fsCam, fsMesh;
function pass(renderer, material, target) {
  if (!fsScene) {
    fsScene = new THREE.Scene(); fsScene.matrixWorldAutoUpdate = false; fsCam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    fsMesh = new THREE.Mesh(g); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
  }
  fsMesh.material = material; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam);
}
const dataRT = (w, h, count) => new THREE.WebGLRenderTarget(w, h, { count, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
const vec4s = n => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0));   // Vector4() alone has w = 1, and w is strength here: twelve ghost fingers

export function createThreads({
  count = 800, points = 32,
  shape,                                   // GLSL with threadRest and threadDash, plus any uniforms it declares
  uniforms = {},                           // those uniforms, live: change .value whenever you like
  dashLayers = 1,                          // dashes per thread; 0 = none
  width = .0007,                           // metres, thread thickness
  minPx = 1.15,                            // a thread is never drawn thinner than this; it gets fainter instead
  color = [1, .52, .67], hot = [1, .84, .74], tint = [.88, .4, .76], dim = color,   // linear; tint is mixed into some threads; dim colours the faintest light
  light = 1, dashLight = 1,
  glass = 0,                               // 0 = pure additive. >0: dashes bend and tint the picture behind them (call backdrop(tex) each frame)
  cover = 0,                               // >0: threads also cover what is behind them, more so where that is bright, so they still read in daylight
  bold = 0,                                // >0: in a bright room draw fewer, thicker, deeper coloured threads and solid beads; a dark room is untouched. Needs cover
  glows = 0,                               // number of soft light balls you place with api.glow[i].set(x,y,z,power)
  back = .45, depthR = .11,                // light of the far side; metres from centre over which it falls
  shutter = .5, aperture = 0, focus = 1,   // fraction of the frame the shutter is open; lens blur
  stiffness = 380, damping = 8, tension = 900, inertia = .6, cushion = .012, lean = 7, drag = 10, rippleSpeed = .6,
} = {}) {
  const N = count, M = points, group = new THREE.Group();
  const rest = [dataRT(M, N, 1), dataRT(M, N, 1)], sim = [dataRT(M, N, 2), dataRT(M, N, 2)];
  let ri = 0, si = 0, fresh = 2, time = 0;
  const touch = { pos: vec4s(MAX_TOUCH), vel: vec4s(MAX_TOUCH) }, rip = vec4s(MAX_RIPPLE), ripS = new Float32Array(MAX_RIPPLE); let ripN = 0;
  const slots = new Map();                 // touch key -> slot, so a finger that leaves fades instead of vanishing
  const col = c => new THREE.Color().setRGB(...(c.isColor ? c.toArray() : c));
  const shared = { ...uniforms };

  const restMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: FS_VERT, uniforms: { ...shared, uMf: { value: M } }, fragmentShader: /* glsl */`
    precision highp float; precision highp int; uniform float uMf; layout(location=0) out vec4 o; ${HASH} ${shape}
    void main(){ ivec2 c = ivec2(gl_FragCoord.xy); o = threadRest(c.y, float(c.x)/(uMf-1.), hash4(c.y)); }` });

  const simU = { tRest: { value: null }, tRest0: { value: null }, tOff: { value: null }, tVel: { value: null }, uDt: { value: 0 }, uTime: { value: 0 }, uM: { value: M }, uFresh: { value: 1 },
    uT: { value: touch.pos }, uTV: { value: touch.vel }, uRip: { value: rip }, uRipS: { value: ripS }, uAcc: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() }, uSpin: { value: new THREE.Vector3() },
    uK: { value: stiffness }, uD: { value: damping }, uTen: { value: tension }, uCushion: { value: cushion }, uLean: { value: lean }, uDrag: { value: drag }, uC: { value: rippleSpeed }, uInertia: { value: 0 } };
  const simMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: FS_VERT, uniforms: simU, fragmentShader: /* glsl */`
    precision highp float; precision highp int; layout(location=0) out vec4 oOff; layout(location=1) out vec4 oVel;
    uniform sampler2D tRest, tRest0, tOff, tVel; uniform int uM; uniform float uInertia, uDt, uTime, uFresh, uK, uD, uTen, uCushion, uLean, uDrag, uC, uRipS[${MAX_RIPPLE}];
    uniform vec4 uT[${MAX_TOUCH}], uTV[${MAX_TOUCH}], uRip[${MAX_RIPPLE}]; uniform vec3 uAcc, uWind, uSpin; ${HASH}
    void main(){
      ivec2 c = ivec2(gl_FragCoord.xy); vec4 h = hash4(c.y + 77777); vec4 O = texelFetch(tOff,c,0), V = texelFetch(tVel,c,0);
      vec3 base = texelFetch(tRest,c,0).xyz, o = O.xyz, v = V.xyz; float heat = O.w;
      if (uFresh > .5 || !(dot(o,o) < 1.) || !(dot(v,v) < 1e4)) { oOff = vec4(0); oVel = vec4(0); return; }
      vec4 was = texelFetch(tRest0,c,0), now = texelFetch(tRest,c,0); vec3 lag = was.xyz - base; float ll = length(lag); if (now.w >= 0.) o += lag * uInertia * min(1., .05/max(ll,1e-5));   // it has weight: a rest place that jumps is chased, never teleported to
      vec3 a = texelFetch(tOff,ivec2(max(c.x-1,0),c.y),0).xyz, b = texelFetch(tOff,ivec2(min(c.x+1,uM-1),c.y),0).xyz;
      float soft = mix(.45,1.35,h.x);                                             // every thread answers at its own pitch
      vec3 acc = (a + b - 2.*o) * uTen - uAcc * mix(.5,1.,h.y) - uWind * mix(3.,16.,h.z*h.z) - cross(uSpin, base) * 6.;
      vec3 p = base + o; float glow = 0.;
      for (int i=0;i<${MAX_RIPPLE};i++) { if (uRipS[i] <= 0.) continue;           // a poke: a ring of push runs outward
        vec3 d = p - uRip[i].xyz; float r = length(d), age = uTime - uRip[i].w, x = (r - uC*age) / .016, g = exp(-x*x) * uRipS[i] * exp(-age*3.2);
        acc += d / max(r,1e-4) * g * 12.; glow += g * .7; }
      for (int i=0;i<${MAX_TOUCH};i++) { float on = uTV[i].w; if (on <= 0.) continue;
        vec3 d = p - uT[i].xyz; float r = length(d); vec3 n = d / max(r,1e-4); float R = uT[i].w, rc = R + uCushion;
        float q = clamp((rc*1.9 - r) / (rc*.9), 0., 1.);                          // dragged along by a finger sliding past
        v += (uTV[i].xyz - v) * q * (1. - exp(-uDrag*uDt)) * on;
        float far = r - rc; acc -= n * uLean * on * smoothstep(0.,.008,far) * exp(-max(far,0.)/.026) * mix(.5,1.5,h.w);   // static hair
        glow += on * exp(-max(r-R,0.)/.012) * .8; }
      acc -= uK * soft * o; v = (v + acc*uDt) * exp(-uD*uDt); o += v*uDt; p = base + o;
      for (int i=0;i<${MAX_TOUCH};i++) { float on = uTV[i].w; if (on <= 0.) continue;   // never through the finger
        vec3 d = p - uT[i].xyz; float r = length(d), rc = uT[i].w + uCushion * mix(.4,1.4,h.y); if (r >= rc) continue;
        vec3 n = r > 1e-4 ? d/r : normalize(h.xyz-.5); float pen = rc - r, f = r < uT[i].w ? 1. : pow(pen/uCushion, .5);
        vec3 m = n * pen * clamp(f,0.,1.) * (1. - exp(-55.*uDt)) * on; o += m; p += m; v += m / max(uDt,.004) * .12; }
      float len = length(o); if (len > .16) { o *= .16/len; v *= .5; }
      heat = max(heat * exp(-uDt*2.6), min(glow,1.6));
      oOff = vec4(o, heat); oVel = vec4(v, 0);
    }` });

  const drawU = { ...shared, tRest: { value: null }, tOff: { value: null }, tRest0: { value: null }, tOff0: { value: null }, uM: { value: M }, uPrevMVP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1, 1) },
    uShutter: { value: shutter }, uBack: { value: back }, uDepthR: { value: depthR }, uAperture: { value: aperture }, uFocus: { value: focus }, uMinPx: { value: minPx }, uSize: { value: 1 },
    uWidth: { value: width }, uColor: { value: col(color) }, uHot: { value: col(hot) }, uTint: { value: col(tint) }, uDim: { value: col(dim) }, uRush: { value: 0 }, uSpark: { value: new THREE.Vector4(0, 0, 0, 0) }, uLight: { value: light }, uDashLight: { value: dashLight }, uGlass: { value: glass }, uCover: { value: cover }, uBold: { value: bold }, tBack: { value: null }, tScene: { value: null }, uScene: { value: 0 }, uGlow: { value: vec4s(Math.max(glows, 1)) }, uGlowR: { value: .02 }, uNow: { value: 0 } };
  const blend = { glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

  const ribbonMat = new THREE.ShaderMaterial({ ...blend, uniforms: drawU, vertexShader: /* glsl */`
    precision highp int; uniform float uWidth; out vec4 vK; out vec3 vC; out vec2 vX; ${HASH} ${SAMPLE} ${VIEW} uniform vec3 uColor, uHot, uTint, uDim;
    void main(){
      int id = gl_InstanceID, k = gl_VertexID >> 1; float side = float(gl_VertexID & 1)*2. - 1.; vec4 h = hash4(id);
      vec4 R = max(texelFetch(tRest,ivec2(k,id),0), vec4(-9,-9,-9,0)), O = texelFetch(tOff,ivec2(k,id),0); vec3 p = R.xyz + O.xyz;
      vec4 c = projectionMatrix * modelViewMatrix * vec4(p,1); vec3 vC0; vC = vec3(0); vK = vec4(0); vX = vec2(0,1);
      if (R.w <= .001 && O.w <= 0. || c.w < .02) { gl_Position = vec4(2,2,2,1); return; }
      float bd = boldAt(), keep = 1. - smoothstep(-.12, 0., fract(float(id)*.61803399) - mix(1.13,.30,bd)); if (keep <= .003) { gl_Position = vec4(2,2,2,1); return; }   // a bright room thins the hair so each one can be seen
      vec2 a = scr(projectionMatrix*modelViewMatrix*vec4(P(max(k-1,0),id),1)), b = scr(projectionMatrix*modelViewMatrix*vec4(P(min(k+1,uM-1),id),1));
      vec2 t = b - a; float l = length(t); t = l > 1e-3 ? t/l : vec2(1,0); vec2 n = vec2(-t.y,t.x);
      float w = uWidth * mix(.7,1.3,h.z) * .5 * pxPerM(c.w) * (1. + 1.1*bd), mn = uMinPx*.5*(1. + .35*bd), W = max(w,mn);
      float blur = abs(dot(smear(c,P0(k,id)),n))*.5 + coc(c.w); blur = mix(blur, min(blur, 1.5*W), bd); float B = W + blur;
      vX = vec2(side*(B+1.), B);
      vec3 col = mix(uDim, mix(uColor, uTint, step(.72,h.w)*.6), smoothstep(.1,1.1,R.w + O.w)); col = mix(col, uHot, clamp(O.w*.7,0.,.8));
      float day = dayAt(c), near = smoothstep(.02,.06,c.w), one = min(w/B,1.);
      vC0 = col; vC = col * R.w * (w / B) * depthFade(c) * (.34 + 1.9*pow(h.y,4.)) * (1. + O.w*2.2) * near; col = mix(col, uHot, smoothstep(1.4,4.,R.w)); vC *= col/max(vC0,vec3(1e-3));
      float al = clamp(R.w*1.5 + .35*day*step(.02,R.w),0.,1.) * min(one*1.8,1.) * mix(.65,1.,h.y) * near * uCover * day; vec3 ink = pow(col, vec3(2.4)) * .42 * day;
      if (bd > 0.) {                                                                // deep ink on a light wall, bright thread on a dark shirt, both nearly solid
        vec3 deep = mix(mix(vec3(.50,.012,.20), vec3(.20,.015,.42), step(.62,h.w)), vec3(.62,.05,.06), step(.9,h.w)), pale = mix(vec3(.95,.30,.66), vec3(.62,.36,.98), step(.62,h.w));
        float knot = smoothstep(1.2,3.2,R.w), al2 = clamp(R.w*2.2,0.,1.) * min(one*1.6,1.) * mix(.45,1.,h.y) * near * uCover;
        ink = mix(ink, mix(mix(pale, deep, smoothstep(.12,.6,day)), uHot, knot*.8), bd); al = mix(al, al2, bd); vC *= mix(1., mix(.7,.25,day), bd); }
      vC *= keep; vK = vec4(ink, al*keep);
      c.xy += n * vX.x / uRes * 2. * c.w; gl_Position = c;
    }`, fragmentShader: /* glsl */`
    precision highp float; in vec3 vC; in vec4 vK; in vec2 vX; uniform float uLight; out vec4 o;
    void main(){ float c = 1.-smoothstep(max(vX.y-.7,-.35), vX.y+.7, abs(vX.x)), a = vK.a*c; o = vec4(vC*uLight*c + vK.rgb*a, a); }` });
  const rg = new THREE.InstancedBufferGeometry(), idx = [];
  for (let k = 0; k < M - 1; k++) idx.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 2, 2 * k + 1, 2 * k + 3);
  rg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(M * 6), 3)); rg.setIndex(idx); rg.instanceCount = N;
  const ribbons = new THREE.Mesh(rg, ribbonMat); ribbons.frustumCulled = false; ribbons.renderOrder = 10; group.add(ribbons);

  let dashes = null, dashMat = null;
  if (dashLayers > 0) {
    dashMat = new THREE.ShaderMaterial({ ...blend, uniforms: drawU, vertexShader: /* glsl */`
      precision highp int; ${HASH} ${SAMPLE} ${VIEW} uniform vec3 uColor, uHot, uTint; uniform float uNow, uRush; uniform vec4 uSpark, uGlow[${Math.max(glows, 1)}]; out vec4 vSolid; out float vDay, vBold; out vec3 vT; out vec3 vC; out vec2 vX; out vec4 vD; out float vG;
      vec3 at(float u,int id,out float heat){ float x = clamp(u,0.,1.)*float(uM-1); int k = min(int(x),uM-2); float f = x-float(k); vec4 a=texelFetch(tOff,ivec2(k,id),0), b=texelFetch(tOff,ivec2(k+1,id),0); heat=mix(a.w,b.w,f); return mix(texelFetch(tRest,ivec2(k,id),0).xyz+a.xyz, texelFetch(tRest,ivec2(k+1,id),0).xyz+b.xyz, f); }
      ${shape}
      void main(){
        int layer = gl_InstanceID / ${N}, id = gl_InstanceID - layer*${N}; vec4 h = hash4(id), g = hash4(id + layer*${N} + 424242);
        vec4 D = threadDash(id, layer, h); vC = vec3(0); vX = vec2(0); vD = vec4(1); vG = 0.; vDay = 0.; vBold = boldAt(); vSolid = vec4(0); vT = vec3(1,0,0); gl_Position = vec4(2,2,2,1);
        float heat, q; vec3 p = at(D.x,id,heat); if (D.w <= .002) return;
        vec4 b = hash4(id*5 + layer*3571 + 90001); float stay = 1. - smoothstep(-.08, 0., b.w - mix(1.09,.66,vBold)); if (stay <= .003) return;   // a third fewer in a bright room, so the threads show between them
        D.y *= mix(1., mix(.4,2.1,b.x*b.x), vBold); D.z *= mix(1., mix(1.1,.7,b.x*b.x), vBold);
        vec3 e = at(D.x+.012,id,q) - at(D.x-.012,id,q); float el = length(e); e = el > 1e-6 ? e/el : vec3(1,0,0); e = normalize(e + (g.zxy-.5) * .75);
        vec3 kick = normalize(g.xyz-.5) * heat*heat * .008 * (1.+sin(uNow*23.+g.w*40.)*.3); p += kick;                     // a touched dash jumps
        e = normalize(e + (g.yzw-.5) * heat * 1.2);
        vec4 c = projectionMatrix*modelViewMatrix*vec4(p,1), ca = projectionMatrix*modelViewMatrix*vec4(p-e*D.y*.5,1), cb = projectionMatrix*modelViewMatrix*vec4(p+e*D.y*.5,1);
        if (min(c.w,min(ca.w,cb.w)) < .02) return;
        vec2 t = scr(cb)-scr(ca); float l = length(t); t = l > 1e-3 ? t/l : vec2(1,0); vec2 n = vec2(-t.y,t.x);
        float r = D.z * pxPerM(c.w) , R = max(r,.75), L = max(l*.5 - r, 0.);
        float x = D.x*float(uM-1); int k = clamp(int(x+.5),0,uM-1); vec2 v = smear(c, P0(k,id)+kick + (p-kick-P(k,id)));
        float bx = abs(dot(v,t))*.5 + min(el/.024*uRush*uShutter*.5*pxPerM(c.w), R*3.), by = min(abs(dot(v,n))*.5, R*.45) + coc(c.w);
        vec2 s = vec2(position.x,position.y), ext = vec2(L+R+bx+1.5, R+by+1.5);
        vX = s*ext; vD = vec4(L+bx, R+by, bx/max(R,1.), vBold > .5 ? clamp(floor((L+R)/R*.85 + .5), 1., 7.) : floor(2.5 + g.x*2.)); vG = min(r/.75,1.) * (r > 1.5 ? 1. : .8) * stay;
        if (vBold > 0.) {                                                            // no two alike, and lit from the burst: bright beside the finger and the knots, dark further out
          float lit = uSpark.w * exp(-distance(p,uSpark.xyz)/.045); for (int i=0;i<${Math.max(glows, 1)};i++) lit += min(uGlow[i].w,1.) * .8 * exp(-distance(p,uGlow[i].xyz)/.035); lit = min(lit,1.3);
          float day = dayAt(c), hotOne = 1.-step(.13,b.y); vec3 c0 = b.y < .13 ? vec3(1.,.86,.80) : b.y < .38 ? vec3(.42,.02,.20) : b.y < .50 ? vec3(.36,.16,.80) : mix(vec3(.90,.30,.58), vec3(.72,.12,.40), b.z);
          c0 *= mix(vec3(1), vec3(.92,.45,.72), day*(1.-hotOne)) * mix(.6,1.15,g.z) * mix(.55,1.35,min(lit,1.)); vSolid = vec4(mix(c0, uHot, .6*smoothstep(.45,1.2,lit)), max(hotOne*.8, smoothstep(.35,1.1,lit))); }
        float spark = g.y > .93 ? 3.2 : 1.; float sweep = (L+R)*R / ((L+R+bx)*(R+by));
        vec3 col = mix(uColor, uTint, .35 + .6*step(.5,h.w)); col = mix(col, uHot, clamp((spark-1.)*.3 + heat*.6,0.,.85));
        vC = col * D.w * sweep * depthFade(c) * (.35 + 2.4*pow(g.z,4.)) * spark * (1.+heat*1.7) * min(r/.75,1.) * stay;
        vDay = dayAt(c); vT = vec3(t, min(D.w,1.)); c.xy += (t*vX.x + n*vX.y) / uRes * 2. * c.w; gl_Position = c;
      }`, fragmentShader: /* glsl */`
      precision highp float; in vec3 vC; in vec2 vX; in vec4 vD; in float vG, vDay, vBold; in vec4 vSolid; in vec3 vT; uniform vec3 uColor, uHot; uniform vec2 uRes; uniform sampler2D tScene; uniform float uScene; uniform float uDashLight, uGlass; out vec4 o;
      void main(){
        float L = vD.x, R = vD.y; vec2 q = vec2(max(abs(vX.x)-L,0.), vX.y); float d = length(q); float cov = 1.-smoothstep(max(R-.7,0.), R+.7, d); if (cov <= 0.) discard;
        float n = vD.w, pitch = 2.*(L+R)/n, bx = (fract((vX.x+L+R)/pitch)-.5)*pitch;                                       // beads
        vec2 m = vec2(bx, vX.y)/R; float rr = min(dot(m,m),1.), z = sqrt(1.-rr), seen = smoothstep(1.2,3.5,R)*(1.-clamp(vD.z,0.,1.));
        float rim = pow(1.-z,2.2), spec = pow(max(dot(vec3(m,z), normalize(vec3(-.35,.55,.75))),0.),18.);
        float bead = mix(1., .3 + 1.1*rim + 5.*spec + .5*z*z, seen) * mix(1., 1.-.5*smoothstep(.55,1.,rr), .7);
        float a = uGlass * uScene * mix(.55,.9,vDay) * cov * vG * vT.z * (1.-.55*clamp(vD.z,0.,1.)); vec2 bend = (vT.xy*m.x + vec2(-vT.y,vT.x)*m.y) * R * (1.6*rr + .4) * seen;
        vec3 room = texture(tScene, clamp((gl_FragCoord.xy - bend*2.2)/uRes,0.,1.)).rgb, body = room * mix(vec3(1), vec3(.86,.5,.66)*(1.-.55*rim*seen), mix(.55,1.,vDay));
        if (vBold > 0.) {                                                           // milk glass with a dark edge: solid in daylight
          float a2 = cov * vG * smoothstep(0.,.35,vT.z) * (1.-.4*clamp(vD.z,0.,1.)); vec3 solid = vSolid.rgb * (.7 + .5*z*z); solid = mix(solid, vSolid.rgb*vec3(.34,.16,.30), rim*seen); solid += uHot * vSolid.a * pow(z,5.) * mix(.25,.7,seen);
          body = mix(body, solid, vBold); a = mix(a, a2*.94, vBold); }
        o = vec4(vC * uDashLight * cov * bead * mix(1.,1.25,vDay) * (1.-.35*vBold) + body * a, a);
      }` });
    const dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); dg.instanceCount = N * dashLayers;
    dashes = new THREE.Mesh(dg, dashMat); dashes.frustumCulled = false; dashes.renderOrder = 11; group.add(dashes);
  }

  let glowMesh = null, glowMat = null;
  if (glows > 0) {
    glowMat = new THREE.ShaderMaterial({ ...blend, uniforms: drawU, vertexShader: /* glsl */`
      precision highp int; ${VIEW} uniform vec4 uGlow[${glows}]; uniform float uGlowR; out vec2 vX; out float vP, vBold;
      void main(){ vec4 g = uGlow[gl_InstanceID], c = modelViewMatrix * vec4(g.xyz,1); vX = position.xy; vP = g.w; vBold = boldAt(); if (g.w <= .001) { gl_Position = vec4(2,2,2,1); return; }
        c.xy += position.xy * uGlowR * 4. * uSize * (.7+.3*min(g.w,2.)); c.z += .02*uSize; gl_Position = projectionMatrix * c; }`, fragmentShader: /* glsl */`
      precision highp float; in vec2 vX; in float vP, vBold; uniform vec3 uColor, uHot; out vec4 o;
      void main(){ float r = length(vX)*4.; if (r > 4.) discard; float e = smoothstep(4.,1.5,r), core = exp(-r*r*7.), halo = .055/(r*r+.16)*e*e; float p = min(vP,1.), ring = exp(-r*r*2.2)*.8*p*vBold, k = exp(-r*r*6.)*p*vBold, a = max(ring,k);
        o = vec4((uHot*core*.9 + uColor*halo*(1.-.75*vBold)) * vP + mix(vec3(.85,.06,.24), uHot, k/max(a,1e-3))*a, a); }` });
    const gg = new THREE.InstancedBufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); gg.setIndex([0, 1, 2, 0, 2, 3]); gg.instanceCount = glows;
    glowMesh = new THREE.Mesh(gg, glowMat); glowMesh.frustumCulled = false; glowMesh.renderOrder = 12; group.add(glowMesh);
  }
  const box = new THREE.Vector4(.5, .5, .2, .3), boxAt = new THREE.Vector4(); let boxW = 0;   // where the body is on the screen: centre, half size
  // A small blurred picture of how bright the room is, for daylight cover.
  const backRT = glass || cover ? [0, 1].map(() => new THREE.WebGLRenderTarget(32, 18, { type: THREE.HalfFloatType, depthBuffer: false })) : null; let bi = 0, backFresh = true;
  const backMat = backRT && new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: FS_VERT, uniforms: { t: { value: null }, was: { value: null }, k: { value: 1 }, box: { value: box } }, fragmentShader: `precision highp float; uniform sampler2D t, was; uniform float k; uniform vec4 box; out vec4 o;
    void main(){ vec2 u = gl_FragCoord.xy/vec2(32.,18.); float s = 0.; for (int y=0;y<6;y++) for (int x=0;x<6;x++) s += dot(texture(t, u + (vec2(x,y)-2.5)/vec2(110.,62.)).rgb, vec3(.2126,.7152,.0722)); s /= 36.;
      float w = 0.; for (int y=0;y<8;y++) for (int x=0;x<8;x++) w += dot(texture(t, clamp(box.xy + (vec2(x,y)-3.5)/3.5*box.zw, .01, .99)).rgb, vec3(.2126,.7152,.0722)); w /= 64.;   // the room behind the whole body
      vec2 was0 = texelFetch(was, ivec2(gl_FragCoord.xy), 0).rg; o = vec4(mix(texture(was,u).r, smoothstep(.03,.45,s), k), mix(was0.g, smoothstep(.03,.12,w), k), 0, 1); }` });

  // Each camera keeps its own last matrix, so blur is right whoever renders it and however often.
  const cams = new WeakMap(), size = new THREE.Vector2(), scl = new THREE.Vector3(); let stamp = 0;
  function before(renderer, scene, camera) {
    const rt = renderer.getRenderTarget(); rt ? drawU.uRes.value.set(rt.width, rt.height) : drawU.uRes.value.copy(renderer.getDrawingBufferSize(size));
    drawU.uSize.value = scl.setFromMatrixScale(group.matrixWorld).x;
    let c = cams.get(camera); if (!c) cams.set(camera, c = { cur: new THREE.Matrix4(), prev: new THREE.Matrix4(), stamp: -9 });
    if (c.stamp !== stamp) { const gap = stamp - c.stamp; c.prev.copy(c.cur); c.cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld); if (gap > 1 || fresh > 0) c.prev.copy(c.cur); c.stamp = stamp; }
    if (bold && camera.isPerspectiveCamera && drawU.uRes.value.x >= boxW) { boxW = drawU.uRes.value.x; const p = boxAt.set(0, 0, 0, 1).applyMatrix4(c.cur); if (p.w > .02) { const h = camera.projectionMatrix.elements[5] * drawU.uSize.value * depthR / p.w * .5; box.set(p.x / p.w * .5 + .5, p.y / p.w * .5 + .5, h / camera.aspect, h); } }
    drawU.uPrevMVP.value.copy(c.prev);
  }
  for (const m of [ribbons, dashes, glowMesh]) if (m) m.onBeforeRender = before;

  const api = {
    inertia, object: group, ribbons, dashes, uniforms: shared, style: drawU, physics: simU, count: N, points: M,
    /** Feed body.touches (or any list of {key,p,v,r,near,depth}). Call once per frame, before update. */
    touches(list, dt = 1 / 60) {
      for (const s of slots.values()) s.live = false;
      for (const t of list || []) {
        if (t.justEnded) continue; let s = slots.get(t.key);
        if (!s) { let i = 0; const used = new Set([...slots.values()].map(s => s.i)); while (used.has(i)) i++; if (i >= MAX_TOUCH) continue; slots.set(t.key, s = { i, on: 0 }); }
        s.live = true; const on = t.depth > 0 ? 1 : Math.min(1, Math.max(0, t.near ?? 1)); s.on = Math.max(on, s.on - dt * 8);
        touch.pos[s.i].set(t.p.x, t.p.y, t.p.z, t.r ?? .008); touch.vel[s.i].set(t.v?.x || 0, t.v?.y || 0, t.v?.z || 0, s.on);
      }
      const sp = drawU.uSpark.value; let top = null; for (const s of slots.values()) if (s.live && (!top || s.on > top.on)) top = s; sp.w = Math.max(0, sp.w - dt * 1.4);   // where the light of a touch sits; it lingers after the finger has gone
      if (top && top.on >= sp.w) { const q = touch.pos[top.i]; sp.set(q.x, q.y, q.z, top.on); }
      for (const [k, s] of slots) if (!s.live) { s.on -= dt * 14; touch.vel[s.i].w = Math.max(0, s.on); if (s.on <= 0) slots.delete(k); }
    },
    /** A ring that runs outward from p (local metres). strength ~1 = a firm poke. */
    ripple(p, strength = 1) { const i = ripN++ % MAX_RIPPLE; rip[i].set(p.x, p.y, p.z, time); ripS[i] = strength; drawU.uSpark.value.set(p.x, p.y, p.z, Math.min(1.2, .6 + strength * .5)); },
    /** Run rest + sim. motion: { acc, vel, spin } of the body in local axes (m/s2, m/s, rad/s); all optional. */
    update(renderer, dt, motion = {}) {
      dt = Math.min(Math.max(dt, 1 / 480), 1 / 20); const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
      stamp++; boxW = 0;
      const zero = simU.uAcc.value; motion.acc ? zero.copy(motion.acc) : zero.set(0, 0, 0); motion.vel ? simU.uWind.value.copy(motion.vel) : simU.uWind.value.set(0, 0, 0); motion.spin ? simU.uSpin.value.copy(motion.spin) : simU.uSpin.value.set(0, 0, 0);
      drawU.tRest0.value = simU.tRest0.value = rest[ri].texture; ri ^= 1; pass(renderer, restMat, rest[ri]); drawU.tRest.value = simU.tRest.value = rest[ri].texture;
      const n = Math.max(2, Math.ceil(dt / .0084)), h = dt / n; simU.uDt.value = h; simU.uFresh.value = fresh > 0 ? 1 : 0;
      drawU.tOff0.value = off0; copy(renderer);                               // keep last frame's offsets for the blur
      for (let i = 0; i < n; i++) { time += h; simU.uTime.value = time; simU.uInertia.value = i ? 0 : api.inertia; simU.tOff.value = sim[si].textures[0]; simU.tVel.value = sim[si].textures[1]; si ^= 1; pass(renderer, simMat, sim[si]); }
      drawU.tOff.value = sim[si].textures[0]; drawU.uNow.value = time;
      if (fresh > 0) { fresh--; drawU.tRest0.value = drawU.tRest.value; }
      for (let i = 0; i < MAX_RIPPLE; i++) if (ripS[i] > 0 && time - rip[i].w > 1.6) ripS[i] = 0;
      renderer.setRenderTarget(old); renderer.autoClear = ac;
    },
    glow: drawU.uGlow.value,
    /** The picture behind (linear, screen uv). Needed for glass and cover. Call once per frame before update. */
    backdrop(renderer, tex, dt = 1 / 60) {
      drawU.tScene.value = tex; drawU.uScene.value = tex && backRT ? 1 : 0; if (!tex || !backRT) return;
      const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; backMat.uniforms.t.value = tex; backMat.uniforms.was.value = backRT[bi].texture; backMat.uniforms.k.value = backFresh ? 1 : 1 - Math.exp(-3 * dt); backFresh = false; bi ^= 1;
      pass(renderer, backMat, backRT[bi]); drawU.tBack.value = backRT[bi].texture; renderer.setRenderTarget(old); renderer.autoClear = ac;
    },
    reset() { fresh = 2; },
    dispose() { for (const r of [...rest, ...sim, keep, ...(backRT || [])]) r.dispose(); for (const m of [restMat, simMat, ribbonMat, dashMat, copyMat, glowMat, backMat]) m?.dispose(); rg.dispose(); dashes?.geometry.dispose(); glowMesh?.geometry.dispose(); },
  };
  const keep = dataRT(M, N, 1), off0 = keep.texture, copyMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: FS_VERT, uniforms: { t: { value: null } }, fragmentShader: 'precision highp float; uniform sampler2D t; layout(location=0) out vec4 o; void main(){ o = texelFetch(t, ivec2(gl_FragCoord.xy), 0); }' });
  function copy(renderer) { copyMat.uniforms.t.value = sim[si].textures[0]; pass(renderer, copyMat, keep); }
  return api;
}

// ---- Ready-made shape: field lines between moving hubs, wrapped on a ball. Length is the magic number: 0 = shell of dashes, 1 = full threads.
export const MAX_BREAK = 4, MAX_HUB = 6, MAX_BURST = 6, TRAIL = 16;
export function fieldLines({ radius = .11, points = 32, loose = .06, stray = .035 } = {}) {
  const uniforms = {
    uR: { value: radius }, uHub: { value: vec4s(MAX_HUB) },                  // xyz in units of radius, w = pull (+ source, - sink)
    uLen: { value: new Float32Array(TRAIL).fill(1) },                        // length 0..1, newest first, one value per 1/40 s: the change sweeps across the ball
    uSweep: { value: new THREE.Vector4(0, 0, 0, 1) },                        // where a sweep starts (units of radius), w = seconds per radius
    uSquash: { value: .86 }, uSkin: { value: 1 }, uTurn: { value: new THREE.Matrix3() }, uFlow: { value: 0 }, uFuzz: { value: 0 }, uCarry: { value: .3 }, uClock: { value: 0 },
    uHalf: { value: new THREE.Vector4(0, 0, 1, 0) },                         // threads on this side (unit direction) are already dashes, w = how much
    uShell: { value: 820 },                                                  // only this many threads become dashes, however many hairs there are
    uCross: { value: .5 },                                                   // every hair feels the hubs a little elsewhere, so hairs cross and knots are fuzzy
    uDom: { value: 1 },                                                      // sign of the strongest hub: beads run away from it
    uClump: { value: .75 },                                                   // threads gather into sheets with gaps between
    uPinch: { value: new THREE.Vector4(0, 0, 0, 0) },                                  // near this local point threads shrink to dashes, w = how much
    uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uTaut: { value: 0 },
    uBreak: { value: vec4s(MAX_BREAK) }, uBreakS: { value: vec4s(MAX_BREAK) },   // a poke: contact xyz (radii), age s; reach (radii), dent (radii), ring light
    uStill: { value: 0 },                                                    // 1 = no beads at all, threads only
    uPull: { value: new THREE.Vector4(1, 0, 0, 1) },                         // axis, stretch factor (volume kept)
    uBurst: { value: vec4s(MAX_BURST) }, uBurstD: { value: vec4s(MAX_BURST) },   // start xyz, age; direction xyz, speed (radius/s)
  };
  const shape = /* glsl */`
  uniform vec4 uBreak[${MAX_BREAK}], uBreakS[${MAX_BREAK}]; uniform float uStill; uniform vec4 uHalf; uniform float uClump, uShell, uCross, uDom; uniform float uR, uLen[${TRAIL}], uSquash, uSkin, uFlow, uFuzz, uCarry, uTaut, uClock; uniform vec4 uHub[${MAX_HUB}], uSweep, uPinch, uPull, uBurst[${MAX_BURST}], uBurstD[${MAX_BURST}]; uniform mat3 uTurn; uniform vec3 uA, uB;
  const float HALF = ${(points / 2).toFixed(1)};
  bool isLoose(vec4 h){ return h.y < ${loose.toFixed(4)}; }
  vec3 seed(int id, vec4 h){ float i = float(id)+.5, y = fract(i*.7548776662), a = i*2.39996323; y = 1.-2.*y; float r = sqrt(max(0.,1.-y*y)); vec3 p = vec3(cos(a)*r,y,sin(a)*r);
    return uTurn * normalize(p + (h.xyz-.5)*.12) * (h.z < .8 ? mix(.95,1.,h.w) : mix(.4,.95,h.w)); }
  float broken(vec3 s, vec4 h){ float b = 0.;                                  // only threads around the contact break; they join again from the far side back to the finger, whole after 1.2 s
    for (int j=0;j<${MAX_BREAK};j++) { vec4 q = uBreakS[j]; if (q.x <= 0.) continue; float d = distance(s,uBreak[j].xyz) + (h.y-.5)*.24, age = uBreak[j].w, t = .3 + .45*(1.-clamp(d/q.x,0.,1.));
      b = max(b, (1.-smoothstep(q.x-.1,q.x+.04,d)) * smoothstep(-.02,.05,age - d*.09) * (1.-smoothstep(t,t+.42,age))); } return b; }
  float lenOf(vec3 s, vec4 h){ float x = clamp((distance(s,uSweep.xyz)*uSweep.w + h.x*.05)*40., 0., ${(TRAIL - 1).toFixed(1)}-.001); int k = int(x); float l = mix(uLen[k],uLen[k+1],fract(x));
    vec3 d = s*uR - uPinch.xyz; l *= 1. - uPinch.w*exp(-dot(d,d)/(.0016)); l *= 1. - uHalf.w*smoothstep(.1,.75,dot(s,uHalf.xyz) + (h.w-.5)*.5); l *= 1. - broken(s,h); return clamp(l,0.,1.3); }
  float halfLen(float l, vec4 h){ return mix(.075, mix(.18,1.9,h.x), l*l*(3.-2.*min(l,1.))); }
  vec3 field(vec3 p, out float near){ vec3 e = vec3(0); near = 9.; for (int j=0;j<${MAX_HUB};j++){ float q = uHub[j].w; if (abs(q) < .01) continue; vec3 d = p-uHub[j].xyz; float r2 = dot(d,d)+1e-5; near = min(near, r2/min(1.,abs(q)*2.)); e += q*d/(r2*sqrt(r2+.12)); } near = sqrt(near); return e; }
  float knot(vec3 p){ float m = 1e-3, s = 0.; for (int j=0;j<${MAX_HUB};j++) m = max(m, abs(uHub[j].w)); for (int j=0;j<${MAX_HUB};j++){ float q = abs(uHub[j].w)/m; if (q < .02) continue; vec3 d = p-uHub[j].xyz; float r2 = dot(d,d); s += q*q*q*(exp(-r2/.012)*5. + exp(-r2/.1)*1.5); } return s; }   // one strong knot, the rest soft
  vec3 wob(vec3 p, float k){ return vec3(sin(p.y*7.+k*6.3+uClock*1.3)+sin(p.z*11.-uClock*.9+k*9.), sin(p.z*8.+k*5.1-uClock*1.1)+sin(p.x*10.+uClock+k*4.), sin(p.x*9.+k*7.7+uClock*.8)+sin(p.y*12.-uClock*1.2)); }
  vec3 shapeAll(vec3 p){ p.y *= uSquash; float a = dot(p,uPull.xyz), f = uPull.w; vec3 par = a*uPull.xyz; return (par*f + (p-par)/sqrt(max(f,.2))) * uR; }
  vec4 threadRest(int id, float s, vec4 h){
    if (isLoose(h)) {                                                         // little sprays that leave the ball
      int b = id % ${MAX_BURST}; float age = uBurst[b].w, life = mix(.6,1.25,h.z), u = age/life; if (u >= 1. || uBurstD[b].w <= 0.) return vec4(uBurst[b].xyz*uR,-1);
      vec4 g = hash4(id*7+3); vec3 d = normalize(uBurstD[b].xyz + (g.xyz-.5)*1.1), side = normalize(cross(d,g.yzw-.5)); float go = uBurstD[b].w*mix(.5,1.3,g.w)*(1.-exp(-age*2.1))/2.1;
      vec3 v = normalize(d + side*sin(age*3.+g.x*6.)*.35), p = uBurst[b].xyz + d*go + side*(1.-cos(age*3.))*.12;
      return vec4((p + v*(s-.5)*.17)*uR, -1.); }
    vec3 p = seed(id,h); float rho = length(p), l = lenOf(p,h), hl = halfLen(l,h), st = hl/HALF, x = (s-.5)*2.*HALF, sg = sign(x), n = abs(x), nr; p += wob(p*.42,.3)*uClump*.5*smoothstep(.1,.7,l); p *= rho/max(length(p),1e-3); vec4 g = hash4(id + 5501); vec3 off = (g.xyz-.5) * uCross * mix(.2, 1.3, g.w*g.w*g.w); float curl = uFuzz + uCross*1.1*pow(fract(g.w*7.31),5.); bool wild = h.w > 1.-${stray.toFixed(4)};
    if (wild) { st *= 1.9; }
    float keep = wild ? .02 : mix(.5,.04,h.z*h.z)*uSkin;
    for (int i=0;i<${Math.ceil(points / 2)};i++) { float m = min(n-float(i),1.); if (m <= 0.) break;
      vec3 e = field(p+off,nr); if (nr < .055) break; e = normalize(e+1e-6); vec3 e2 = field(p+off+e*sg*st*.5,nr); e2 = normalize(e2+1e-6 + wob(p*.7,h.w)*curl);
      p += e2*sg*st*m*min(1.,nr/st*.8); float r = length(p); p *= mix(1., rho/max(r,1e-3), keep*smoothstep(.05,.45,nr)*m); }
    float light = smoothstep(.02,.45,l) * mix(1., .06 + 1.5*smoothstep(-.7,1.5,wob(seed(id,h)*.5,.1).x+wob(seed(id,h)*.6,.7).z), uClump) * (.22 + knot(p)) * mix(1.,smoothstep(0.,.16,s)*smoothstep(1.,.84,s),.75) * (wild ? .55 : 1.);
    vec3 P = shapeAll(p);
    if (uTaut > .001) { float t = s, ang = h.x*6.2832, fan = sqrt(h.w)*pow(max(sin(3.14159*t),0.),.8); vec3 ax = normalize(uB-uA+1e-5), u = normalize(cross(ax,vec3(.31,.9,.27))), w = cross(ax,u);
      vec3 q = mix(uA,uB,t) + (u*cos(ang)+w*sin(ang))*fan*uR*mix(.95,.34,uTaut) + (h.xyz-.5)*uR*.07; P = mix(P,q,smoothstep(0.,1.,uTaut)); light = mix(light, mix(.05,.45,h.z*h.z*h.z) + 3.5*pow(abs(2.*t-1.),9.), uTaut); }
    for (int j=0;j<${MAX_BREAK};j++) { vec4 q = uBreakS[j]; if (q.x <= 0.) continue; float age = uBreak[j].w; vec3 k = uBreak[j].xyz, d = P/uR - k; float r = length(d);
      P -= normalize(k+1e-5) * uR * q.y * exp(-r*r/.3) * exp(-age*4.) * cos(age*11.);             // the dent, which springs back past its place
      float w = (r - age*5.5)/.17; light += smoothstep(.02,.45,l) * q.z * exp(-w*w) * exp(-age*2.6); }     // the ring that runs out over the threads
    return vec4(P, light); }
  vec4 threadDash(int id, int layer, vec4 h){
    if (uStill > .985) return vec4(0); float bead = 1.-uStill;
    if (isLoose(h)) { int b = id % ${MAX_BURST}; float u = uBurst[b].w/mix(.6,1.25,h.z); if (layer > 0 || u >= 1. || uBurstD[b].w <= 0.) return vec4(0); return vec4(.5, .15*uR, .024*uR, smoothstep(0.,.08,u)*(1.-u*u)*1.6*bead); }
    vec4 g = hash4(id*3+layer*7919+11); float l = lenOf(seed(id,h),h), hl = halfLen(l,h), sh = 1.-smoothstep(.04,.42,l);   // sh: 1 = pure dash
    float lit = layer == 0 ? 1. : 0., crowd = smoothstep(.95,1.75,wob(seed(id,h)*.5,.4).y), rider = step(1.-min(uCarry*(.006 + 2.*crowd),.9), hash4(id+91).x*.8+g.x*.2), go0 = fract(h.w*.16 + float(layer)*mix(.035,.055,h.x) + (g.y-.5)*.02 + uFlow*mix(.92,1.08,h.z)), go = uDom > 0. ? go0 : 1.-go0, u = mix(go,.5,smoothstep(.15,.9,sh)), edge = smoothstep(0.,.1,go)*smoothstep(1.,.9,go);
    if (float(id) >= uShell) lit = 0.; float a = max(lit*sh*(.55 + .5*min(knot(seed(id,h)),3.)), rider*edge*1.05*(1.-sh)); return vec4(u, uR*mix(.1,.135,sh)*mix(.75,1.25,g.x), uR*mix(.0115,.017,sh)*mix(.8,1.2,g.w), a*bead); }
  `;
  return { shape, uniforms };
}
