# THE LAST 10% · Cinematic Open-World & Living Traffic Upgrade Complete

Play the local production build at http://127.0.0.1:5173/ (hard-refresh any open tab with `Ctrl+F5`, or run `npm run dev` / double-click **Launch Game.cmd**).

## Completed

- **Realistic GLTF/GLB Vehicle Fleet (`scripts/acquire_vehicles.py`, `src/vehicles.ts`)**: Integrated verified locally-cached vehicle models in `public/assets/models/vehicles/`: Kenney Car Kit 3.1 CC0 (`sedan.glb`, `sedan-sports.glb`, `hatchback-sports.glb`, `suv.glb`, `suv-luxury.glb`, `delivery.glb`, `van.glb`, `taxi.glb`, `wheel-default.glb` + `Textures/colormap.png`), Kenney Racing Kit CC0 (`racing/motorcycle.glb` + `racing/Textures/colormap.png`), Poly Pizza CC-BY 3.0 (`bus.glb` by Poly by Google, `scooter.glb` Vespa by Jasmine Roberts), plus a curved multi-part Indian green/yellow auto-rickshaw fitted with Kenney CC0 wheels. All vehicles include separate rotating wheels, front-wheel steering pivots, reflective body gloss, headlights, projected wet-road beams, taillights, dynamic brake lights, animated turn indicators, and contact shadows.
- **Kinematic Traffic Simulation (`src/traffic.ts`)**: Connected road and 2-lane Indian left-hand lane graph across `roadNodes`/`roadGraph` with BFS shortest-path destination routing, quadratic Bezier intersection cornering, synchronized 30s traffic signals (red stop, yellow decision, green go, intersection occupancy yielding), `16 × 16 m` zero-allocation spatial hashing for collision avoidance and safe lane changes, bus stops (`Shanti Nagar Bus Stop` & `Lantern Lane North`), player blocking/braking/honking, distance-based LOD (`<70m`, `70–150m`, `>150m`), 4 pooled dynamic `SpotLight` headlights, and adaptive density presets (`Low: 10`, `Medium: 20`, `High: 34`, `Ultra: 48`).
- **Spatial Traffic Audio (`src/audio.ts`, `scripts/audio_assets.py`)**: Added speed- and distance-reactive Web Audio layers for cars (`car_engine`), motorcycles/scooters (`moto_engine`), passing buses (`bus_engine`), wet-road tire roll (`wet_tire`), and proximity-scaled horns.
- **Expanded 800 × 800 m World, Night Rendering, Cinematic, 3D Phone & Voice (`src/world.ts`, `src/cinematic.ts`, `src/phone3d.ts`, `src/voice.ts`, `src/npcs.ts`)**: Preserved all Phase 1–4 gameplay, 23.5s real-time opening cinematic, physical 3D smartphone (`P` to raise/lower, mouse raycasting + `1–6`), Kokoro-82M voiced protagonist/contacts/NPCs, and nighttime selective bloom + ACES tone mapping.
- **Documentation & Licenses**: Updated `THIRD_PARTY_LICENSES.md`, `ASSET_CREDITS.md`, and `ASSET_MANIFEST.json`.

## Checks Run

- `npm test` (`scripts/world.test.mjs`, `scripts/game.test.mjs`, `scripts/traffic.test.mjs`): **10 / 10 tests passed** (traffic density presets `10/20/34/48`, vehicle movement & non-overlap across 240 steps, player braking/honking & hull collision, BFS landmark + alley reachability, barricade/parked collision, clock/battery/cinematic/phone/ending rules).
- `npm run build` (`tsc --noEmit && vite build`): **Passed** with zero TypeScript errors.
- `python scripts/browser_routes.py` (Chromium + SwiftShader WebGL against `vite preview`): **Passed with 0 console, page, or HTTP errors**, confirming all GLB models and `Textures/colormap.png` textures loaded cleanly and verifying `night-street-high.jpg`, `phone-3d.jpg`, `phone-call.jpg`, and `cinematic-intro.jpg`.

## Known Limitations

- Browser tests ran in headless software WebGL (`--use-angle=swiftshader`); real desktop GPU frame timings (30–60 FPS) have not been benchmarked on physical hardware.
- Vite prints a chunk-size advisory (`783 kB` main bundle due to Three.js + postprocessing).
- `bus.glb` and `scooter.glb` are single-mesh Poly Pizza CC-BY 3.0 models augmented with separate Kenney CC0 rotating/steering wheel nodes.
- Kokoro-82M dialogue uses American/British English voices (`am_michael`, `am_adam`, `af_heart`, `bm_george`); touch controls remain unimplemented.
