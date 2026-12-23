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
