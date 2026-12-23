// Compile every light shader without a browser, after each edit: node tools/light/compile.mjs   (five other tracks draw with these files)
import * as S from '../../src/render/shaders.js'; import { COMMON } from '../../src/render/pass.js'; import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const outs = { GBUF: 2, LIGHT: 3, BACKDROP: 2 }, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'light-')); let bad = 0, n = 0;
for (const [k, src] of Object.entries(S)) { if (typeof src !== 'string' || !/void main/.test(src) || /^(BGV|SOLIDV)$/.test(k)) continue; n++;
  const decl = Array.from({ length: outs[k] ?? 1 }, (_, i) => `layout(location=${i}) out highp vec4 o${i || ''};`).join('\n'), f = path.join(dir, k + '.frag');
  fs.writeFileSync(f, '#version 300 es\n' + (k === 'SOLIDF' ? src : `${COMMON}in vec2 vUv;\n${decl}\n${src}`)); const r = spawnSync('glslangValidator', [f], { encoding: 'utf8' }); if (r.error) { console.log('glslangValidator is missing'); process.exit(2); } if (r.status) { bad++; console.log(k, r.stdout.slice(0, 900)); } }
fs.rmSync(dir, { recursive: true }); console.log(bad ? `${bad} of ${n} broken` : `${n} shaders compile`); process.exit(bad ? 1 : 0);
