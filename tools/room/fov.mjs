// Which way of feeding the learning model sees the field of view best? tools/q node tools/room/fov.mjs
import { open } from './lib.mjs';
const P = [['/media/truth/rooms/daylight-desk', 'picture.png'], ['/media/truth/rooms/daylight-laptop', 'picture.png'], ['/media/truth/rooms/daylight-side', 'picture.png'], ['/media/truth/touch/t01-poke-laptop', 'clip.mp4', 'first'], ['/media/truth/touch/t02-pass-desk', 'clip.mp4', 'first'], ['/assets/stage', 'stage.png', 45]];
for (const n of ['006', '012', '018', '024', '030', '036', '042', '048', '054', '060']) P.push(['/media/truth/room', `nyu${n}.png`, `nyu${n}.json`]);
const o = await open('test/blank.html', { port: 5142 });
const r = await o.page.evaluate(async P => { const { load, run } = await import('/src/room/models.js'), out = []; const moge = await load('moge'), foc = await load('dp2focal').catch(() => null);
  for (const [D, f, x] of P) try { let src, w, h; if (/mp4/.test(f)) { src = document.createElement('video'); src.muted = true; src.src = D + '/' + f; await new Promise((a, b) => { src.onseeked = a; src.onerror = b; src.onloadeddata = () => src.currentTime = .1; }); w = src.videoWidth; h = src.videoHeight; } else { src = await createImageBitmap(await (await fetch(D + '/' + f)).blob()); w = src.width; h = src.height; }
      const T = /json/.test(x) ? { camera: { fovY: (await (await fetch(D + '/' + x)).json()).fov } } : typeof x === 'number' ? { camera: { fovY: x } } : await (await fetch(D + '/truth.json')).json(), W = 640, H = 360, c = new OffscreenCanvas(W, H); c.getContext('2d').drawImage(src, 0, 0, W, H);
      const crop = (cx, s) => { const hh = H * s, ww = hh * 4 / 3, q = new OffscreenCanvas(640, 480); q.getContext('2d').drawImage(src, (cx * W - ww / 2) * w / W, (H - hh) / 2 * h / H, ww * w / W, hh * h / H, 0, 0, 640, 480); return q; }, L = {}; const fmt = a => `${a.fov.toFixed(1)}/${a.scale.toFixed(2)}/${(a.err * 1000).toFixed(1)}`;
      for (const pad of ['grey', 'black', 'mirror']) { L[pad] = fmt(await run(moge, c, W, H, { pad })); L[pad + 'F'] = fmt(await run(moge, c, W, H, { pad, flip: true })); }
      L.crop = fmt(await run(moge, crop(.5, 1), 640, 480)); L.cropF = fmt(await run(moge, crop(.5, 1), 640, 480, { flip: true }));
      const st = new OffscreenCanvas(640, 480); st.getContext('2d').drawImage(src, 0, 0, 640, 480); const s = await run(moge, st, 640, 480); L.stretch = fmt(s);
      if (foc) L.dp2focal = (await run(foc, c, W, H)).fov.toFixed(1); out.push([D.split('/').pop() + ' ' + f, T.camera.fovY, L]); } catch (e) { out.push([D, String(e.message || e.type)]); }
  return out; }, P); for (const [n, t, L] of r) console.log(n, t, JSON.stringify(L)); await o.close(); process.exit(0);
