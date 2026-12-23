# Room depth from one webcam: bake-off and design (2026-12-23)
Bench: `tools/room/bench.mjs`, Chrome headless, onnxruntime-web 1.31.1 WebGPU in a worker, M2 Max. Time = median (worst) of 12 runs, data read back.
Picture: the stage plate (dark red desk, true depth). Errors: median over pixels. "Fitted" = after the best straight-line fit to the truth, which is what live use does.

| Model | Input | ms (worst) | Error as given, metres | Error fitted (90% of pixels under) | Note |
|---|---|---|---|---|---|
| Depth Anything V2 small | 574x322 | 27 (43) | relative only | 1.4% (5.1%) | live pick so far |
| Depth Anything V2 small | 448x252 | 21 (23) | relative only | 2.0% (7.0%) | fallback size |
| Depth Anything V2 small | 700x392 | 93 (124) | relative only | 1.5% (5.1%) | no gain |
| MoGe-2 small | 560x420 | 156 (184) | 3.7% | 1.4% (5.2%) | learning pick so far; points, normals |
| DepthPro2 focal | 672x384 | 29 (40) | - | - | says 30.5 deg vertical, true 45; picture was stretched to fit |
| Metric3D small | 616x336 | 76 (85) | 43.5% | 44.5% (70.7%) | probably fed wrongly here (canonical focal, 0-255 input); not a fair loss |
| Depth Anything V3 small | 574x322 | fails | | | ResizeBicubic shader is invalid in this onnxruntime; not retried: dropped to free the shared queue |
| Depth Anything V2 metric indoor | 574x322 | fails | | | WebGPU buffer error, not retried |
| DepthPro2-S | 672x384 | not run | | | harness bug (missing focal input), fixed, never run |

Limits of this table: ONE picture, on a shared Mac. 18 NYUv2 pictures with Kinect depth are ready in media/truth/room (`tools/room/nyu.py`) and not run yet.
The MoGe run in the table was stretched from 16:9 to 4:3; the app letterboxes instead, which is not measured yet.

So the pick is "works and good enough", not "beat every rival": three candidates never got a fair run.

## In the app, stage plate only (view.mjs, 01:37)
Desk y -0.356 (true -0.350), pitch -13.4 deg (true -12), fov 47.4 (true 45), depth 5.2% small overall, shape error 2.9% median / 8.5% at 90%. Seen by eye: ball cut out along its edge, mug clean.

## Design
1. Learn: 18 frames, median colour, MoGe-2 on it twice (plain and flipped), sharpened to the picture's edges.
2. Understand: gravity from surface directions, desk = strongest level surface in reach, walls, spot, light. Desk pixels go exactly on the plane.
3. Live: small model fitted per frame to the learned room on unchanged pixels, remaining error spread smoothly from known pixels. Nothing changed = no model run at all.
4. Draw: pixels that match the room take the learned depth; changed and nearer pixels take live depth, edges chosen by the picture's own colours, with hysteresis.
5. Heal: farther and steady 1.2 s = learned; nearer and steady 30 s = learned. Blocks that all shift = bump = relearn.
