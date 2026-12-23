// Many looks from one browser. node tools/light/look.mjs jobs.json out/raw/light/x   jobs: [{ url, frames:60, name, shots:[{ name, look:{..}, js:'code', view:'texture path' }] }]
// Run it through the queue: tools/q node tools/light/look.mjs ...
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = process.argv[3], port = 5146; fs.mkdirSync(out, { recursive: true });
const srv = spawn(process.execPath, ['server.mjs', String(port)], { stdio: 'ignore' }); let b;
try { await new Promise(r => setTimeout(r, 500)); b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  for (const j of jobs) { const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), log = []; p.on('console', m => { const t = m.text(); if (['error', 'warning'].includes(m.type()) && !/face detector|SwiftShader|GPU stall/.test(t)) log.push(t.slice(0, 500)); }); p.on('pageerror', e => log.push(e.message));
    await p.goto(`http://localhost:${port}${j.url}&shot=1`); await p.waitForFunction('window.__app?.booted', null, { timeout: 90000 }); if (j.before) await p.evaluate(j.before); if (j.frames !== 0) await p.evaluate(n => __app.step(n), j.frames ?? 60);
    for (const s of j.shots ?? [{ name: '' }]) { const v = await p.evaluate(async s => { const a = __app, R = a.render; let r; if (s.look) Object.assign(R.look, s.look); if (s.js) r = await (0, eval)(`(async()=>{${s.js}})()`); if (s.step !== 0) await a.step(s.step ?? 1, s.dt ?? 1 / 1000);
        if (s.view) { const THREE = await import('three'), { material, draw } = await import('/src/render/pass.js'); const t = s.view.split('.').reduce((o, k) => o[k], R.targets()); draw(a.renderer, material(`uniform sampler2D t; void main(){ vec4 c = texture(t, vUv); o = vec4(${s.show ?? 'pow(max(c.rgb,0.),vec3(.4545))'}, 1.); }`, { t: t.texture ?? t }), null); } return r; }, s);
      await p.screenshot({ path: `${out}/${j.name ?? 'a'}${s.name ? '-' + s.name : ''}.png` }); if (v !== undefined) console.log(j.name, s.name, JSON.stringify(v)); }
    const e = await p.evaluate(() => __app.errors); if (e.length || log.length) console.log(j.name, [...new Set([...e, ...log])].join('\n').slice(0, 3000)); await p.close(); }
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; } await b?.close(); srv.kill();
