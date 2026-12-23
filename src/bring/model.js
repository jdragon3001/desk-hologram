// One model, any look, any body. All shapes run through the same vertex program (GLSL_BODY): parts can fly apart, the whole can squash,
// melt, flutter or scatter, and a finger dents it. Looks only decide how the surface is drawn, bodies only drive the numbers.
import * as THREE from 'three';
import { touchUniforms, GLSL_TOUCH, GLSL_NOISE, damp, clamp } from '../holo/kit/common.js';
import { buildLook, LOOKS } from './looks.js';
export const GLSL_BODY = `
${GLSL_TOUCH}
${GLSL_NOISE}
attribute float part; attribute float cell; uniform sampler2D uPT; uniform mat3 uAff; uniform float uByCell,uMelt,uFlut,uScat,uFloor,uSoft; uniform vec3 uHalf;
vec3 qrot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 bodyPos(vec3 p,inout vec3 n,float seed){ ivec2 k=ivec2(int(mix(part,cell,uByCell)+.5),0); vec4 o=texelFetch(uPT,k,0), q=texelFetch(uPT,k+ivec2(0,1),0), c=texelFetch(uPT,k+ivec2(0,2),0); p=qrot(q,p-c.xyz)*(1.-o.w)+c.xyz+o.xyz; n=qrot(q,n);
 for(int i=0;i<uTN;i++){ vec3 d=p-uT[i].xyz; float l2=dot(d,d); p-=normalize(p+n*.02+1e-5)*max(uT[i].w,0.)*uSoft*exp(-l2/(uSoft*.05+.00005)); } p+=n*rippleAt(p,.22,.014)*(.0012+uSoft*.22);
 p+=n*uFlut*.010*sin(p.x*60.+uTime*5.)*sin(p.y*48.-uTime*4.+p.z*50.);
 if(uMelt>.001){ float h=clamp((p.y+uHalf.y)/(2.*uHalf.y+1e-4),0.,1.), m=smoothstep(0.,1.,clamp(uMelt*1.9-h*.9,0.,1.)); vec2 dir=p.xz+vec2(.001,.0007); float w=length(uHalf.xz)*(1.1+.5*h)+.02; vec3 pud=vec3(dir*(1.+m*1.1)+normalize(dir)*w*.25*(.4+gnoise(vec3(dir*30.,2.))),uFloor+.004+.004*gnoise(vec3(p.xz*40.,uTime*.6))).xzy; p=mix(p,pud,m); p.y-=.02*sin(m*3.1416)*gnoise(vec3(p.x*50.,p.z*50.,1.)); n=normalize(mix(n,vec3(0.,1.,0.),m*.85)); }
 if(uScat>.001){ float s=smoothstep(0.,1.,clamp(uScat*1.6-seed*.6,0.,1.)); vec3 f=curl(p*9.+vec3(seed*3.,uTime*.25,0.))*.05+vec3(sin(uTime*1.3+seed*40.),cos(uTime*1.1+seed*70.),sin(uTime*.9+seed*90.))*.02; p+=(f+normalize(p+.0001)*.045*seed)*s; }
 n=normalize(uAff*n); return uAff*p; }`;
