# Contracts
How the parts talk to each other. Adding fields is fine; changing a shape means changing every reader.

Browser app, plain ES modules, no build step. three r188 **WebGLRenderer** (WebGL2, GLSL). `server.mjs` serves the app on 5140
and maps bare imports with an import map in `index.html`. Tests use 5141-5149. ML runs in workers. Never block the main thread > 4 ms.

## Space
- Metres, right-handed, **y is up along gravity**, desk is a horizontal plane at `room.desk.y`. The camera sits near the origin with a
  real pose: `ctx.camera` (THREE.PerspectiveCamera), pitch comes from `room`. In phone-video mode it moves every frame. Never assume identity.
- **Mirroring happens once, at ingest** (`core/source.js`). Every texture, bitmap and landmark after it is already mirrored. Never flip again.
- Colour: everything between ingest and the last pass is **linear light**. Texture `ctx.frame.tex` is linear half-float.

## Frame loop (core/app.js)
`source.tick → room.update → hands.update → faces → touch.update → host.update (all holograms) → render.frame`

```js
ctx = {
  t, dt,                 // seconds; dt clamped to 1/20
  renderer, camera, scene,       // scene holds hologram objects only
  frame:  { id, time, w, h, tex, small },   // small: mirrored ImageBitmap-able canvas for ML (640 wide)
  room, hands, faces, audio, touch, host, render, sound, settings, bus,   // bus: EventTarget-like on(name,fn)/emit(name,data)
}
```

## room  (src/room/index.js → createRoom(ctx))
```js
room = {
  state: 'learning'|'ready'|'moved', progress,       // moved = laptop bumped, relearning
  fovY,                                              // degrees, applied to ctx.camera by room
  depthTex,      // R32F DataTexture, live view-space distance along -Z of the camera, METRES, hands included, smoothed, ~518 wide
  bgDepthTex,    // same, learned empty room
  bgColorTex,    // learned empty room colour, linear (may be null)
  depthRT,       // full-quality occlusion depth for this frame: .texture r = metres (edge-aligned to the picture), g = hand mask 0..1
  normalAt?, 
  desk:  { found, y, center:Vector3, polygon:[Vector3], confidence } | null,
  walls: [{ point, normal, extent }],
  light: { dir:Vector3 (towards light), color:Color linear, ambient:Color linear, level },
  camera:{ noise:{a,b} /* sigma^2=a+b*L */, blur /* px */, black },
  spot:  { mode:'desk'|'air'|'palm', pos:Vector3 },  // suggested home
  raycast(u,v) -> { point, normal, kind } ,          // u,v in 0..1, origin top-left
  heightAt(x,z) -> metres,                           // top surface of the room there (objects on the desk included), for physics
}
```

## hands  (src/hands/index.js → createHands(ctx))
```js
hands.list = [{
  id, side:'left'|'right', present, confidence, age,
  joints: Vector3[21],  vel: Vector3[21],      // world metres, MediaPipe order, filtered + predicted to display time
  radii: Float32Array(21),                     // flesh radius at each joint, metres
  palm: { pos, normal /* out of the palm */, vel, open /*0 fist..1 flat*/, up /* normal·worldUp */ },
  pinch:{ strength, pos }, grip /*0..1*/, 
  bones: [[i,j]...]                             // capsules, shared constant
}]
hands.latency   // ms from camera frame to result
```
`src/hands/synthetic.js` exports `createSyntheticHands(ctx, script)` with the same shape for tests (`?hands=poke` etc).

## faces: `faces.list = [{ id, pos:Vector3, forward:Vector3, size }]`
## audio: `{ level, bass, mid, treble, beat /*0..1 decaying*/, clap /*true on the frame*/, on }`

## touch  (src/touch/index.js → createTouch(ctx)); turns hands into meaning for each hologram body
Per body (host object) it fills:
```js
body.touches = [{ key, hand, finger /*0-4 tip, 5 palm*/, p:Vector3 local, v:Vector3 local, r, depth /*>0 inside surface, metres*/, near /*0..1 before contact*/, age, justBegan, justEnded }]
body.held    = null | { hands:[..], mode:'pinch'|'cup'|'grab'|'two', pos, quat }
body.stretch = { amount /*0 none*/, a:Vector3 local, b:Vector3 local, axis }
events on the hologram instance: poke(touch) hold() release() throw(vel) stretch(amount) snap() wave(dir) call() clap() beat()
```

## host + hologram (src/holo/host.js, src/holo/registry.js)
A hologram type is **one file** in `src/holo/holograms/<id>.js`:
```js
export default {
  id:'thread', name:'Thread creature', family:'creature'|'energy'|'machine'|'place'|'matter'|'useful',
  blurb:'one line', color:0xffb8d8, radius:0.11,       // metres, bounding sphere at rest
  body:'float'|'solid'|..., hover:0.16,                // preferred height of its centre over the desk
  create(ctx, body) {
    return {
      object,                        // THREE.Object3D in BODY-LOCAL metres (host moves it)
      update(ctx, body) {},          // every frame
      emitters: [{ pos:Vector3 local, color:Color linear, power }],  // 1..4; lights room and hands. power ~1 = the reference creature
      poke(t){}, hold(){}, release(){}, throw(v){}, stretch(a){}, snap(){}, wave(d){}, clap(){}, beat(b){},   // all optional
      solids:[Object3D],             // optional: opaque meshes that should cast a hard contact shadow
      dispose() {},
    }
  }
}
```
`body` = `{ id, type, pos, quat, vel, angVel, scale, radius, mood:{idle,curious,startled,playful,asleep}, energy, attention:Vector3|null (world point it looks at), touches, held, stretch, toLocal(v), toWorld(v), look, bodyKind, motion }`.
Emissive things use additive blending with **linear HDR** values (0..~8). Opaque or glass things write depth. Occlusion by the real room is automatic: the depth buffer is pre-filled with `room.depthRT` before `ctx.scene` renders, so keep `depthTest:true`.
Every hologram must read `body.touches` and answer in its own way, within the same frame.

## sound (src/sound/index.js): `sound.play(name, {gain, pitch, pos})`, `sound.voice(id) -> {set(params), stop()}`; WebAudio synthesis, no sample files needed.
## render (src/render/index.js → createRender(ctx)): `render.frame(ctx)`; owns every pass after the hologram scene.
## app test hooks: `window.__app` = ctx; URL params: `?clip=/media/x.mp4` (video file as camera), `?hands=<script>`, `?holo=<id>`, `?ui=0`, `?t0=1` (fixed 1/30 s steps through `__app.step(n)`), `?room=fake` (known desk plane, no ML).
