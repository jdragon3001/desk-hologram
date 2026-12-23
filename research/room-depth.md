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
- Heavy grain, 60 s (tools/room/still.mjs, 05:49): 0.027% of pixels ever change (bar 0.05%), desk -0.348 (true -0.35), fov 48.7 (true 45).
- Weak: hands lying flat on a desk are within a few cm and are not separated by the depth model. The hand tracker's own depth must do it.

## Field of view (05:20, tools/room/fov.mjs, vertical degrees)
The learning model reads one picture's field of view 5-25% off, and wide lenses come out too narrow. Distance follows it: 41.5 instead of 52 put the whole room 35% too far. The hand tracker uses the same camera, so a hand's size cannot reveal the error.
Error of tan(half angle), mean / rms:
| Look | 10 real rooms (37.1) | 5 rendered wide views (52-62) | stage (45) |
|---|---|---|---|
| whole picture, grey bars, plain + flipped (old) | -6 / 10% | -25 / 25% | +6% |
| middle cut to 4:3 | +2 / 7% | -19 / 20% | +12% |
| squeezed to 4:3 | +11 / 14% | -5 / 7% | +21% |
| mean of cut and squeezed | +8 / 10% | -11 / 12% | +17% |
| mean of all three (in use) | +2 / 7% | -16 / 17% | +13% |

- Over all 16 pictures together: old 16% rms, cut and squeezed 11%, all three 11%. The last two tie; the three won because real photos count more here than renders.
- The old single reading of 41.5 is 68 degrees ACROSS, inside the usual 55-78 for webcams. The rendered views are 82-94 across, wider than usual webcams: a webcam prior makes them worse, not better. So the prior (43 tall, give or take 20%) is used for real cameras only, and every learning adds a reading for that camera (by its name, kept between visits). The storing has not been tried with a real camera.
- Hand shape in perspective as a second cue: tried on t01 and t02 with exact joints and no noise. The misfit changes by under 0.1 mm between 35 and 65 degrees and has its minimum at 35 for a true 60. Dropped.
- The 37.1 for the real rooms comes from the Kinect's focal length and an assumed cut, so it is approximate.

## Frame rate (04:5x, tools/room/fps.mjs: time between frames the GPU has really finished, 8 s each, 1280x720, Mac shared)
| Page | median | 95% | 99% | worst | late |
|---|---|---|---|---|---|
| whole app, no depth model | 16.7 ms | 19.2 | 24.2 | 32.8 | 4 of 479 |
| whole app, depth model at 7.5 a second | 16.8 ms | 19.3 | 24.7 | 33.5 | 4 of 479 |

The model costs no extra late frames. Learning itself (about a second) is not in these numbers. The earlier 60 fps figure from 02:04 was no evidence and is dropped.

## Design
1. Learn: 18 frames, median colour, MoGe-2 on it twice (plain and flipped) and twice more in 4:3 for the field of view, sharpened to the picture's edges.
2. Understand: gravity from surface directions, desk = strongest level surface in reach, walls, spot, light. Desk pixels go exactly on the plane.
3. Hands: a tracked hand's distance sets how far things in front stand out from the room (arm, held things), and its middle's colour decides which pixels near the outline are hand.
3. Live: small model fitted per frame to the learned room on unchanged pixels, remaining error spread smoothly from known pixels. Nothing changed = no model run at all.
4. Draw: pixels that match the room take the learned depth; changed and nearer pixels take live depth, edges chosen by the picture's own colours, with hysteresis.
5. Heal: farther and steady 1.2 s = learned; nearer and steady 30 s = learned. Blocks that all shift = bump = relearn.
