// All light and camera GLSL. Everything here is linear light until FINAL. uv: v = 0 at the bottom, same as ctx.frame.tex.
export const MAXL = 8, MAXS = 26, MAXW = 4;

// view ray and world position from a depth along the camera axis
export const CAM = /* glsl */`
uniform mat3 uCamW; uniform vec3 uCamP; uniform vec2 uTan;
vec3 rayV(vec2 uv){ return vec3((uv * 2. - 1.) * uTan, -1.); }
vec3 world(vec2 uv, float z){ return uCamP + uCamW * (rayV(uv) * z); }
`;

// The picture without its noise: still parts are averaged over time, moving parts are kept as they are.
export const CLEAN = /* glsl */`
uniform sampler2D tV, tPrev; uniform vec2 uPx; uniform vec2 uNoise; uniform float uReset;
void main(){
  vec4 P = texture(tPrev, vUv); vec3 v = texture(tV, vUv).rgb, p = P.rgb, a = v * .25, b = p * .25;
  for (int i = 0; i < 4; i++) { vec2 d = (i < 2 ? vec2(1.5, .5) : vec2(-.5, 1.5)) * (i % 2 == 0 ? 1. : -1.) * uPx; a += texture(tV, vUv + d).rgb * .1875; b += texture(tPrev, vUv + d).rgb * .1875; }
  float s = sqrt(uNoise.x + uNoise.y * luma(b)), d = abs(luma(a) - luma(b));            // a is 5 taps: its noise is about s * .45
  float k = max(uReset, mix(max(.01, P.a / (1. + P.a)), 1., smoothstep(1.4 * s, 3.2 * s, d)));      // a true average: 1, 1/2, 1/3 ... down to 1/100, and it starts again where the picture changed
  o = vec4(mix(p, v, k), k);
}`;

export const DOWN = /* glsl */`uniform sampler2D tV; uniform vec2 uPx; void main(){ vec3 c = vec3(0.);
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) c += ok4(texture(tV, vUv + (vec2(x, y) - .5) * 2. * uPx)).rgb; o = vec4(c * .25, 1.); }`;

// Gaussian along uDir (uv per texel step), sigma in steps
export const BLUR = /* glsl */`uniform sampler2D tV; uniform vec2 uDir; void main(){ vec4 c = ok4(texture(tV, vUv)) * .1964826;
  c += (ok4(texture(tV, vUv + uDir * 1.411765)) + ok4(texture(tV, vUv - uDir * 1.411765))) * .2969069;
  c += (ok4(texture(tV, vUv + uDir * 3.294118)) + ok4(texture(tV, vUv - uDir * 3.294118))) * .0944704;
  c += (ok4(texture(tV, vUv + uDir * 5.176471)) + ok4(texture(tV, vUv - uDir * 5.176471))) * .0103814; o = c; }`;

