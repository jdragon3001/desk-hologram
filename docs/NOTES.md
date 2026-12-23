# Desk hologram: research notes, 2026-12-23 00:10 (project folder untouched since the pause)
Goal: a hologram living in the webcam picture that you touch and that answers; also locked into phone clips. Plan: hologram/plans/04-desk-hologram.md.
(The write pause was lifted by the owner on 2026-12-23.)

## On disk (projects/desk-hologram, branch run/build; 1 commit, rest uncommitted)
Contracts, owners, brief, library design (docs/). App core, camera source, host, registry, headless capture tool. Room: fake desk works, live is a stub.
Hands: tracker, solver, size learning, synthetic hands; touch engine missing. threads.js (GPU spring threads) written; thread.js missing. src/video written, never run.
server/video.mjs written; solve.py missing. Room models downloaded. Light, import, sound, page: only placeholders. Nothing joined, nothing measured, no check passes yet.
13 tracks were cut off mid-work: restart each with "continue from the files on disk", at most a few at a time.

## Picks (S = read at source, R = search summary only, G = my judgement)
- Camera solve: pycolmap 4.2.1 has arm64 wheels, GLOMAP global mapper, ALIKED + LightGlue through ONNX (S). So no Homebrew COLMAP. Hybrid: DA3 depth/pose as start and fallback, COLMAP bundle adjustment for drift (G). DA3 paper claims 35.7% better pose than VGGT (R). Bake-off still owed.
- Room, once: MoGe-2 small (metric points, normals, fov) (R). Its ONNX needs the scale/fov step done by us (R). Every frame: DA V2/V3 small fp16, fitted to the learned room (G). No published M2 browser speed; measure at 322 and 518 px.
- Hands: no published cm accuracy for MediaPipe + known hand size. Must measure on rendered hands. World landmarks are hand-centred metres (R).
- Photo to 3D: TripoSR first (MIT, ~6 GB; Mac support not stated, must try) (S). Runner-up Hunyuan3D 2.1 Mac port: 5.7 min shape + 8.5 min texture on M4 Pro, ~30 GB, licence excludes EU/UK/Korea (S). TRELLIS.2 is out: DINOv3 weights gated, texture bake 66-224 min and broken on M1 Max (S).
- Model search: Poly Haven GET /assets?type=models, /files/{id}; no login, but User-Agent must name the app: use generic "desk-hologram", no personal data (S). NASA repo (free) and Khronos samples (per-model licence) (S). Smithsonian API unconfirmed.
- Breaking: @dgreenheck/three-pinata, Voronoi, needs watertight meshes, worker use unconfirmed (R): fall back to convex-hull or voxel shell when not watertight (G).
- Right way up: stable resting poses by centre of mass over hull faces, as trimesh does (R), plus z-up default for STL/STEP (G).
- Splats: Spark 2.4 respects an existing depth buffer (depthTest on, depthWrite off) (S), so our depth pre-fill hides them for free.

## Touch numbers to start from (Meta specs, S)
hover in 15 cm / out 20 cm; fingertip ball 5 mm; release after 2 mm pull-back; pinch starts 1.6 cm, ends 2 cm above closest or 3 cm; palm grab .9 / .85, palm hover 8 / 10 cm; fast finger widens the hit zone up to 5.5 cm from .4 to 1.4 m/s.
Ultraleap grab .8 on / .6 off (R). Ours should use the wider Ultraleap gap, because webcam hands are noisier (G).
Felt delay limit ~100-110 ms (haptic studies, R); sound under 30 ms feels live (R). C1's 80 ms leaves about one camera frame of slack after tracking.

## Reference creature (research/thread-motion.md)
700-800 seeds on a flattened ball, each drawing the field line through it between 4-5 moving hubs; one number, line length, makes every form. Light linear 1:.35:.56.

## Order when allowed
1 thread.js + touch engine + fake room: one finger, one ball (hardest part). 2 live room + light on the desk. 3 real clips, C1-C3. 4 library, import, sound, page. 5 phone video. 6 polish loop.
Heavy: few agents at once; the first launch had 15 here with 10 other plans and overloaded the Mac.

## Phone video: which method wins so far (solver track, 2026-12-23 03:20)
Winner so far: **hybrid**, Depth Anything 3 Large for the first guess + sub-pixel tracks + our own bundle adjustment (video/solve.py). It is the only one measured yet; the rivals (DA3 alone, VGGT-1B alone, COLMAP global mapper) are installed and scripted in video/test/bakeoff.sh but have NOT run.
Measured, one ray-cast 1080p room with exact truth, 2.5 s, 60 degree walk round a desk (not photo-real; the Blender rooms are not there yet):
| | value | bar |
|---|---|---|
| pinned points, camera swim, median / p95 / worst | 0.09 / 0.30 / 0.70 px | p95 < 1.5 |
| point dropped on our desk plane in frame 1, then watched, median / p95 | 2.5 / 7.6 px | none set |
| focal length error: network alone / after adjustment | -0.4 % / -0.16 % | |
| dense depth error, median (size taken out) | 0.7 to 1.5 % | |
| real size | 1.96 x too big in this made-up room | must be judged on real clips |
| processor time | 52 s; wall time 8 min on the overloaded Mac, so unknown | under 5 min for 10 s |
Small 480x270 tests with stand-in depth: tripod p95 0.6 px, pan p95 0.9 px. Real phone clips: none solved yet (queued).
