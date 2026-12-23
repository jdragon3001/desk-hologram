# Phone clip to camera, depth and desk
Everything runs on this Mac (M2 Max). Results are filled in only from runs; nothing below the line "Measured" is a guess.

## Method (video/solve.py)
1. **Clip** to constant rate (at most 30 fps, long side 1920), H.264 with a key frame every 12 frames, so the browser can seek exactly.
2. **Tracks** (tracks.py): KLT on every frame at full size, checked forwards and backwards to 0.5 px. A cut, or a stretch where points die, ends here with a reason.
3. **First guess** (learned.py): Depth Anything 3 Large on up to 20 key frames gives cameras, focal length and depth that agree with each other. Key frames are chosen by picture motion, not by time.
4. **Far links**: SIFT between key frames that no track joins, so a path that returns to a place closes.
5. **Adjustment** (ba.py): all cameras, points and one focal length together, robust loss from 12 px down to 0.7 px. Each point also has a soft pull towards the learned depth. With parallax the pixels win; on a tripod the learned depth holds. One code path for both. The focal length is only solved when the camera moves enough to show it (over 3 degrees of parallax or 20 of turn); otherwise the learned value is kept, because on a tripod it ran 27 % off.
   A lens bend (one number, k1) is accepted only when it moves the corners by more than 3 px and clearly lowers the error. The picture is then straightened, so the app needs no lens model.
6. **Real size** from DA3 Metric on 6 frames (median).
7. **Dense depth** for every frame from the same network, given the solved cameras, then corrected by a slowly changing smooth field through the solved points, down to one scale per frame where there are none.
8. **Up and desk**: the shared normal of level surfaces, starting from how people hold a phone; then the largest level surface below the camera, near ones first.
9. **Verdict**: ok, or fail with one plain sentence.

## Known limits (by design)
- Rolling shutter is not modelled. Lens bend is one number for the whole clip, so strong fisheye is not covered.
- One focal length for the clip: a zoom during the shot is not handled.
- People and hands are only rejected as outliers of the still room; there is no person mask yet.

## Drift, as measured (video/test/evaluate.py)
- **locked**: the 3D point in our world that best follows the true pixels in all frames. The rest is camera swim. This is C7's number, p95 at 1080p.
- **placed**: the point is put down once, on the first frame, with our own depth map, then watched. This is what a user sees if the hologram must sit on an exact spot.

## Measured

### Rooms with exact truth (px at 1080p, C7 limit: p95 of drift under 1.5)
| room | drift median / p95 / worst | on our desk plane, median / p95 | focal | size |
|---|---|---|---|---|
| m1-arc-daylight (Blender) | 0.14 / 0.50 / 0.90 | 1.3 / 3.3 | 0.28 % | 7 % too big |
| m2-push-evening (Blender) | 0.28 / 0.67 / 0.99 | 0.9 / 5.1 | 0.70 % | 12 % too small |

First finished solve of each, 90 frames, six points.

### Real phone clips against ARKit (Objectron)
| clip | verdict | path error | turn error | gravity off | focal | size | reprojection |
|---|---|---|---|---|---|---|---|
| cups-black-glossy-counter (whole, 5.8 s) | ok | 0.50 % of 0.71 m | 0.42 deg | 0.76 deg | -1.3 % | 17 % too big | 0.60 px |

### Anchor from the solved points near the spot (video/test/anchor.py; in the app: src/video/anchor.js)
Instead of the global desk plane, a small plane through the nearby solved points, weighted, pulled to the desk plane where points are few. p95 / worst, six published points:
| | m1 | m2 | ray-cast walk (older solve) |
|---|---|---|---|
| global desk plane (before) | 3.26 / 5.3 | 5.13 / 11.0 | 7.62 / 10.9 |
| first try | 4.27 / 5.6 | 3.24 / 4.3 | 1.76 / 1.9 |
| **ignores clutter more strictly (in the app since 06:21)** | 4.01 / 5.3 | 2.91 / 4.7 | 1.32 / 1.8 |
| strict, 2.5 x wider patch | 4.50 / 5.6 | 2.18 / 3.4 | 0.95 / 1.4 |
| strict, wide, strong pull to the desk plane | 4.02 / 6.1 | 3.74 / 8.1 | 2.21 / 2.9 |

No version improves all three. The first rule (both Blender rooms must improve) would have dropped it. The lead then chose by the worst room, because a person sees the bad clip: the worst p95 falls from 7.6 to 4.0 px. The price is m1, which gets 0.8 px worse (3.26 to 4.01).
Why: the global plane in m1 is already right (0.24 deg off level), so local points add only their own noise. In m2 it is 1.1 deg off, and there they help.
**The settings were picked on these same three rooms**, so these gains are optimistic. The bent-lens room was not used for the choice and is the honest test (result: not measured; the room was never rendered).
The app lands on the same spots as the measured code to 0.006 mm (15 spots). Today it is used for the place where a hologram starts; no part of the app calls the click placement yet.

### Films, looked at as stills (out/raw/solver/sheets, not watched in motion)
- **m1, m2 (Blender):** the creature and its shadow stay at the same spot on the desk in nine stills each. Stills cannot show a drift of a few pixels.
- **cups-black-glossy-counter (real):** not good. The creature starts on the rim of a mug, because the middle of the counter is where the cups stand. It is far too big for a counter seen from about 35 cm, and it breaks up over the cups. Whether it stays in place cannot be judged from this film. Fine lines also show on the mugs, cause not looked into.

### Not done
- Seven of the eight C7 clips, both ray-cast rooms with the present solver, and the bent-lens room (never rendered; an earlier small bent-lens test was scored wrongly, do not use it).
- COLMAP on any clip. An edited montage being refused with the cut message. Upload through the app and sound in the export.
- Time for a 10 s clip on a quiet Mac. The solver ran in short parts on a full machine, so the seconds in solve.json cover the last part only.
- `video/test/c7.py` without `--report` solves a clip again when its result is older than the solver files.

### To go on
`zsh video/test/all.sh` works through video/test/order.txt and skips what is solved (it starts nothing between 07:15 and 20:00: see `late` in the file). First render the bent room: `video/.venv/bin/python video/test/synth.py media/truth/solver/bent bent 3`.
