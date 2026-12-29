# 30 ideas, best first
1. Two people, one hologram: pass it from hand to hand on one desk camera.
2. It hides: when you leave the room it slips behind the mug and peeks out when you come back.
3. Shadow play: the lamp casts your hand's shadow on the hologram, and it notices.
4. Night watch: it dims with the room and sleeps on your keyboard.
5. A timer you throw: toss the petal clock at the wall to snooze it.
6. Trick school: repeat a gesture three times after its move and it learns to do that move for that gesture.
7. Video call mode: the picture as a virtual camera, so the creature is with you in any call.
8. Sound catch: clap a rhythm, it claps back with light.
9. Drop a song, get a creature grown from it.
10. Real weather: the desk storm follows the sky outside.
11. Post-it holograms: pin a hologram to a real object; it returns when the object returns.
12. Mug steam that is a tiny dragon.
13. Slow time: hold two palms apart and everything between them runs at a tenth of the speed.
14. Break it, keep a shard: a piece you palm stays with you.
15. A chess set that lives on any real board it sees.
16. Desk gravity: tilt the laptop and loose things slide.
17. Hands as lamps: your palms light up when you hold it, and light the room.
18. Breathing guide: the jellyfish pulses at the pace you should breathe.
19. Build with blocks of light that stay where you put them, for days.
20. Draw in the air with a pinch; the drawing comes alive.
21. Focus companion: calm while you type, playful when you stop.
22. A window: move your head and look round the hologram's corner.
23. The city shows your calendar: each lit tower is a meeting.
24. Two holograms meet and react to each other: fire melts the jelly, koi chase the butterflies.
25. Mini theatre: say a two-line story, three holograms act it.
26. Replay: the last ten seconds as a small loop you can hold.
27. Magnifier: bring a finger ring to it and see its inside at ten times the size.
28. Phone as second eye: a phone at the side gives real depth behind the hands.
29. Desk pinball with real objects as bumpers.
30. Seasons: every hologram has a winter version for one week.

# Known weak spots worth fixing first
From a fresh read of the whole project. The first one gains the most.
1. **Record one real hand** poking, holding, throwing and typing for a minute with the app open, and replay it in every check.
2. **One gate for a first hold or throw** instead of many exceptions in `src/touch/index.js`: the hand came from outside, open, and slowed near it. A simple version was tried and lost on the measures (DECISIONS.md), so score it on films never used for tuning.
3. **Shapes for touch.** A hologram may return `distance(p)`; the ones without it are touched as a ball, so on flat or hollow shapes the finger lands in empty air.
4. **Depth forgiveness for a pointing finger** over the hologram: one camera is off by centimetres while contact asks for millimetres.
5. **Your own hand in daylight** can turn orange and flat with a dark outline: limit added light on skin, soften the hand mask, end it at the wrist.
6. **The thread creature by day** is a busy tangle: calmer at rest, fewer beads.
