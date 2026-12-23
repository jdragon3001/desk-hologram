// node tools/room/probe.mjs <model.onnx> : inputs/outputs as Chrome sees them
import { open } from './lib.mjs'; import fs from 'node:fs';
const o = await open('test/blank.html', { port: 5141 }); const list = process.argv.slice(2);
for (const m of list) console.log(m, JSON.stringify(await o.page.evaluate(async m => { const w = new Worker('/tools/room/bench-worker.js', { type: 'module' }); return new Promise(k => { w.onmessage = e => { k(e.data); w.terminate(); }; w.onerror = e => k('ERR ' + e.message); w.postMessage({ type: 'load', url: '/vendor/models/' + m }); }); }, m)));
await o.close(); process.exit(0);
