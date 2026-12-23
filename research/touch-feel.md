# Touch: what the numbers are and why

(M) measured here, (S) from a source in docs/NOTES.md, (A) assumed. Code: `FEEL` in src/touch/index.js, `SOLVE` in src/hands/solve.js.

## The one hard fact
One camera sees a fingertip to about 1 mm sideways and to centimetres along the line of sight. Everything below follows from it.
- Jitter of the real tracker on four real hand films, at 0.5 m (M, tools/hands/jitter.mjs): sideways 0.7-2.6 mm, palm depth 1.9-3.3 mm, finger against palm 0.9-1.2 mm.
- Slow drift (sideways 3 mm, depth 12 mm, finger bend 6 mm, palm tilt .15) is assumed (A): films have no depth truth.

## Placement (solve.js)
All 21 distances are solved together from known bone lengths, a stiff palm and a softly believed tracker depth. On rendered hands with known size the old
method missed the palm by 53 mm (half of frames) and 111 mm (90%); this one by 6 and 15; the fingertip 11 and 31 (M, flattering: that mesh has our own proportions).

## Finding the hand (worker.js)
The palm finder sees the whole picture at 192 pixels, so a pointing hand across the desk is about 12 pixels. On rendered pokes the old worker found it in 47% of frames,
on typing hands in 0% (M). Now the square around the hologram is also searched, enlarged, in the same worker; the whole picture only as often as needed.

## Contact
- Nearness from 15 cm (S: Meta 15 cm). Contact at 3 mm looking 18 ms ahead, ends 12 mm out; 10 mm forgiven along the line of sight.
- A busy hand (at the desk, or closed around something for .25 s) must be 12 mm inside before it counts.

## Poke, swipe, tap
- Pointing finger only: index straight, others curled, on filtered curls with a gap between on and off.
- The first 12 mm of depth change in a tenth of a second are ignored, because the tracker makes them by itself. A poke is told when the finger has moved in and is 20 mm deep, or after .16 s.
  Before that rule a finger hovering 3-6 cm away always poked. `touches` (light, sound, bending) start at contact and do not wait for the event.
- Movement across the finger and across the surface is a swipe (spin). A loose hand pokes only by a short tap that comes clearly away, so that reaching to grasp is not a poke.

## Hold, stretch, throw
- Closing is judged kindly (the first 12 mm of thumb-to-finger distance along the view are forgiven); letting go by the plain distance, against the tightest recent pinch.
- Fingers must close at the hologram, or stay shut well inside it for .22 s. A hand already shut for .4 s is carrying something and cannot take hold (except as the second hand).
- After a release the same hologram cannot be taken for .8 s (.5 after a throw), so fingers that brush together do not catch it again.
- Throw: line fit over .085 s, the fastest one within .16 s before the fingers opened, times .86 (the fastest of several noisy fits reads high; M). The first .18 m/s along the view do not count.

## The scripted tries (tools/hands/try.mjs)
A made-up hand goes through the measured noise, the app's filter, the touch engine and the host. Two scripts were changed because they were not natural, not to make them easier to pass:
the throw stopped in mid-air before the fingers opened, now it is one swing with the fingers opening just after its peak; the cupped hand let go by jumping away, now it turns over.
The noise first used was about three times what the films show, and was lowered to the measured size. Reaching and noise differ in every try.