// Surfaces of the room at half size. o: world normal, depth. o1: desk, foreground (hand or person), hand, live depth
export const GBUF = CAM + /* glsl */`
uniform sampler2D tDepth, tBg, tPrev; uniform float uHasBg, uDeskY, uDeskOn, uK; uniform vec2 uPx;
// least-squares plane in 1/z: planes stay planes, so there is no melted look; weights keep edges
vec3 fit(sampler2D t, vec2 uv, float z0, vec2 st, float tol){
  float i0 = 1. / z0; vec2 g = vec2(0.), w2 = vec2(1e-9), c0 = rayV(uv).xy; float m = 0., mw = 1e-6;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { if (x == 0 && y == 0) continue; vec2 d = vec2(x, y) * st; float z = texture(t, uv + d).r; if (z <= 0.) continue;
    vec2 r = d * 2. * uTan; float di = 1. / z - i0, w = exp(-pow((z - z0) / tol, 2.)); g += w * r * di; w2 += w * r * r; }
  g /= w2; return normalize(uCamW * vec3(-g, i0 - dot(g, c0)));
}
void main(){
  vec4 live = texture(tDepth, vUv); float z = max(live.r, .03), hand = live.g, zb = uHasBg > .5 ? texture(tBg, vUv).r : z; if (zb <= 0.) zb = z;
  float fore = max(smoothstep(.3, .7, hand), smoothstep(.04 + .03 * zb, .1 + .06 * zb, zb - z));   // else trust the learned room: it does not flicker
  float d = mix(zb, z, step(.5, fore)); vec3 n, p = world(vUv, d);
  if (fore > .5 || uHasBg < .5) n = fit(tDepth, vUv, z, uPx * mix(5., 6.5, fore), .02 + .03 * z);
  else n = fit(tBg, vUv, zb, vec2(1.6) / vec2(textureSize(tBg, 0)), .03 + .04 * zb);
  float tol = .012 + .016 * d, desk = uDeskOn * (1. - smoothstep(tol, tol * 3.5, abs(p.y - uDeskY))) * max(smoothstep(.3, .8, n.y + .12), 1. - smoothstep(tol * .7, tol * 1.5, abs(p.y - uDeskY))) * (1. - step(.5, fore));      // at desk height it is desk, even where a crack in the learned depth tilts the surface
  float snap = desk * (1. - smoothstep(tol, tol * 2.2, abs(p.y - uDeskY)));                       // a book on the desk keeps its own height, so a shadow falls on it once and in the right place
  if (snap > 0.) { vec3 r = uCamW * rayV(vUv); float zd = (uDeskY - uCamP.y) / min(r.y, -1e-4); d = mix(d, zd, snap); n = normalize(mix(n, vec3(0, 1, 0), snap)); }
  // depth trembles by a centimetre, which swings a hand's surface angle by tens of degrees: average both over time, and forget at once where the depth really changed
  vec4 h = texture(tPrev, vUv); float k = mix(uK, 1., max(snap, smoothstep(.025 + .02 * d, .05 + .03 * d, abs(h.w - d)))); n = normalize(mix(h.xyz, n, k) + n * 1e-3); d = mix(h.w, d, k);
  o = vec4(n, d); o1 = vec4(desk, fore, max(smoothstep(.3, .7, hand), fore * .7), z);          // blurred before use: a mask with a hard edge would show as a line of light
}`;

// The hologram seen from above, boiled down to 8x8 small lamps, eased over ~100 ms
export const GRID = /* glsl */`uniform sampler2D tV, tPrev; uniform float uK; void main(){ vec3 c = vec3(0.); vec2 b = floor(vUv * 8.) / 8.;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) c += min(ok4(texture(tV, b + (vec2(x, y) * 2. + 1.) / 128.)).rgb, vec3(8.)); vec4 p = texture(tPrev, vUv); o = vec4(mix(p.rgb, c / 64., uK), 1.); }`;

