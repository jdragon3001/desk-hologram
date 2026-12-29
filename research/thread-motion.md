# How the reference creature moves
A study of a short phone film of a moving light creature (not in this repository).

All 377 frames (30 fps, 440x960, phone interface cropped) were viewed; the last 34 are a frozen, dimmed end card. Sizes are in units of
the ball's radius R (R = 95 px at f141). *Measured* = from pixels (`tools/ref/measure.py` or a ruler on a zoomed frame), *read* = judged by eye.

## The one idea behind every form (read, consistent in all frames)
It is not a particle system plus lines. It is **about 700-800 seeds spread evenly on a ball, and each seed draws the field line that runs
through it**, between 4-5 moving hubs. One number, the line's length, makes all the looks:
- **length near 0**: every line is a short fat capsule of 3-4 beads sitting at its seed, pointing along the field. That is the "shell of short dashes" (f139-141).
- **length long**: the same lines run from hub to hub, thin and faint. That is the jellyfish, the burst and the two hubs.
- Volume looks conserved: short = thick and bright, long = hair thin.

## Shape
| | value | how |
|---|---|---|
| Outline | flattened ball, 190 x 158 px at f141, ratio 0.83 | measured (camera looks slightly down) |
| Dashes in the shell, front side | about 250-300, so 700-800 in all | counted in part, scaled |
| Hubs | 3-5 visible, mostly on or just inside the skin; hot ball 0.08-0.12 R, sometimes a ring (f146) because lines stop on a tiny sphere | read |
| Curves | run along the skin like great circles bent by the other hubs; loops leave and return on one side (f177-184); some cut through inside | read |
| Escapees | 3-5% of lines leave the ball in long loose strands (f146-157) | read |
| Thread width | 1.0-1.3 px at R 95 px = 0.012 R; never thinner than a pixel, they get fainter | measured |
| Dash | 11-15 px long (0.13-0.16 R), 4-5 px thick (0.05 R), 3-4 beads, bead pitch 0.045 R | measured |
| Dash spacing on a lit thread | clusters 0.3-0.5 R apart (f112-117) | measured |

## Time
- Length pulses all the time: thick peaks are a median 0.3 s apart, irregular from 0.2 to 0.7 s (measured). It looks beat-driven. One big one at 4.7 s is the full shell.
- A morph takes 5-6 frames (0.17-0.2 s) each way; the full shell holds about 4 frames (0.13 s). Never a cut: half the ball is thread while the other half is already dashes (f10, f132, f142), so **the change sweeps across the ball**.
- Hubs drift all the time at 0.5-1.5 R/s, smoothly, faster during a pulse.
- Order: jellyfish 0.2-1.2 s, side fountain to 2.0, burst and two hubs 2.0-2.7, sun burst 2.7-3.3, wide dome 3.3-4.0, fan with bead rows 3.4-4.0, heart 4.0-4.4, shell 4.7, three hubs 4.8-5.6, loops 5.9-6.6, fan 6.6-8.0, flat burst 8-9, low cage 9-10.6, wide open shell to 11.4.
- Loose dashes leave in groups of 3-10 at a pulse, mostly from one hub, 1-3 R/s, slowing, gone in about 1 s. They stay beaded.

## Light and colour (sRGB medians by brightness, measured, over dark wood)
| dim edge | body | bright | brighter | core | hottest |
|---|---|---|---|---|---|
| 115 67 78 | 143 90 104 | 174 118 131 | 201 148 162 | 226 174 189 | 229 196 188 (creamy white) |

- With the wood taken off, the light itself is linear **1 : 0.35 : 0.56**. White comes only from adding up. Dense dash areas lean violet.
- Threads add little each (about +25 of 255). Hubs clip. Far side is dimmer, roughly 0.5.
- Dashes are glassy: brighter edge, small hot spot, 1 in 15 is almost white. They bend the room behind them (railing and picture frame wobble, f10-20).

## Softness
- Motion blur is strong in dashes during a pulse (up to 2x their length), and in threads only when the hub whips.
- No visible depth of field. Halo about 0.15 R around hubs. Everything then has the phone's own softness (about 0.7 px) and compression.

## What we do differently on purpose
The reference is an animation that ignores you. Ours keeps the field-line look as a target, and adds a spring simulation on top, so a finger can push it.
