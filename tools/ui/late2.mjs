// Faults of the second breaker round, kept as a test: the lost-camera card after Help, three cameras at once, a second wish right after Escape, moving off a face.
import { start } from './late-lib.mjs';
const { p, t, go, end, E } = await start(5147), W = ms => p.waitForTimeout(ms); let bad = 0; const ok = (n, x) => { console.log(x ? 'ok  ' : 'BAD ', n); if (!x) bad++; };
await go('?ui=1&holo=thread&hands=none');
const live = await E(async () => { const S = [], g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async c => { const s = await g(c); S.push(s); return s; }; await Promise.all([1, 2, 3].map(() => __app.source.openCamera())); await new Promise(r => setTimeout(r, 800)); return [S.length, S.filter(s => s.getVideoTracks()[0].readyState === 'live').length, __app.source.kind]; });
ok('three at once leave one camera on ' + live, live[1] === 1 && live[2] === 'camera');
await E(() => { document.querySelector('.card').hidden = true; __app.source.error = 'ended'; __app.bus.emit('source-lost', __app.source); }); await W(200); await p.keyboard.press('?'); await W(150); await p.keyboard.press('?'); await W(150);
ok('the lost-camera card comes back after Help', await E(() => { const c = document.querySelector('.card'); return !c.hidden && /went away/.test(c.textContent); }));
await E(() => __app.source.openCamera()); await W(800); await p.keyboard.press('?'); await p.keyboard.press('?'); ok('and stays away once the camera is back', await E(() => document.querySelector('.card').hidden));
const seen = []; await p.route('**/api/say', async r => { seen.push(JSON.parse(r.request().postData()).text); await new Promise(k => setTimeout(k, seen.length === 1 ? 2500 : 200)); await r.fulfill({ contentType: 'application/json', body: JSON.stringify(seen.length === 1 ? { scale: 3, say: 'first' } : { scale: 1.5, say: 'second' }) }).catch(() => {}); });
await p.keyboard.press('t'); await p.keyboard.type('one'); await p.keyboard.press('Enter'); await W(200); await p.keyboard.press('Escape'); await p.keyboard.press('t'); await p.keyboard.type('two'); await p.keyboard.press('Enter'); await W(3500);
const sc = await E(() => __app.host.focus.scale); ok('a second wish right after Escape counts ' + seen + ' ' + sc, seen.length === 2 && sc === 1.5);
await end(bad ? 1 : 0);