// What the added light does at each surface point (half size).
// o: diffuse light E/pi, a: how much of the lamp is visible.  o1: shine, a: contact shadow of solid things.  o2: lamp direction on screen xy, desk, hand
export const LIGHT = CAM + /* glsl */`
uniform sampler2D tG, tM, tGrid, tBg, tDepth, tSolid; uniform int uN; uniform vec4 uL[${8}]; uniform vec4 uC[${8}];     // xyz, radius; intensity rgb
uniform vec4 uMain; uniform vec3 uTot; uniform vec4 uTop; uniform float uGridOn, uHasBg, uNS, uSolidOn; uniform vec4 uS[${26}]; uniform mat4 uVP, uVI; uniform vec4 uSolidBox;
float sphereBlock(vec3 p, vec3 L, float dist, float ang){                                        // soft shadow of hand spheres
  float vis = 1.; for (int i = 0; i < ${26}; i++) { if (float(i) >= uNS) break; vec3 d = uS[i].xyz - p; float t = dot(d, L); if (t < uS[i].w || t > dist) continue; float near = smoothstep(1., 4., t / uS[i].w) * smoothstep(1., .75, t / dist);      // fades in, so a finger never draws its own outline
    float off = length(d - L * t), a = uS[i].w / t; vis = min(vis, 1. - .7 * near * (1. - smoothstep(-ang * .7, ang + a * .15, off / t - a * .8))); } return vis; }
float march(vec3 p, vec3 q, float jit){                                                          // things standing on the desk, from the learned depth
  float hit = 0.; for (int i = 0; i < 12; i++) { float k = (float(i) + jit) / 12.; k = k * k * .92 + .015; vec4 c = uVI * vec4(mix(p, q, k), 1.); if (c.z > -.05) break; vec2 uv = (c.xy / (-c.z)) / uTan * .5 + .5;
    if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) break; float z = uHasBg > .5 ? texture(tBg, uv).r : texture(tDepth, uv).r, d = -c.z - z;
    hit = max(hit, smoothstep(.006, .03, d) * (1. - smoothstep(.1, .16, d)) * (1. - k * .5)); } return 1. - hit; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main(){
  vec4 g = texture(tG, vUv), m = texture(tM, vUv); vec3 n = normalize(g.xyz), p = world(vUv, g.w), v = normalize(uCamP - p), E = vec3(0.), S = vec3(0.), dir = vec3(0.);
  float hand = m.z, fore = m.y, rough = mix(.5, .42, hand), al = rough * rough;
  for (int i = 0; i < ${8}; i++) { if (i >= uN) break; vec3 d = uL[i].xyz - p; float r2 = uL[i].w * uL[i].w, d2 = dot(d, d), dl = sqrt(d2) + 1e-5; vec3 L = d / dl;
    float s = sqrt(r2 / (d2 + r2)), nl = dot(n, L);                                              // s: half-angle of the lamp; it wraps light around the surface
    vec3 wrap = vec3(s * .55) + hand * vec3(.42, .35, .33) + .6 * smoothstep(.4, 1.2, dl);                                     // skin lets red further round
    vec3 c = max((vec3(nl) + wrap) / (1. + wrap), 0.); c *= mix(vec3(1.), c, .35);
    vec3 I = uC[i].rgb / (d2 + r2 * .8); E += I * c / PI;
    float back = hand * pow(sat(-nl), 2.) * smoothstep(1., .6, texture(tDepth, vUv).g);     // light through thin fingers
    E += I * vec3(.16, .035, .015) * back / PI;
    vec3 h = normalize(L + v); float a = sqrt(al * al + .22 * s * s), nh = sat(dot(n, h)), k = nh * nh * (a * a - 1.) + 1., f = .035 + .965 * pow(1. - sat(dot(v, h)), 5.);
    S += I * (a * a / (PI * k * k)) * .25 / max(.35, dot(v, n)) * f * sat(nl + s * .5) * (1. - m.x); dir += L * luma(I) * max(nl + s, .05); }
  if (m.x > .01 && uGridOn > .5) {                                                               // desk: the light has the hologram's own shape
    vec3 e = vec3(0.); vec2 q = vec2(0.); float w = 1e-6; float h = max(uMain.y - p.y, .03);
    for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) { vec3 c = texelFetch(tGrid, ivec2(x, y), 0).rgb; vec2 xz = uTop.xy + (vec2(x, y) + .5 - 4.) / 4. * uTop.z * vec2(1, -1); vec2 d = xz - p.xz; float r2 = dot(d, d) + h * h, k = h / (r2 * sqrt(r2)), l = luma(c) + 1e-4; e += mix(uTot * l / luma(uTot + 1e-6), c, .35) * k; q += d * l * k; w += l; }
    e *= luma(uTot) / (w * PI); E = mix(E, e, m.x); dir = mix(dir, vec3(q.x, h, q.y), m.x); }
  vec3 tl = uMain.xyz - p; float dist = length(tl); tl /= dist + 1e-5; float ang = clamp(uMain.w / dist, .05, 1.2), vis = 1.;
  if (luma(E) > 1e-5) { if (fore < .9) { vis = mix(1., sphereBlock(p, tl, dist, max(ang, .3)), 1. - .6 * hand); if (m.x > .05) vis *= mix(1., march(p + vec3(0, .004, 0), uMain.xyz, ign(gl_FragCoord.xy)), .85 * m.x); vis = mix(vis, 1., smoothstep(.1, .9, fore)); } }
  float solid = 0.; if (uSolidOn > .5 && fore < .9) { vec2 su = (p.xz - uSolidBox.xy) / uSolidBox.z * vec2(.5, -.5) + .5; if (all(greaterThan(su, vec2(0.))) && all(lessThan(su, vec2(1.)))) { vec2 s = texture(tSolid, su).rg; vec2 q = su * 2. - 1.; solid = max(s.r * .8, s.g * .55) * smoothstep(.05, .0, abs(p.y - uSolidBox.w)) * smoothstep(1., .7, length(q)) * smoothstep(.9, .1, fore); } }
  if (fore > .02) { float k = mix(1., smoothstep(.5, .95, fore), step(.5, fore));                // light only: fades in over 2-3 pixels inside the outline
    for (int h = 0; h < 2; h++) { if (float(h * 13 + 12) >= uNS) break; vec3 a = uS[h * 13].xyz, ax = uS[h * 13 + 7].xyz - a; float len = length(ax) + 1e-4, t = dot(p - a, ax) / len; if (length(p - a) < len * 2.2) k *= smoothstep(-.35, .1, t / len); }      // and ends at the wrist: past it the mask is a guess
    E *= k; S *= k; }
  vec3 dv = transpose(uCamW) * normalize(dir + 1e-5);
  o = vec4(E, vis); o1 = vec4(S * mix(vis, 1., .3), solid); o2 = vec4(dv.xy, m.x, hand);
}`;

