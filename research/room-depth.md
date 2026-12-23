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

Limits of this table: ONE picture, on a shared Mac. 18 NYUv2 pictures with Kinect depth are ready in media/truth/room (`tools/room/nyu.py`) ; the finished pipeline ran on 7 of them, below.
The MoGe run in the table was stretched from 16:9 to 4:3; the app letterboxes instead (next sections).

So the pick is "works and good enough", not "beat every rival": three candidates never got a fair run.

## In the app, stage plate only (view.mjs, 01:37)
Desk y -0.356 (true -0.350), pitch -13.4 deg (true -12), fov 47.4 (true 45), depth 5.2% small overall, shape error 2.9% median / 8.5% at 90%. Seen by eye: ball cut out along its edge, mug clean.

## In the app, 7 real rooms (NYUv2, Kinect depth, MoGe-2 pipeline)
| Room | Size off | Shape error median / 90% | fov (reference 37.1) |
|---|---|---|---|
| nyu012 | -19% | 4.0 / 7.6% | 37.4 |
| nyu036 | +11% | 3.0 / 13.8% | 33.0 |
| nyu048 | +14% | 4.3 / 13.1% | 32.4 |
| nyu054 | +3% | 3.1 / 12.5% | 29.8 |
| nyu066 | -4% | 2.7 / 7.4% | 30.6 |
| nyu084 | +6% | 1.2 / 3.8% | 33.5 |
| nyu090 | -7% | 5.0 / 10.0% | 32.4 |

Size is one webcam's weak spot: up to 19% off. The fov reach is computed from the Kinect's focal length and an assumed cut of the picture, so treat it as approximate; still, 6 of 7 come out narrower.

## Real clips, by eye
- Cafe (cup, two hands), kitchen man, dim keyboard, mug and laptop: desk grid lies on the desk, cup and person clean.
- Found and fixed: straight-down desk was read as a wall; hands learned as part of the room left a ghost for 1.2 s; scraps of level surface counted as a desk; heavy grain made 2.2% of pixels change in 60 s.
- Weak: hands lying flat on a desk are within a few cm and are not separated by the depth model. The hand tracker's own depth must do it.

## Frame rate
Bench 02:04 showed 60.0 fps on every tick with the model running (29.5 ms per run at 518 px). NOT evidence that the GPU keeps up: headless ticks stay on schedule regardless. The fence-based test (tools/room/fps.mjs) is the one to quote.

## Design
1. Learn: 18 frames, median colour, MoGe-2 on it twice (plain and flipped), sharpened to the picture's edges.
2. Understand: gravity from surface directions, desk = strongest level surface in reach, walls, spot, light. Desk pixels go exactly on the plane.
3. Live: small model fitted per frame to the learned room on unchanged pixels, remaining error spread smoothly from known pixels. Nothing changed = no model run at all.
4. Draw: pixels that match the room take the learned depth; changed and nearer pixels take live depth, edges chosen by the picture's own colours, with hysteresis.
5. Heal: farther and steady 1.2 s = learned; nearer and steady 30 s = learned. Blocks that all shift = bump = relearn.
