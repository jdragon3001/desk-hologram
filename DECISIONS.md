# Decisions
- WebGL2 (three WebGLRenderer) for drawing, WebGPU only inside ML workers: every import format, Gaussian splats (Spark) and any hologram author's GLSL work there, and occlusion is one depth pre-fill for all of them.
- No build step: plain ES modules and an import map, so a new hologram is one file.
- The shown camera frame waits for the hand result of that same frame (up to 4 frames), so hand and hologram never separate.
- Mirroring is done once at ingest; text and clocks read correctly.
