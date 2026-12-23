# Rendered truth (media/truth, git-ignored)
Blender 5.3 Cycles. People: MakeHuman CC0 mesh, skins and clothes. Rooms and props: Poly Haven CC0. The **Landed** list at the end says what is on disk; formats below hold for all sets.

## Shared rules
- `truth.json` beside every picture or clip. Space is the app's (docs/CONTRACTS.md): metres, right-handed, y up along gravity, the (first) camera at the origin looking to -Z, turned only by pitch and roll. **Not mirrored**: open with `&clip=/media/truth/touch/<name>/clip.mp4` and no `mirror`.
- `camera`: `w h fx fy cx cy fovY` (pixels, vertical degrees), `pos`, `quat` xyzw = three.js camera. Pixel u = cx + fx·x/-z, v = cy - fy·y/-z in camera space; pixel centres are at +0.5.
- Depth: little-endian uint16 **millimetres along the camera's -Z** (not along the ray), top row first, 0 = nothing, one exact ray per pixel centre, no blur. Clips: frame after frame, only every `depth.every`-th frame (0, every, 2·every …; 1 if the field is missing; the mask has the same steps).
- Mask: uint8, 0 room, 1 hand (wrist to tips), 2 other skin, 3 clothes, 4 hair or eyes.
- `room`: `desk {y, center, polygon}`, `floorY`, `walls [{point, normal}]`, `lights [{kind, pos|dir, watts, color}]` (`dir` points to the light).
- `exposure`, `noise {a, b, blur, black}`: picture = sRGB(shoulder(x)), x = linear·exposure after a lens blur of `blur` px, plus grain with variance a + b·x (linear), lifted by `black`. shoulder(x) = x below .7, else .7 + .3(1 - exp(-(x - .7)/.3)).
- Frame f is at time f / fps; joints, depth and pose are at the middle of its shutter (`shutter` seconds).

## A. touch/<name>/ : clip.mp4 (1280x720, 30 fps, rendered at 960x540 and enlarged), truth.json, depth.bin and mask.bin (640x360)
An invisible ball is stored, never rendered.
- `ball {radius, home, centre[frame]}`: rests at `home`; while held it rides with the hand, after a throw it flies straight.
- `hands.right|left.joints[frame][21]` MediaPipe order (the person's true side; a tracker that expects a mirrored selfie will name them the other way round). `palm {pos, normal}[frame]`.
- `hands.*.gap[frame][6]`: metres from the ball's surface to the nearest skin of thumb, index, middle, ring, pinky, palm. Negative = inside. From the skin mesh, not from joints.
- `contacts [{type: begin|end, hand, part 0-5, t, held}]`: seconds where a gap crosses 0, between frames. First touch = first `begin`.
- `holds [{mode pinch|cup|grab|two, side, begin, end, throw?}]`, `flick` (seconds).
- Front or behind (C2): a pixel inside the ball's outline hides the ball when its depth is less than the ball's front surface there.
- `handLength {right, left}`: wrist to middle knuckle, metres.

## B. rooms/<room>-<desk|laptop|side>/ : picture.png, clip.mp4 (3 s of the same still with living grain), linear.exr, depth.bin (1280x720), truth.json with `camera.pitch`

## C. light/<room>/ : `empty` = no person, `hand` = a hand beside the ball
`{empty|hand}-{off|on|unit}.exr` linear, `-{off|on}.png` display, `-depth.bin`, `-mask.bin` (1280x720), `-albedo.png`. `ball {radius .1, home, color, radiance, intensity}`: 0.16 m above the desk, seen by surfaces and reflections, not by the camera, casts no shadow of its own. on = off + unit·radiance·color exactly, so any colour or power can be made from `unit`. (The flat files in light/ belong to the light track.)

## D. move/<name>/ : clip.mp4 (1920x1080, 30 fps, 3 s, handheld, rendered at 960x540 and enlarged), depth.bin (960x540, every 10th frame), truth.json
`path[frame] {pos, quat}`; the first camera is the origin. `points[6] {world, px[frame], visible[frame]}`: spots on the desk top with exact pixels.

## Make more
Add a clip to `CL` in tools/truth/touch.py, put its lines in out/truth/queue.txt, then `../../plans/tools/heavy --kind gpu --mem 10 -- zsh tools/truth/turn.sh`. `finish check <clip>` runs MediaPipe against the truth.

## Landed
MediaPipe = tools/truth/finish.py check: frames where the full hand model (video mode, 2 hands, on the published mp4) finds the hand, and the median 2D gap of its tips to the truth.
| Clip | Content | MediaPipe |
|---|---|---|
| touch/t01-poke-laptop | 6 s, daylight, right index pokes 3 times (first touch 1.021, 2.911, 4.857 s; 2.3, 3.8 and 0.8 cm deep), ball radius .085 at .48 m | 176/180, tips 4.4 px |
| touch/t02-pass-desk | 5.2 s, office desk from above, open right hand, ball radius .08. 0-1.3 s: passes nearer the person, **below the ball's outline, never over it**. 2.2-2.6 s: behind the ball (every hand pixel over it is behind its front; palm and thumb graze it). 4.1-4.6 s: goes through it, partly in front. Two overlapping sheets show a black area: a render fault, away from hand and ball | 151/156, tips 3.9 px |
| touch/t13-front-desk | 3 s, sunny desk from above, open right hand passes **in front of the ball** twice (over its outline 0.53-0.83 and 2.00-2.30 s, every hand pixel nearer than the ball, no contact), ball radius .075 | 78/81 frames in view, tips 9.6 px (the hand is about twice as large as in t02) |

| Room | Content | planecheck (desk height from depth) |
|---|---|---|
| rooms/daylight-desk | sunny desk seen from above, one sun and shadow edge across the wood | median 0.01 mm, spread 1.31 mm, desk 56% of picture |
| rooms/daylight-laptop | webcam view over the desk to sofa, shelf and plant; no person | -0.01 mm, 1.32 mm, 13% |
| rooms/daylight-side | along the desk, wall close on the left | 0.02 mm, 1.97 mm, 21% |

| Moving camera | Content | trackcheck (optical flow in the picture against the true points, frame to frame) |
|---|---|---|
| move/m1-arc-daylight | 90 frames, handheld arc round the sunny desk, 6 desk points visible in every frame | median 0.44 px, 95% under 1.79 px at 1920x1080 |
