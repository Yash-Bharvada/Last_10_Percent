# Graphics specification — cinematic night open world
## Art direction
Contemporary Indian city at 10:30 PM after light rain: dark indigo-slate night sky (`#050912`), wet reflective asphalt (`asphalt_04` with puddle patches), worn plaster and brick modular buildings, illuminated shop interiors, warm sodium streetlights (`#ffad58`), cool moonlight fill (`#4d6ea8`), restrained emissive Hindi/English signboards, overhead utility wires, metro viaduct silhouette, and subtle exponential night fog.
## Rendering & Optimization
Three.js WebGL2 renderer with sRGB output, ACES filmic tone mapping (exposure `1.12`), PMREM HDR environment (`shanghai_bund.hdr` calibrated at `0.24`), and selective `UnrealBloomPass` + `OutputPass` on High/Ultra presets (threshold `0.86`, strength `0.34`).
Spatial `64 × 64 m` geometry chunks with distance-based visibility culling, `InstancedMesh` for outer 800 × 800 m city blocks, trees, shutters, crates, and chairs, pooled traffic vehicles (8/14/20/25), pooled rain particles (0/180/340/520), and limited dynamic shadow-free streetlight pools (3/5/8/10).
## Quality Presets
- **Low**: DPR 1.0, shadows off, rain off, no bloom, 8 traffic vehicles, 3 dynamic lights.
- **Medium**: DPR ≤ 1.25, directional shadow map, 180 rain particles, no bloom, 14 traffic vehicles, 5 dynamic lights.
- **High**: DPR ≤ 1.5, shadows, 340 rain particles, selective bloom, 20 traffic vehicles, 8 dynamic lights.
- **Ultra**: DPR ≤ 2.0, shadows, 520 rain particles, selective bloom, 25 traffic vehicles, 10 dynamic lights.
## Audio & Voice
Offline batch-generated Kokoro-82M voice clips (`public/assets/audio/dialogue/*.mp3`) with Web Audio telephone bandpass filtering (`340–3100 Hz`) on remote callers and `SpeechSynthesis` fallback, paired with Web Audio procedural SFX and spatialized ambient audio (`public/assets/audio/*.wav`).
