---
name: new-hologram
description: Use when someone wants a new hologram for desk-hologram ("make a hologram of ...", "add a ... to the library"), to write one self-registering file that answers touch in its own way, and prove it runs before anyone looks.
---
# Make a hologram
One hologram is one file, `src/holo/holograms/<id>.js`. It registers itself. Touch nothing else, except `assets/<id>/` for free data and your row in `docs/LIBRARY.md`.

1. **Find its verb first.** Read the table in `docs/LIBRARY.md`. Write one sentence: "When a finger does X, it does Y, and no other hologram does that." No sentence, no hologram. Add the row.
2. **Look up the real thing** (how it moves, its numbers, its colours). A gear train has true ratios, a planet has its true tilt. Write the facts used in the file's opening comment, two lines.
3. **Copy the nearest relative** and change it:
   - light lines or a creature of threads: `filament.js` with `kit/threads.js`
   - built things with parts: `engine.js` with `kit/build.js`; parts must come apart on stretch
   - thousands of grains: `sand.js` with `kit/gpu.js`
   - clouds and gas: `storm.js` with `kit/cloud.js`; flat flowing smoke: `smoke.js`
   - one smooth solid (metal, flesh): `heart.js`
   - soft bodies: `jelly.js`
4. **Rules that decide whether it survives**
   - Body-local metres, y up, front is +z, 0.18 to 0.23 m across. Linear light, 0 to about 6.
   - It must read on a bright desk: draw with cover (`gl_FragColor` alpha above 0.5) in its core, never only additive.
   - Read `body.touches` every frame. `t.p` is where the finger is, `t.near` rises before contact, `t.depth > 0` is contact. Answer in the same frame, overshoot, settle. Nothing pops.
   - If its shape is not about a ball, return `distance(p)`: signed metres from a body-local point to its surface, negative inside. That is what the finger touches; without it touch happens on a ball around it.
   - `emitters` follow its real brightness: that is what lights the desk. About 0.15 calm to 1 excited.
   - Start `Vector4` uniforms as `(0,0,0,0)`: the default w is 1 and makes ghost fingers.
   - `dispose()` frees every geometry, material, texture and render target.
   - Handle at least poke, clap, wave, throw, snap, bounce, beat, and `mood.asleep`.
5. **Prove it runs:** `node tools/dry.mjs <id>` until it prints `ok` (it plays 200 frames, fires every event, compiles the shaders). Under 2 ms update.
6. **Look at it:** `tools/lead.sh <id> <id> 20,60,85 poke` writes `out/raw/lead/<id>.png`: idle, touched, after. Open the picture. Fix what a stranger would criticise first, then once on a bright clip: `tools/lead.sh <id>b <id> 20,60,85 poke /media/clips/webcam/<a bright one>.mp4`.
   Pictures wait in a shared list. Ask for all of them in one command (`a,b,c` as ids), run it in the background and read your file again meanwhile. If none has come after 30 minutes, say "not seen", never "done".
7. Say in one line what it does, and what is still weak.
