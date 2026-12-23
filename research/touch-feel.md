# Touch: what the numbers are and why

(M) measured here, (S) from a source in docs/NOTES.md, (A) assumed. Code: `FEEL` in src/touch/index.js, `SOLVE` in src/hands/solve.js.

## The one hard fact
One camera sees a fingertip to about 1 mm sideways and to centimetres along the line of sight. Everything below follows from it.
- Jitter of the real tracker on four real hand films, at 0.5 m (M, tools/hands/jitter.mjs): sideways 0.7-2.6 mm, palm depth 1.9-3.3 mm, finger against palm 0.9-1.2 mm.
- Slow drift (sideways 3 mm, depth 12 mm, finger bend 6 mm, palm tilt .15) is assumed (A): films have no depth truth.

## Placement (solve.js)
All 21 distances are solved together from known bone lengths, a stiff palm and a softly believed tracker depth. On rendered hands with known size the old
method missed the palm by 53 mm (half of frames) and 111 mm (90%). Fingertip depth now: 13 mm (half) and 35 mm (90%) at 0.5 m, 40-100 mm at 0.75 m, because it grows with
the square of the distance (M). A regression on the pose did not improve it on unseen tries, so this is the floor of one camera with this tracker.
Bone lengths (bones.js) are the mean of the tracker's own hand shape on films of real people and the MakeHuman skeleton. The first table had the knuckles 1 cm too near the wrist and the first
finger bones 40% too long. A real thumb stays 40-50 mm from the index tip in an open hand (M, films); the made-up hand now does too.

## Finding the hand (worker.js)
The palm finder sees the whole picture at 192 pixels, so a pointing hand across the desk is about 12 pixels. On rendered pokes the old worker found it in 47% of frames,
on typing hands in 0% (M). Now the square around the hologram is also searched, enlarged, in the same worker; the whole picture only as often as needed.

