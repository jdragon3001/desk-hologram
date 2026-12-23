---
name: refine-hologram
description: Use when a desk-hologram hologram exists but looks weak, flat, fake or lifeless, or its touch feels canned ("make the fire better", "the jelly looks like plastic"), to raise it by measured before and after pictures instead of guessing.
---
# Make a hologram better
1. **Picture first.** `tools/lead.sh before <id> 20,60,85 poke`, and once on a bright clip. Open both. Copy them to `out/raw/lead/<id>-before.png`. Never edit before you have looked. Several holograms at once: `tools/lead.sh before a,b,c 20,60,85 poke` is one wait in the shared list; run it in the background.
2. **Name the one worst thing** in plain words, from this list, top first. Fix only that, then look again.
   1. Cannot tell what it is at 200 px: bigger shapes, stronger outline, fewer details.
   2. Washed out on a bright desk: more alpha in the core, darker shadow side; not more light.
   3. Glued on: emitters too weak or not moving with it; materials not mirroring the room (`kit/roomtex.js`).
   4. Flat: one key light with a dark side, contact darkening where parts meet, a rim only at grazing angles.
   5. Plastic: roughness varies, colour shifts with thickness, thin parts let light through.
   6. White clipping: keep peaks under about 4 and tint them; white should be tiny.
   7. Touch is canned: move the answer into the simulation (push, drag, let go) instead of playing a pulse. Response scales with finger speed; far parts answer later than near ones.
   8. Looks looped: two slow waves whose periods do not divide.
3. After each change `node tools/dry.mjs <id>`, then the same picture command, and put before and after side by side: `tools/tile.sh out/raw/lead/<id>-ab.png 1 1440 <before> <after>`.
4. **Keep only a clear win.** If you must argue for it, revert it. After two failed tries at the same fault, change the method (look at how another file solves it).
5. Do not break: size, `id`, verb, `dispose()`, 2 ms update. End with the side-by-side picture's path and one honest line.