// The relit room at camera size
export const ROOM = CAM + /* glsl */`
uniform sampler2D tV, tClean, tLow, tLow2, tE, tS, tI, tG, tTop, tMir, tMirB, tYou; uniform float uYou; uniform vec2 uPx; uniform sampler2D tAvg; uniform float uLight, uGloss, uPatch, uGridOn, uExpo; uniform vec4 uTop; uniform vec3 uTot;
#define uRoomA texture(tAvg, vec2(.5))
 uniform mat4 uMirM; uniform float uDeskY; uniform vec4 uFoot;
vec4 bilat(sampler2D t, vec2 uv, float z){                                                       // half size to full size without leaking over edges
  vec2 s = vec2(textureSize(t, 0)), q = uv * s - .5, f = fract(q); ivec2 b = ivec2(floor(q)), mx = ivec2(s) - 1; vec4 c = vec4(0.); float w = 1e-5;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { ivec2 i = clamp(b + ivec2(x, y), ivec2(0), mx); float k = (x == 0 ? 1. - f.x : f.x) * (y == 0 ? 1. - f.y : f.y) + .002; k *= 1. / (.004 + abs(texelFetch(tG, i, 0).w - z) / z); c += texelFetch(t, i, 0) * k; w += k; } return c / w; }
void main(){
  vec3 V = texture(tV, vUv).rgb, C = texture(tClean, vUv).rgb; float z = texture(tG, vUv).w;
  vec4 e = bilat(tE, vUv, z), s = bilat(tS, vUv, z), inf = bilat(tI, vUv, z); float desk = inf.z, hand = inf.w;
  // take the old light off: colour of the surface = picture / light already there (local, tempered by the whole room)
  vec3 low = texture(tLow2, vUv).rgb, base = mix(low, uRoomA.rgb, .45); float S = luma(base) / .24 + .004; vec3 tint = mix(vec3(1.), uRoomA.rgb / max(luma(uRoomA.rgb), 1e-3), .2);
  vec3 alb = clamp(C / (S * tint), 0., .85);
  // fine relief: pores, knit and grain catch the new light from its own side
  vec3 k = vec3(.3333); float l0 = dot(C, k), hx = dot(texture(tClean, vUv + vec2(uPx.x, 0)).rgb - texture(tClean, vUv - vec2(uPx.x, 0)).rgb, k), hy = dot(texture(tClean, vUv + vec2(0, uPx.y)).rgb - texture(tClean, vUv - vec2(0, uPx.y)).rgb, k);
  float hp = (l0 - luma(texture(tLow, vUv).rgb)) / (l0 + luma(texture(tLow, vUv).rgb) + .01), rel = clamp(-dot(vec2(hx, hy), inf.xy) / (l0 + .02), -.5, .5) * 1.1;
  vec3 p = world(vUv, z); float patchK = 0.;
  if (desk > .01 && uGridOn > .5) { vec2 t = (p.xz - uTop.xy) / uTop.z * vec2(.5, -.5) + .5; if (all(greaterThan(t, vec2(0.))) && all(lessThan(t, vec2(1.)))) { float day = smoothstep(.015, .16, luma(base)); vec2 q = t * 2. - 1.;                            // by day added light cannot show, so the shadow carries the presence
    patchK = (1. - exp(-texture(tTop, t).a * mix(10., 14., day))) * uPatch * mix(.85, 1.1, day) * desk * smoothstep(1., .6, length(q)); } }
  float vis = e.a; vec3 shine = s.rgb; vec3 add = alb * e.rgb * vis * (1. + rel) * mix(mix(.8, 2.1, exp(-dot(p - vec3(uFoot.x, uDeskY + .15, uFoot.y), p - vec3(uFoot.x, uDeskY + .15, uFoot.y)) * 3.)), 1., desk) + s.rgb * (1. + hp * .8);
  if (hand > .02) {                                                                              // skin and sleeve: a share of the light already there, multiplied into the picture, so their own shading stays
    float cap = mix(6., 1.1, smoothstep(.015, .16, luma(base))), hk = smoothstep(.05, .45, hand); vec3 g = e.rgb * vis * 1.6 / (S * tint); g /= 1. + luma(g) / cap;
    vec3 sh = shine / (1. + luma(shine) / (cap * .25 * luma(V) + .003)); add = mix(add, V * g + sh, hk); }
  // varnish: a mirror image, blurred more the further the thing is from the wood, broken up by the grain
  if (desk > .01 && uGridOn > .5) { vec4 q = uMirM * vec4(p.x, uDeskY, p.z, 1.); vec2 mu = q.xy / q.w + vec2(hp * .006, hp * .012); vec3 vd = normalize(uCamP - p); float c = sat(vd.y), F = .04 + .96 * pow(1. - c, 5.);
    float up = smoothstep(0., .35, mu.y > 0. ? length(p.xz - uFoot.xy) / max(uFoot.z, .05) * .35 : 0.); vec3 r = mix(texture(tMir, mu).rgb, texture(tMirB, mu).rgb, .72 + .28 * up);
    vec2 ed = smoothstep(vec2(0.), vec2(.06), mu) * smoothstep(vec2(0.), vec2(.06), 1. - mu); r = mix(r, luma(r) * uTot / max(luma(uTot), 1e-5), .45); r *= mix(vec3(1.), alb / max(luma(alb), .02), .35); add += r * F * uGloss * ed.x * ed.y * desk * clamp(1. + hp * 2.2, .3, 1.9) * mix(.35, 1., vis) * exp(-pow(length(p.xz - uFoot.xy) / (uFoot.z * 1.7), 2.));      } // a weak smear that dies away toward the viewer; the pool is the main light
  if (uYou > .5) add *= mix(1., smoothstep(.25, .8, texture(tYou, vUv).r), smoothstep(.02, .2, hand));      // your light ends at your outline, not in a ring on the wall behind
  add *= uLight; add *= 1. - patchK * .8; vec3 room = V * (1. - patchK * min(uLight, 1.)) * (1. - s.a) / uExpo;
  o = vec4(room + add / (1. + add * .35), 1.);
}`;