## Contact
- Nearness from 15 cm (S: Meta 15 cm). Contact at 3 mm looking 35 ms ahead (it makes up part of the camera's delay), ends 12 mm out; 10 mm forgiven along the line of sight.
- A busy hand (at the desk, or closed around something for .25 s) must be 12 mm inside before it counts.

## Poke, swipe, tap
- Pointing finger only: index straight, others curled, on filtered curls with a gap between on and off.
- The first 12 mm of depth change in a tenth of a second are ignored, because the tracker makes them by itself. A poke is told when the finger has moved in and is 20 mm deep, or after .16 s.
  Before that rule a finger hovering 3-6 cm away always poked. `touches` (light, sound, bending) start at contact and do not wait for the event.
- Movement across the finger and across the surface is a swipe (spin). A loose hand pokes only by a short tap that comes clearly away, so that reaching to grasp is not a poke.

## Hold, stretch, throw
- Closing is judged kindly (the first 12 mm of thumb-to-finger distance along the view are forgiven); letting go by the plain distance, against the tightest recent pinch.
- A palm that flips between frames is a bad reading: it cannot hold for .7 s or poke for .4 s. A third hand is ignored for its first 1.2 s.
- A palm that stays within 7 cm for .9 s, facing down, is working (typing, resting). It must leave before it can touch.
- Fingers must close at the hologram, or stay shut well inside it for .22 s. A hand already shut for .4 s is carrying something and cannot take hold (except as the second hand).
- After a release the same hologram cannot be taken for .8 s (.5 after a throw), so fingers that brush together do not catch it again.
- Throw: line fit over .085 s, the fastest one within .16 s before the fingers opened, times .86 (the fastest of several noisy fits reads high; M). In a fast move half-open fingers already count as open, after .03 s. The first .18 m/s along the view do not count.

## The scripted tries (tools/hands/try.mjs)
A made-up hand goes through the measured noise, the app's filter, the touch engine and the host. Two scripts were changed because they were not natural, not to make them easier to pass:
the throw stopped in mid-air before the fingers opened, now it is one swing with the fingers opening just after its peak; the cupped hand let go by jumping away, now it turns over.
The noise first used was about three times what the films show, and was lowered to the measured size. Reaching and noise differ in every try.

## Hands that belong to each other
Folding or rubbing the hands came up twice in 7.5 minutes of real typing and made the first false waves and a false hold (M, film long-typing-side-view). Palms closer than 9 cm sideways and 17 cm in all
are folded: no poke, hold, wave or call until they part. A palm that flips between pictures can no longer wave either.

## Real pinches on film
Thumb-to-finger gap, front view (M, laptop-view-open-palms-pinches): shut 0-4 mm, open 40-85 mm. Rendered hands read 20-30 mm when shut, so 2 of 6 rendered holds never start; the rule was not
loosened for them. Seen from behind (first person) a shut pinch can read 30-40 mm. Black silhouettes against a bright wall are not found at all.

## While held
The depth part of the grip fades (2.5 per second), so a depth error at the moment of gripping does not stay. Fingers sorted right while held, rendered hands, three random seeds: 53-64% without, 69-70% with (M, four holds).

## Two systematic depth errors, found by splitting time from place
- The filter lagged 10-35 mm in depth while a finger moved. It now notices errors that keep one sign (movement) apart from errors that change sign (jitter): median lag 14 to 7 mm on pokes 1-8, 18 to 13 on pokes 9-16.
- The tracker draws pointing and closed hands about 5% small but open or gripping hands at full size (M: the WebXR mesh and, independently, the Blender person). One factor for both put
  gripping hands 30 mm too near. The factor now follows how straight the last three fingers are. C2 86.1 to 92.2%, side-on holds 75 to 89.5%.
- Tried without gain: letting the bone lengths choose the tilt per picture; looking further ahead than 35 ms (no better on pokes 9-16).
- What is left in C2 is mostly fingertips truly within 3 cm of the ball's middle.

## Working hands (06:00, 23 Dec)
First measurement on a film never used (long-typing-low-window, camera at keyboard height, one-finger typist): 217 false events in 15 runs of 377 s, about 6 false holds a run. Zero on the films used for tuning had proved little.
- The false holds were ghosts: a second hand the tracker draws, already shut, inside the blurred real one. A hand must have been seen open and be .3 s old before it may hold; one born within .7 s of any palm flipping is not trusted.
- A place where a palm stays 1.5 s with moving fingers, not open or turned up, is a working spot as wide as a hand. No hand there can poke, hold, wave or call. It belongs to the place because the tracker renames typing hands.
- The hologram slides to the nearest free place that keeps it whole in the picture (`body.dodge`), and comes back when the hands stop.
- Finger tapping alone cannot tell typing from my scripted hands: their made-up noise taps 12 times a second, real idle hands 1.5-3.5, real typing 3-14. The staying palm does.

## A hand pointing straight at the camera (t14)
Both misses are depth: read 10-28% too far, sideways 1-2 cm. Even the knuckle row, which is not shortened there, reads 8-12% too far, so the tracker draws that small dark hand too small and no length rule can fix it.

## The open palm, and pinches that never start (06:35, 23 Dec)
- On the rendered cup (t04) the hologram was never carried: a palm seen edge-on reads .3-.6 turned up instead of 1, so the hand looked like it kept flipping. An open palm turned up at least .3, slow and just under the
  hologram for about .4 s is now a sign of its own, because typing palms face down. It holds from 0.72 s (true start 0.57). The call uses the same limit. False touches on both film halves did not change.
- A cupped hand that reads as a fist keeps holding: fingers closing around it are not a release.
- No hold starts while the tracker has lost the hand (confidence under .5): those were 3 false holds on the typing film, made by an earlier looser "seen open" limit.
- On the rendered pinch (t03) no hold ever starts. The thumb hides behind the hand, the tracker reads a fist from the first picture, and its pinch point is 2-8 cm too far away. A looser rule would let every fist at a keyboard take hold.
- Lost and not kept: 25 mm of depth forgiven for holds, one gate for all holds (27 false holds, real holds down to 71-78 of 100), a half-shut pinch.

## Last count (06:51, 23 Dec, engine 9d6941f)
- Film typing-soda, never used before, measured once: hologram on the typing hands 20 false in 15 runs of 340 s (10 waves, 5 pokes, 5 spins, no holds); beside or above them 0 in 5 runs. Moving aside was active in this count.
- The noise sets 401 and 402 were used to accept or refuse changes, so their 90 of 100 is not a result on unseen data.

## The real tracker in the real app (07:20, 23 Dec)
- Stepped, a rendered poke clip: hand found in 179 of 180 pictures, fingertip off by 40 mm (half) and 69 mm (90%) before the hand's size is learned. The app told 2 pokes for 3 true ones.
- Live on a crowded Mac the first run showed no hands: an answer took 965 ms and a hand was dropped after 260 ms, before its second sighting. A hand now lives for 2.2 gaps between answers, at most 1.2 s.
- Live with the machine to itself: 18-20 answers per second, 50-56 ms from picture to hand, hands in 99% of frames, 60 fps, under .25 ms of the main thread for hands and touch. The room's depth model costs 2 answers per second.
  Without the app: 23 ms per picture on the graphics chip, 59 ms on the processor.
- When answers stay over 90 ms, a second tracker on the processor is tried once and takes over if 1.5 times faster. Forced: 851 to 102 ms after 7 s. No hand was in view at the switch, so a hand staying visible through it is not shown. After it there are no faces.
