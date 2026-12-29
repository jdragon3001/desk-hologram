# Test footage
Real clips are not in this repository. The tools look for them in `media/` (git-ignored). `assets/stage/stage.mp4`, a rendered desk, is the only clip that ships.
Use a clip as the camera: `&clip=/media/clips/webcam/<file>.mp4`. As Chrome's fake webcam: `tools/media/to-mjpeg.sh <clip>` (1280x720, 30 fps).

## Where the measurements got theirs
- **Mixkit** stock clips, `https://mixkit.co/free-stock-video/<id>/` (free to use, not to pass on as files). Desk, camera still: 1793 lamp and hand, 1730 mug and laptop, 1813 typing from above, 43259 cafe cup, 4830 kitchen table, 3098 pen pot. Moving: 52075 first-person hands, 1814 desk from above, 3110, 3109 and 3091 slow slides.
- **Objectron** (Google), `https://storage.googleapis.com/objectron/videos/<class>/batch-<n>/<i>/video.MOV`; `geometry.pbdata` beside it holds the phone's own camera path. Used: laptop 0/6, 27/0, 35/8, 37/31; cup 1/14, 19/48, 32/2; chair 10/39, 34/40; bottle 19/35.
- **TUM RGB-D** (CC BY 4.0), `https://cvg.cit.tum.de/data/datasets/rgbd-dataset`: freiburg1_desk, _360, _floor.
- **ESC-50** sounds (CC BY-NC), github karolpiczak/ESC-50: claps to detect, and typing, clicks, knocks and coughs that must not count as a clap.

## Worth knowing before you look for more
- A still camera matters: some stock desk clips look still but creep 5 to 36% of the picture width.
- Tutorials with hands over a desk nearly always have drawings, titles or a green screen on top.
- Apple ARKitScenes would suit phone video well; its licence must be accepted by whoever downloads it.
- Still missing: a clear pointing finger reaching for something over a desk. One minute of your own (poke, hold, pull, throw, then type and drink) is the best test there is: save it as `media/clips/own/hand1.mov`.
