# What came from others

The code is MIT (LICENSE). These parts keep their own terms.

## In this repository
| What | Where | Author and source | Licence |
|---|---|---|---|
| Earth pictures (day, night lights, clouds, sea) | `assets/earth` | NASA Blue Marble and Earth at Night, as shipped in the three.js examples | public domain (NASA) |
| Matterhorn heights | `assets/mountain` | AWS Terrain Tiles, Mapzen/Tilezen; SRTM courtesy of the U.S. Geological Survey, European data (EU-DEM) produced using Copernicus data and information funded by the European Union | open data, credit asked |
| Molecules | `assets/molecule` | PubChem, National Library of Medicine; each entry names its CID | public domain |
| Letters: Baloo 2, Jost, Outfit | `assets/text` | The Baloo 2, Jost and Outfit project authors, via Google Fonts | SIL Open Font License 1.1 (`assets/text/OFL.txt`) |
| Hand models | `vendor/hands` | WebXR Input Profiles, `generic-hand`, copyright Amazon | MIT (`vendor/hands/LICENSE.md`) |
| The rendered desk | `assets/stage`, behind every picture in `assets/thumbs` | made here with `tools/ui/stage.py`; models and textures from Poly Haven | CC0 |
| The film and the README picture | `out/film.mp4`, `docs/picture.jpg` | made here. The person is computer-made (MakeHuman, CC0); rooms from Poly Haven (CC0); music "Inter Album - Track 1", Wikimedia Commons (CC0) | CC0 parts, the rest MIT |

No film or picture here shows a real person.

## Fetched by the setup scripts, not stored here
| What | Script | Licence |
|---|---|---|
| MediaPipe hand and face models (Google) | `tools/hands/get-models.sh` | Apache 2.0 |
| Robust Video Matting (Lin and others) | `tools/hands/get-models.sh` | GPL-3.0 |
| Depth Anything 2 small | `tools/room/get-models.sh` | Apache 2.0 |
| MoGe-2 small (Microsoft) | `tools/room/get-models.sh` | **CC BY-NC-SA 4.0: not for commercial use** |
| TripoSR (Stability AI, Tripo), only for photo to 3D | `photo3d/setup.sh` | MIT |
| Depth Anything 3 (ByteDance), only for phone video | `video/setup.sh` | Apache 2.0 |
| npm packages: three.js, MediaPipe, Rapier, Spark, occt-import-js (LGPL-2.1), camera-controls, onnxruntime-web, opentype.js, linkedom, playwright-core | `npm ci` | each package's own |

Models found with the search box come from Poly Haven (CC0) and the Khronos sample models (licence shown per model).
