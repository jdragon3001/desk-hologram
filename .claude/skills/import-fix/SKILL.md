---
name: import-fix
description: Use when a dropped 3D file, splat, picture or video opens wrong in desk-hologram (lying on its side, too small, black, blown up, missing colours, "cannot be opened"), to find which stage broke it and fix that stage for every file, not just this one.
---
# Fix an import
Stages, in order: `src/bring/load.js` (which kind of file) → `worker.js` (read, join corners, right way up, size, parts) → `model.js` (one body that bends) → `looks.js` / `bodies.js`.

1. Put the file in `media/corpus/` and add it to `media/corpus/list.json` (`"expect": "load"` or `"fail"`).
2. `tools/q node tools/bring/c11.mjs 0 1 <part of the name>` prints triangles, time and errors and writes `out/raw/c11/<file>.png`. Open the picture.
3. Match the symptom:
   - on its side or upside down: `upright` in `worker.js`. Formats that are z-up by habit (STL, STEP, 3MF) turn first; then the widest flat resting face decides. Never special-case a file name.
   - tiny, huge, off centre: size and centre step in `worker.js`; stray points far away need the trimmed box, not the full one.
   - black or grey: the material mapping in `load.js`; check `vertexColors`, `metalness` 1 without a map, or a texture with no address.
   - holes or see-through: winding or missing normals; the looks draw both sides, so look at the join step.
   - error in words nobody understands: throw `E('what happened. What to do.')`.
   - slow: time the stage; anything over 50 ms belongs in the worker.
4. Fix the rule. Re-run the file, then all: three jobs, `tools/q node tools/bring/c11.mjs 0 3`, `1 3`, `2 3`. Nothing that worked may break.
5. Say which stage was wrong and what now holds for every file.