// Background of the hologram scene: relit room (bent by warps) and the room's depth. Drawn as a mesh inside ctx.scene so glass can see it.
export const BGV = 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export const WARP = /* glsl */`
uniform vec4 uW[${4}]; uniform vec4 uWk[${4}]; uniform int uWn; uniform float uAsp;                 // xy centre, radius in heights, depth;  strength, kind
vec2 warp(vec2 uv, out float dark){ dark = 0.; for (int i = 0; i < ${4}; i++) { if (i >= uWn) break; vec2 d = (uv - uW[i].xy) * vec2(uAsp, 1.); float r = length(d) + 1e-5, R = uW[i].z, s = uWk[i].x; vec2 n = d / r, m = vec2(0.);
    if (uWk[i].y < .5) { float f = smoothstep(4.5, 1.2, r / R); m = -n * s * R * R / max(r, R * .3) * f; dark = max(dark, s > .05 ? smoothstep(R * .62, R * .55, r) : 0.); }                      // black hole: light bent round it
    else if (r < R) { float k = r / R; m = -d * s * (1.15 + .9 * pow(k, 6.)) ; }                                                                                          // glass ball: small upside-down room
    uv += m / vec2(uAsp, 1.); } return abs(1. - abs(1. - uv)); }
`;
export const BG = WARP + /* glsl */`
uniform sampler2D tRoom, tDepth; uniform vec2 uJit, uNF; uniform float uDepthOn;
void main(){ float dk; vec2 u = warp(vUv, dk); float z = uDepthOn > .5 ? max(texture(tDepth, vUv + uJit).r, uNF.x * 1.01) : uNF.y * .999; gl_FragDepth = clamp((1. / uNF.x - 1. / z) / (1. / uNF.x - 1. / uNF.y), 0., 1.);
  o = vec4(texture(tRoom, u).rgb * (1. - dk), 1.); }`;

// a: the scene without you, b: with you in the way, y: how much of the pixel is you
export const JOIN = `uniform sampler2D tA, tB, tY; void main(){ o = mix(ok4(texture(tA, vUv)), ok4(texture(tB, vUv)), smoothstep(.04, .96, texture(tY, vUv).r)); }`;

