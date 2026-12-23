// Plugs looks, bodies, motions, arrangements and model search into the host.
import { KINDS } from './bodies.js';
import { createArrange } from './arrange.js';
import { createSearch } from './library.js';
export function installBring(ctx) {
  const H = ctx.host; Object.assign(H.kinds, KINDS); const f = () => H.focus;
  // looks exist only where there is a surface to draw; the library's own holograms are what they are
  H.looks = { get ids() { return f()?.inst?.looks ?? null; }, set(b, id) { if (b.inst.setLook?.(id)) b.look = id; }, apply() {} };
  const M = { own() {}, still(b) { b.angVel.set(0, 0, 0); }, turning(b, dt) { if (!b.held && b.bodyKind === 'float') b.angVel.y += (.9 - b.angVel.y) * Math.min(1, dt * 3); }, exploded(b, dt) { M.turning(b, dt * .4); }, music(b, dt, ctx) { const a = ctx.audio, k = a.on ? a.bass : .35 + .35 * Math.sin(ctx.t * 2.1); b.angVel.y += ((.4 + 2.2 * (a.on ? a.mid : .2)) - b.angVel.y) * Math.min(1, dt * 3); b.group.scale.multiplyScalar(1 + .14 * k); if (b.bodyKind === 'float') b.group.position.y += .02 * k; }, follow(b, dt, ctx) { const p = b.attention ?? ctx.faces.list[0]?.pos; if (p && b.bodyKind === 'float' && !b.held) { const d = p.clone().sub(b.pos); if (d.length() > b.radius + .09) b.vel.addScaledVector(d.normalize(), dt * 1.1); } } };
  H.motions = { ids: ['own', 'still', 'turning', 'exploded', 'music', 'follow'], set(b, id) { if (M[id]) b.motion = id; }, apply(b, dt) { const m = M[b.motion]; if (m && b.motion !== 'own') { m(b, dt, ctx); b.group.updateMatrixWorld(true); } } };
  ctx.arrange = createArrange(ctx); ctx.search = createSearch(ctx);
}
