# Desk hologram

A small hologram that lives in your webcam picture. It floats over your desk, lights the wood and your hand, hides behind your mug and behind your head, and answers when you touch it with your bare finger. 36 holograms, each with its own answer.

![A rendered person pokes the thread creature](docs/picture.jpg)

A short film: [out/film.mp4](out/film.mp4).

**What you can do**
- Poke it, hold it in your palm, stretch it with two hands, throw it, wave it away, call it back with an open palm.
- Sit in front of the webcam: it circles you once and passes behind your head. Drag it anywhere; scroll brings it nearer or pushes it away. O sends it round your head, Space brings it back, ? shows every key.
- Bring your own: STL, OBJ, GLB, FBX, STEP, USDZ, PLY, splats, a picture or a video, or search free models.
- No camera? It shows a rendered desk and the mouse is your finger.

Your camera picture never leaves the computer.

## What it needs
- A Mac with Apple silicon, Google Chrome and [Node](https://nodejs.org) 22 or newer. Made and measured on an M2 Max.
- About 500 MB on disk: npm packages and 145 MB of models, fetched on the first start.
- Optional: `ffmpeg` (phone videos, one test), [`uv`](https://docs.astral.sh/uv/) (the two Python tools), the `claude` command ("say what you want").

## Start
Double-click `start.command`, or in a terminal:
```sh
npm ci && npm run setup && npm start     # then open http://localhost:5140 in Chrome
PORT=5371 NO_OPEN=1 ./start.command      # another port, and no browser window
```
`http://localhost:5140/?stage=1&hands=mouse` shows the rendered desk without asking for a camera. If the models could not be fetched, the page still opens, but with a camera it cannot find your hands or your room.

Two extras have their own one-time setup, and the app says so when they are missing:
- `photo3d/setup.sh`: one photo becomes a 3D object (about a minute; downloads about 2 GB).
- `video/setup.sh`: a phone video comes back with the hologram fixed in place (minutes per clip; downloads about 3 GB).

## Test
```sh
npm test                 # about two minutes, no window, no webcam, no microphone
./test.sh page           # only the parts whose name holds a word
```
`checks/` holds the long measurements (touch, light, tracking, speed). `checks/dry.sh`, `room.sh` and `sound.sh` need nothing beyond the setup. The others compare against recordings and rendered people that are too large, or not free, to publish; docs/TRUTH.md and docs/FOOTAGE.md say how to make or find your own.

## How the code is laid out
Plain ES modules, no build step. `server.mjs` serves the folder to this computer only.

| Folder | Job |
|---|---|
| `src/core` | the frame loop, the camera, start-up |
| `src/room` | learns the desk, walls and light; finds the person (depth models in a worker) |
| `src/hands`, `src/touch` | the hand in 3D, and what it means: poke, hold, stretch, throw |
| `src/holo` | the host, and one file per hologram in `holograms/`; drop a file in and it exists |
| `src/render` | light on the desk and hands, shadows, matching the camera's grain and blur |
| `src/bring` | opening files, looks and bodies for them |
| `src/ui`, `src/sound`, `src/video` | the page, the sounds, phone videos |
| `server`, `video`, `photo3d` | helpers behind the page: search, words, camera solving, photo to 3D |
| `tools`, `checks`, `test` | headless pictures, measurements, test pages |
| `ios` | a separate small iPhone app; it builds (`ios/build.sh`, needs Xcode and xcodegen) and has never run on a phone |

Read [docs/CONTRACTS.md](docs/CONTRACTS.md) before changing how parts talk to each other, [DECISIONS.md](DECISIONS.md) for why things are as they are, and [docs/LIBRARY.md](docs/LIBRARY.md) before adding a hologram. `.claude/skills` holds three step-by-step guides (new hologram, better hologram, broken import) that people can follow too.

Long jobs go through `tools/heavy`. On a shared computer, set `HEAVY` to a queue program; otherwise they simply run.

## Known limits
Measured on 23 December 2026 unless it says otherwise.
- **Few real hands.** Touch was measured on made-up hands, rendered people and films of others at a desk, not on a person reaching for a hologram.
- **Pokes** start in time (80 ms) and in place (1.5 cm) in 8 of 16 made-up cases. A finger pointing straight at the camera reads too far away. In front or behind is right 91% of the time.
- **Typing** right on top of it sets it off about once in 4 minutes; beside your hands, never in 28 minutes.
- **Pinching** does not take hold when the thumb is hidden; an open palm does.
- **Distances in the room** can be 3 to 25% off. If only a thin strip of desk shows, it floats in the air: tilt the camera down.
- **Speed:** 60 frames a second with everything on for a minute on a quiet M2 Max; about 27 with the person cut-out. Not measured on smaller Macs.
- **Phone videos:** followed to 0.7 px on two rendered clips, but a hologram set on the desk slides 3 to 4 px. One of eight real clips was solved.
- Hands seen as dark shapes against a bright window are not found.

## Licence
MIT, see [LICENSE](LICENSE). Some parts have other terms, listed in [CREDITS.md](CREDITS.md). The most important: **MoGe-2, the model that learns your room, may not be used commercially** (CC BY-NC-SA 4.0), and Robust Video Matting is GPL-3.0. Both are fetched by the setup and are not in this repository.
