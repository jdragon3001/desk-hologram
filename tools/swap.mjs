// How long does the picture freeze when a hologram is swapped in?  node tools/swap.mjs [id ...]   (compares nothing; prints the longest gap between frames)
import { open } from './room/lib.mjs';
const o = await open('?holo=thread&stage=1&hands=none', { port: 5147, w: 1920, h: 1080, quiet: true }), p = o.page; let bad = 0;
try {
  await p.waitForFunction('window.__app?.booted', null, { timeout: 120000 }); await p.waitForTimeout(2000);
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : await p.evaluate(() => fetch('/api/holograms').then(r => r.json()));
  for (const raw of ids) { const id = raw.id ?? raw, r = await p.evaluate(async id => { const t = []; let on = true; const f = () => { t.push(performance.now()); on && requestAnimationFrame(f); }; f(); const a = performance.now(); await __app.host.swap(id); const w = performance.now() - a; await new Promise(r => setTimeout(r, 2500)); on = false; const g = t.slice(1).map((x, i) => x - t[i]); return { wait: Math.round(w), freeze: Math.round(Math.max(...g)), over100: g.filter(x => x > 100).length }; }, id); if (r.freeze > 400) bad++; console.log(id.padEnd(14), JSON.stringify(r)); }
} catch (e) { bad++; console.log('FAIL', e.message.slice(0, 200)); }
await o.close(); console.log(bad ? bad + ' freeze the picture' : 'ok'); process.exit(bad ? 1 : 0);