// Only what the hologram added, for bloom
export const BRIGHT = WARP + /* glsl */`uniform sampler2D tHolo, tRoom; uniform vec2 uPx; void main(){ float dk; vec3 c = vec3(0.); float w = 1e-5;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec2 u = vUv + (vec2(x, y) - .5) * 2. * uPx; vec3 d = clamp(ok4(texture(tHolo, u)).rgb - texture(tRoom, warp(u, dk)).rgb * (1. - dk), 0., 12.); float k = 1. / (1. + luma(d)); c += d * k; w += k; } o = vec4(c / w, 1.); }`;
export const BLOOMDOWN = /* glsl */`uniform sampler2D tV; uniform vec2 uPx; void main(){ vec3 c = texture(tV, vUv).rgb * .25; for (int i = 0; i < 4; i++) c += texture(tV, vUv + vec2(i % 2 == 0 ? 1. : -1., i < 2 ? 1. : -1.) * uPx * 1.2).rgb * .1875; o = vec4(c, 1.); }`;
export const BLOOMUP = /* glsl */`uniform sampler2D tV, tB; uniform vec2 uPx; uniform float uK; void main(){ vec3 c = texture(tV, vUv).rgb * .25; for (int i = 0; i < 4; i++) { vec2 d = i < 2 ? vec2(i * 2 - 1, 0) : vec2(0, i * 2 - 5); c += texture(tV, vUv + d * uPx * 1.5).rgb * .125; vec2 e = vec2(i % 2 == 0 ? 1. : -1., i < 2 ? 1. : -1.); c += texture(tV, vUv + e * uPx * 1.1).rgb * .0625; } o = vec4(texture(tB, vUv).rgb + c * uK, 1.); }`;

// The camera: softness, bloom, roll-off, black level, grain, screen curve, dither
export const FINAL = WARP + /* glsl */`
uniform sampler2D tHolo, tRoom, tBloom, tLow2, tNoise, tDepth; uniform vec2 uPx, uCam, uSeed, uNoise; uniform float uSoft, uBloom, uBlack, uGrain, uTintK, uBody; uniform sampler2D tAvg, tBody;
#define uRoomA texture(tAvg, vec2(.5))

vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 cubic(sampler2D t, vec2 uv){ vec2 s = vec2(textureSize(t, 0)), p = uv * s, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, a = (c - 1.) / s, b = (c + w2 / w12) / s, d = (c + 2.) / s;
  vec3 r = texture(t, vec2(b.x, a.y)).rgb * w12.x * w0.y + texture(t, vec2(a.x, b.y)).rgb * w0.x * w12.y + texture(t, b).rgb * w12.x * w12.y + texture(t, vec2(d.x, b.y)).rgb * w3.x * w12.y + texture(t, vec2(b.x, d.y)).rgb * w12.x * w3.y; return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.); }
void main(){
  float dk, dq, hm = texture(tDepth, vUv).g, soft = uSoft + 1.5 * (1. - abs(2. * hm - 1.)); vec3 D = vec3(0.); float dw = 0.;      // a finger's outline is never razor sharp in a webcam
  for (int i = 0; i < 5; i++) { vec2 e = i == 0 ? vec2(0.) : vec2(i % 2 == 0 ? 1. : -1., i < 3 ? 1. : -1.) * (i < 3 ? vec2(1., .42) : vec2(.42, 1.)); vec2 u = vUv + e * soft * uPx; vec3 d = ok4(texture(tHolo, u)).rgb - texture(tRoom, warp(u, dq)).rgb * (1. - dq); float k = (i == 0 ? .28 : .18) / (1. + max(luma(d), 0.)); D += d * k; dw += k; }
  D /= dw;      // one hot pixel may not print five dots
  vec2 wu = warp(vUv, dk); vec3 B = cubic(tRoom, wu) * (1. - dk), pos = max(D, 0.), neg = min(D, 0.);
  vec3 here = mix(uRoomA.rgb, texture(tLow2, vUv).rgb, .5), tint = here / max(luma(here), 1e-3); pos *= mix(vec3(1.), clamp(tint, .4, 2.2), uTintK);      // the room colours the hologram
  // by day light alone has no body: what glows also dims the room behind it, softly and only where it is dense; never on a hand
  float day = smoothstep(.03, .16, max(luma(uRoomA.rgb), luma(here))), dense = max(luma(texture(tBody, vUv).rgb) - .008, 0.);
  B *= 1. - day * uBody * (1. - exp(-dense * 9.)) * (1. - hm) * exp(-luma(pos) * 1.5); pos = max(mix(vec3(luma(pos)), pos, 1. + .3 * day * uBody), 0.);
  pos += texture(tBloom, vUv).rgb * uBloom;
  vec3 base = max(B + neg, min(B, vec3(uBlack))), room = max(1. - base, .02), x = pos / room, c = base + room * x / pow(1. + pow(x, vec3(2.2)), vec3(1. / 2.2));     // brights roll off, dim light is untouched
  vec3 nz = texture(tNoise, vUv * uCam / 256. + uSeed).rgb * 2. - 1.; float cover = sat(-luma(neg) / max(luma(B), .01)), L = luma(c), Lb = luma(base);
  c += nz * sqrt(max(uNoise.y * (L - Lb), 0.) + (uNoise.x + uNoise.y * L) * cover) * uGrain;
  vec3 t = texture(tNoise, gl_FragCoord.xy / 256. + uSeed.yx).rgb - .5; o = vec4(srgb(clamp(c, 0., 1.)) + t * (1.5 / 255.), 1.);
}`;

