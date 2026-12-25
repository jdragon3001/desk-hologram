import * as THREE from 'three';
import { createBus } from './bus.js';
import { createSource } from './source.js';
import { createHost } from '../holo/host.js';
import { createRender } from '../render/index.js';
import { createUI } from '../ui/index.js';
import { createSound } from '../sound/index.js';
import { installBring } from '../bring/index.js';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shot') });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the last pass writes display values itself
renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.info.autoReset = false;
const saved = (() => { try { return JSON.parse(localStorage.getItem('desk-hologram') || '{}'); } catch { return {}; } })();
const ctx = {
  t: 0, dt: 1 / 60, renderer, canvas, camera: new THREE.PerspectiveCamera(60, 16 / 9, .02, 30), scene: new THREE.Scene(), bus: createBus(), params: q,
  settings: { sync: true, mirror: true, outH: 1080, sound: .5, light: 1, ...saved, ...(q.has('quality') ? { quality: q.get('quality') } : {}) },
  frame: { id: -1, time: 0, w: 1280, h: 720, tex: null, small: null }, faces: { list: [] },
  audio: { level: 0, bass: 0, mid: 0, treble: 0, beat: 0, clap: false, on: false }, perf: { fps: 0, ms: 0 }, ready: false,
};
ctx.saveSettings = () => { try { localStorage.setItem('desk-hologram', JSON.stringify(ctx.settings)); } catch {} };
ctx.camera.rotation.x = -.2;
window.__app = ctx; ctx.errors = [];
addEventListener('error', e => ctx.errors.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => ctx.errors.push(String(e.reason?.stack || e.reason)));

