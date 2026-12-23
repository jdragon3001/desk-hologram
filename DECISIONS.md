# Decisions
- WebGL2 (three WebGLRenderer) for drawing, WebGPU only inside ML workers: every import format, Gaussian splats (Spark) and any hologram author's GLSL work there, and occlusion is one depth pre-fill for all of them.
- No build step: plain ES modules and an import map, so a new hologram is one file.
- The shown camera frame waits for the hand result of that same frame (up to 4 frames), so hand and hologram never separate.
- Mirroring is done once at ingest; text and clocks read correctly.
- Holograms that are things (watch, letters, clock) keep their front to you and only lean toward a finger; only creatures turn fully. Otherwise you saw their backs.
- Photo to 3D is TripoSR: it runs here in about 50 s; the larger models need CUDA or far more time.
- C5 subtracts the picture's own noise before judging flicker, because a real camera's noise is not the hologram's fault.
- The iPhone app is a small separate ARKit app that shares the idea and not the code, because Safari on iPhone gives a page no depth or tracking.
- C4 runs with a filmed hand as the fake webcam and swaps holograms every 75 s, so leaks in loading show too.