// From below: how high above the desk is the lowest solid surface. r contact, g wide
export const SOLIDV = 'out float vH; uniform float uY; \n#include <common>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\nvoid main(){ \n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <morphtarget_vertex>\n#include <skinning_vertex>\n vec4 w = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n w = instanceMatrix * w;\n#endif\n w = modelMatrix * w; vH = w.y - uY; gl_Position = projectionMatrix * viewMatrix * w; }';
export const SOLIDF = 'precision highp float; in float vH; layout(location=0) out highp vec4 o; void main(){ float h = max(vH, 0.); o = vec4(exp(-h * 90.), exp(-h * 14.), 0., 1.); }';

// No camera: a dark lacquered table in a dim room, drawn as if a camera saw it
export const BACKDROP = CAM + /* glsl */`
uniform float uDeskY; 
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
void main(){ vec3 d = uCamW * rayV(vUv), p; float t = d.y < 0. ? (uDeskY - uCamP.y) / d.y : 1e3, zw = (-2.2 - uCamP.z) / min(d.z, -1e-3); vec3 c; float z;
  if (t < zw && t * -d.z < 2.) { p = uCamP + d * t; z = t; float fade = 1. - smoothstep(1.05, 1.5, -p.z), w = fb(vec2(p.x * 2.2 + 3., p.z * 26. + fb(vec2(p.x * 1.4, p.z * 3.)) * 4.)), l = fb(vec2(p.x * 9., p.z * 190.));
    c = mix(vec3(.011, .0062, .0045), vec3(.034, .0185, .0115), smoothstep(.25, .75, w)) * (.7 + .6 * l); c *= exp(-pow(length((p.xz - vec2(-.1, -.7)) * vec2(.95, 1.25)), 2.) * 1.15) * 1.1 + .1; c += vec3(.03, .022, .019) * pow(sat(1. - (-d.y) / length(d)), 6.) * smoothstep(-.3, -1.3, p.z); c = mix(vec3(.0035, .003, .0036), c, fade); }
  else { z = min(zw, 30.); p = uCamP + d * z; float a = exp(-dot((p.xy - vec2(-1.05, .35)) * vec2(.8, .95), (p.xy - vec2(-1.05, .35)) * vec2(.8, .95)) * 1.1), b = exp(-dot(p.xy - vec2(1.3, .1), p.xy - vec2(1.3, .1)) * 1.4);
    c = vec3(.0045, .0042, .0058) + vec3(.034, .0165, .0095) * a + vec3(.0035, .006, .0125) * b; c *= .92 + .16 * fb(p.xy * 2.3); }
  vec2 q = vUv - .5; c *= 1. - .85 * dot(q, q); o = vec4(c, 1.); o1 = vec4(z, 0., 0., 1.);
}`;

// How much of the thing there is, seen from above: solid parts, and glowing lines and points too
export const DENSITY = /* glsl */`uniform sampler2D tV; void main(){ float d = 0.; for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec4 c = texture(tV, vUv + (vec2(x, y) - .5) / 128.); d += min(c.a + .5 * luma(max(c.rgb, 0.)), 1.); } o = vec4(d * .25); }`;