const safe = async (name, f, fallback) => { try { return await f(); } catch (e) { console.error(name, e); ctx.errors.push(name + ': ' + (e.stack || e)); return fallback; } };
const nothing = { list: [], update() {}, latency: 0 };
async function boot() {
  ctx.sound = await safe('sound', () => createSound(ctx), { play() {}, voice: () => ({ set() {}, stop() {} }) });
  ctx.source = await createSource(ctx);
  ctx.host = createHost(ctx); await safe('bring', () => installBring(ctx));
  ctx.ui = await safe('ui', () => createUI(ctx), { update() {} });          // first: it paints the opening screen
  ctx.render = await safe('render', () => createRender(ctx));
  const clip = q.get('clip'), fixed = q.has('t0');
  // no camera: a rendered desk stands in, with exact depth, and the mouse is the finger
  ctx.useStage = async () => { if (ctx.stage) return; ctx.stage = true; await ctx.source.openClip('/assets/stage/stage.mp4', { mirror: false, play: !fixed }); ctx.stageGo?.(); const { createRoom } = await import('../room/index.js'), old = ctx.room; ctx.room = createRoom(ctx, { fake: true }); if (old && old !== ctx.room) old.dispose?.(); };
  // the camera came after all (allowed late, plugged back in): leave the rendered desk and learn the real one
  ctx.bus.on('source', async s => { if (s.kind !== 'camera' || !ctx.stage) return; ctx.stage = false; const { createRoom } = await import('../room/index.js'), old = ctx.room; ctx.room = await createRoom(ctx); old?.dispose?.(); });
  const src = q.get('stage') ? ctx.useStage() : q.get('job') ? null : clip ? ctx.source.openClip(clip, { mirror: q.get('mirror') === '1', play: !fixed }) : ctx.source.openCamera(ctx.settings.camera);
  const room = q.get('stage') ? Promise.resolve(null) : q.get('job') ? Promise.resolve(null) : safe('room', async () => (await import('../room/index.js')).createRoom(ctx), null);
  const hands = safe('hands', async () => { const s = q.get('hands'); if (s === 'none' || s === 'mouse') return { list: [], state: 'none', update() {}, dispose() {} }; return s ? (await import('../hands/synthetic.js')).createSyntheticHands(ctx, s) : (await import('../hands/index.js')).createHands(ctx); }, nothing);
  if (!q.get('stage') && !q.get('job') && q.get('you') !== '0') ctx.person = await safe('person', async () => (await import('../room/person.js')).createPerson(ctx), null);
  const touch = safe('touch', async () => (await import('../touch/index.js')).createTouch(ctx), nothing);
  await Promise.race([src, new Promise(r => { ctx.stageGo = r; })]); if (q.get('job')) await safe('video', async () => (await import('../video/index.js')).openJob(ctx, q.get('job')));
  if (fixed) { await room.then(r => ctx.room = r ?? ctx.room); await hands.then(h => ctx.hands = h); await touch.then(h => ctx.touch = h); }
  else { room.then(r => { if (!ctx.stage) ctx.room = r ?? ctx.room; else r?.dispose?.(); }); hands.then(h => ctx.hands = h); touch.then(h => ctx.touch = h); }
  await safe('hologram', () => ctx.host.start(q.get('holo') || ctx.settings.holo || 'filament')); ctx.room?.fit?.(ctx.host.focus);
  Promise.all([room, hands, touch]).then(() => { ctx.ready = true; ctx.bus.emit('ready'); });
  if (!fixed) requestAnimationFrame(loop);
  ctx.booted = true;
}
let last = 0, acc = 0, cnt = 0, live = 0;
function advance(dt) {
  ctx.dt = Math.min(dt, 1 / 20); ctx.t += ctx.dt; renderer.info.reset();
  ctx.audio.clap = false; ctx.sound.update?.(ctx);
  const fresh = ctx.source.tick(ctx.t), s = ctx.source;
  ctx.frame.fresh = fresh; ctx.frame.liveId = s.latest?.id ?? -1; ctx.frame.small = s.small; ctx.frame.w = s.w; ctx.frame.h = s.h;
}
function finish() {
  // the picture on screen is one that both the hands and your outline were found in
  let ask = ctx.hands?.resultId; const Y = ctx.person; if (Y?.resultId != null && !ctx.stage && ctx.source.latest) { const k = Y.best(ask ?? Y.resultId) ?? Y.resultId; if (k >= ctx.source.latest.id - 4) ask = k; }
  const shown = ctx.source.shown(ask); if (shown) Y?.show(shown.id); if (ctx.stage && Y) Y.here = false;
  if (shown) { ctx.frame.id = shown.id; ctx.frame.time = shown.time; ctx.frame.mediaTime = shown.mediaTime; ctx.frame.tex = shown.rt.texture; }
  try { ctx.room?.compose?.(ctx); } catch (e) { fail('room', e); } // occlusion depth for the frame actually shown
  try { ctx.mousehand?.update(); } catch (e) { fail('mouse', e); }
  for (const k of ['touch', 'host', 'ui']) try { ctx[k]?.update?.(ctx); } catch (e) { fail(k, e); }
  try { if (ctx.viewCamera) ctx.roomview.frameDraw(); else ctx.render?.frame(ctx); } catch (e) { fail('render', e); }
}
const seen = new Set(); const fail = (k, e) => { const m = k + ': ' + (e.stack || e); if (!seen.has(m)) { seen.add(m); ctx.errors.push(m); console.error(k, e); } };
function loop(now) {
  requestAnimationFrame(loop); const a = performance.now(), dt = last ? (now - last) / 1000 : 1 / 60; last = now;
  if (document.hidden || ctx.paused) return;
  advance(dt); for (const k of ['person', 'room', 'hands']) try { ctx[k]?.update?.(ctx); } catch (e) { fail(k, e); }
  finish(); live = performance.now() - a; acc += dt; cnt++; ctx.perf.ms = ctx.perf.ms * .95 + live * .05;
  if (acc > .5) { ctx.perf.fps = cnt / acc; acc = cnt = 0; }
}
// exact stepping for tests and film: every worker is waited for (room.settle / hands.settle are optional promises)
ctx.stepAt = async (clipT, dt = 1 / 30) => {
  if (ctx.source.kind === 'clip') await ctx.source.seek(clipT);
  advance(dt); for (const k of ['person', 'room', 'hands']) { try { ctx[k]?.update?.(ctx); await ctx[k]?.settle?.(); } catch (e) { fail(k, e); } }
  finish();
};
ctx.step = async (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) await ctx.stepAt(ctx.t + dt, dt); return ctx.t; };
boot().catch(e => { console.error(e); ctx.errors.push(String(e.stack || e)); });