export function modelDef(m) {
  const h = new THREE.Vector3(...m.half), r = clamp(h.length() * .82, .05, .13); let geos;
  const G = () => geos ??= (() => { const at = (a, n) => new THREE.BufferAttribute(a, n), g = new THREE.BufferGeometry(), out = { points: null, edges: null, surface: null }; if (m.pos) { g.setAttribute('position', at(m.pos, 3)); g.setAttribute('normal', at(m.nor, 3)); g.setAttribute('uv', at(m.uv, 2)); g.setAttribute('color', at(m.col, 3)); g.setAttribute('part', at(m.part, 1)); g.setAttribute('cell', at(m.cell, 1)); m.groups.forEach((q, i) => g.addGroup(q.start, q.count, i)); out.surface = g; } const p = new THREE.BufferGeometry(), s = m.samples; for (const [k, n] of [['pos', 3], ['nor', 3], ['col', 3], ['part', 1], ['cell', 1]]) p.setAttribute({ pos: 'position', nor: 'normal', col: 'color' }[k] ?? k, at(s[k], n)); out.points = p; return out; })();
  return { blurb: m.cloud ? 'A cloud of points' : `${m.parts.length > 1 ? m.parts.length + ' parts' : 'One piece'}, ${(m.srcTris ?? m.tris).toLocaleString('en')} triangles`, radius: r, body: 'float', hover: h.y + .06, color: 0xc9d4e6, model: m, real: m.real,
    create(ctx, body) {
      const NP = Math.max(1, m.parts.length, m.cells.length), pt = new THREE.DataTexture(new Float32Array(NP * 12), NP, 3, THREE.RGBAFormat, THREE.FloatType), tu = touchUniforms(), S = pt.image.data, root = new THREE.Group();
      const u = { uPT: { value: pt }, uAff: { value: new THREE.Matrix3() }, uByCell: { value: 0 }, uMelt: { value: 0 }, uFlut: { value: 0 }, uScat: { value: 0 }, uFloor: { value: -h.y }, uSoft: { value: .004 }, uHalf: { value: h }, uGlow: { value: 1 }, ...tu.uniforms };
      const inst = { object: root, emitters: [{ pos: new THREE.Vector3(), color: new THREE.Color(.8, .88, 1), power: .05 }], solids: [], model: m, u, half: h, pieces: { n: 0, set(byCell) { const L = byCell ? m.cells : m.parts; if (!L.length) return []; u.uByCell.value = byCell ? 1 : 0; this.n = L.length; this.list = L; this.clear(); return L; }, put(i, x, y, z, q, gone = 0) { S.set([x, y, z, gone], i * 4); S.set(q ? [q.x, q.y, q.z, q.w] : [0, 0, 0, 1], (NP + i) * 4); S.set([...this.list[i].c, 0], (2 * NP + i) * 4); pt.needsUpdate = true; }, clear() { for (let i = 0; i < NP; i++) { S.set([0, 0, 0, 0], i * 4); S.set([0, 0, 0, 1], (NP + i) * 4); S.set([...(this.list?.[i]?.c ?? [0, 0, 0]), 0], (2 * NP + i) * 4); } pt.needsUpdate = true; } } };
      inst.pieces.set(false); let look = null; const init = m.cloud ? 'points' : 'real'; inst.looks = m.cloud ? ['points', 'glow'] : Object.keys(LOOKS);
      inst.setLook = id => { if (id === 'own') id = init; if (!inst.looks.includes(id)) return false; look?.dispose(); root.clear(); look = buildLook(id, { ctx, m, geos: G(), u, body, inst }); root.add(...look.objects); inst.solids.length = 0; if (look.solid) inst.solids.push(...look.objects.filter(o => o.isMesh)); inst.emitters[0].power = look.power ?? .05; inst.emitters[0].color.copy(look.tint ?? new THREE.Color(.8, .88, 1)); inst.look = id; return true; };
      inst.setLook(body.look && body.look !== 'own' ? body.look : init); let explode = 0;
      Object.assign(inst, { explode: 0,
        update(ctx, B) { const dt = ctx.dt; tu.tick(ctx, B); u.uGlow.value = damp(u.uGlow.value, .75 + .4 * B.energy, 4, dt); if (B.motion === 'exploded' || explode > .002) { const want = B.motion === 'exploded' ? clamp(.45 + .55 * Math.max(inst.explode, B.stretch.amount) + .06 * Math.sin(ctx.t * .8), 0, 1.3) : 0; explode = damp(explode, want, 5, dt); const L = m.parts.length > 1 ? inst.pieces.list === m.parts ? m.parts : inst.pieces.set(false) : inst.pieces.list === m.cells ? m.cells : inst.pieces.set(true); if (!B.kindState?.broken) for (let i = 0; i < L.length; i++) { const c = L[i].c; inst.pieces.put(i, c[0] * explode * 1.15, c[1] * explode * 1.15, c[2] * explode * 1.15); } } look?.update?.(ctx, B); },
        poke(t) { if (t) tu.ripple(t.p); }, clap() { tu.ripple(new THREE.Vector3()); }, dispose() { look?.dispose(); pt.dispose(); } }); return inst;
    } };
}
