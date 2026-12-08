# TRACKHANIA — Development Masterplan

Status: PLAN ONLY — no implementation authorized by this document. Repository: randheimer/Trackhania. Initial target: desktop browser, offline-first private educational build, multiplayer-ready architecture.

## 1. Product and reference
A fast 3D arcade time-trial racing game inspired by Trackmania Stadium. Four-direction controls, precision, instant retries, checkpoints, personal bests, non-colliding ghosts, medals, high-speed ramps, loops, banked turns and wallrides. Original car designs, track meshes, sounds, branding and UI; do not copy proprietary assets or game code. Prioritize readable tracks and stable frame times over photorealism.
References:
- https://news.ubisoft.com/en-us/article/2TT6868Gzx9cZpbqOVXCJn/trackmania-nations-remake-revealed
- https://news.ubisoft.com/en-us/article/31ZNGwlldXOtDzLdapSG3k/trackmania-defy-gravity-at-high-speeds-on-july-1
- https://www.ubisoft.com/en-us/games/trackmania
- https://www.gamestar.de/artikel/trackmania-test%2C3359446.html
- https://wiki.trackmania.io/en/content-creation/mediatracker
- https://www.youtube.com/watch?v=uxh-WEGoca0

## 2. Technology and module ownership
- Bun: workspace/package manager, TypeScript build/dev tooling, HTTP/static hosting, WebSocket multiplayer, tests, SQLite metadata/records when online.
- Rust + WebAssembly via wasm-bindgen: simulation, vehicle controller, track collision/validation, race rules, tick-based timer, replay recording/verification. Use one versioned simulation core on client and server (prefer identical WASM artifact for verification).
- Rapier3D Rust: rigid bodies, collision queries, CCD; four suspension probes with custom tire/grip and speed-dependent arcade controller. Test contact continuity on loops, ramps and curved transitions. Evaluate built-in raycast controller first. No arbitrary teleporting/adherence or invisible rails in ordinary driving.
- TypeScript strict: browser integration, UI, input, camera, rendering orchestration, network and editor. HTML/CSS for accessible menus, minimal DOM HUD updates.
- Native WebGPU + WGSL: own lightweight renderer, no Three.js. WebGL2 compatibility renderer later if needed; explicit unsupported-device state initially. Handle device loss and resize. Secure context, feature detection.
- Web Workers for physics, replay validation and mesh baking; transfer packed typed arrays with pooled buffers; SharedArrayBuffer optional with COOP/COEP and compatible hosting; SIMD only after measurement and deterministic replay tests.
- IndexedDB + service worker for cached versioned assets, local tracks, settings, times and replays; online not required after initial load or local installation. Never require account for solo.
- Blender for original low/mid-poly assets, glTF/GLB export, mesh/material reuse, compressed textures after profiling.
References: https://rapier.rs/docs/user_guides/rust/vehicle_controller/ ; https://rapier.rs/docs/user_guides/rust/getting_started/ ; https://bun.com/docs/runtime/http/websockets ; https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer

## 3. Simulation architecture
Input events -> timestamped tick commands -> physics worker/Rust-WASM -> packed previous/current snapshots -> interpolated rendering + camera -> HUD. Fixed 120 Hz physics target, independent of display FPS; bounded catch-up, pause/restart policy on overload, never silently change ranked timing. Use swept directional checkpoint/finish gates, ordered checkpoint IDs, track/version hash and integer tick clock with optional validated sub-tick crossing for millisecond display. Seeded randomness and stable object ordering; cross-browser golden replay tests; version compiler, engine, track and physics configs; do not assume float/SIMD/native builds are equivalent. Keep simulation outside renderer. No per-frame object allocations or per-entity WASM calls. Prefer bulk typed-array interfaces.
Vehicle: original open-wheel stadium car; chassis mass/inertia, independent suspension travel and wheel spin, longitudinal engine/braking, lateral slip/grip curves, steering sensitivity vs speed, drag/downforce, traction variation, reverse, air pitch/roll controls if playtests support them. Keyboard arrows/WASD + gamepad analog; remappable input, clear focus-loss behavior. Target normal high speed 250–350 km/h and boosted 450+ km/h, subject to feel testing. No fuel/repair/microtransactions in MVP. Smooth visual suspension and wheel steering; engine pitch by RPM/load, skid and landing sound.
Surfaces: asphalt, dirt, grass initially; ice, plastic, wood later. Booster, reset, low-gravity and engine-off blocks later. Gravity and contacts must support loops and wallrides with sufficient speed; falling off is possible. Swept collision, CCD, no seams or snagging at block boundaries.
Race: countdown, valid start/finish, required ordered checkpoints, instant checkpoint reset (saved pose/velocity policy per mode), full restart (reset time), out-of-bounds recovery, finish results. Checkpoint reset continues total run time, full reset clears it. Ghosts never collide. PB/medals tracked per map and physics version. Replay inputs with keyframes and integrity checks; interpolation for visual playback; server validates competitive records. Offline scores clearly local.

## 4. Camera, graphics and HUD
Bright clean stadium, blue sky, green field, readable road colors, directional sun, painted curbs, clear arrows, guardrails, large start/checkpoint/finish gates. Original Trackhania design: dark charcoal menu, white typography, restrained electric-blue accents, no generic SaaS dashboards or filler text. Chase camera default, cockpit/hood and close chase optional. Damped position/rotation, velocity-lookahead, speed FOV, loop-aware roll/horizon and collision avoidance; no input latency from camera smoothing. Motion blur off by default, optional camera shake/speed lines. Wheel spin, tire marks, modest dust and landing sparks. Baked lighting/AO on static scene, one main light, cheap contact shadows; instancing, merged chunk meshes, frustum culling, LOD, compressed assets, pooled particles. Quality settings: Low/Balanced/High, adjustable resolution, shadows, particles, ghost count; never alter physics. No mandatory ray tracing, expensive postprocessing or dynamic crowd.
HUD: race timer bottom center, speed km/h and gear if useful, checkpoint count, delta vs PB red/green + sign, medals, leaderboard right (multiplayer), restart prompts only when useful. Minimap optional for complex tracks. Menu: Spielen, Strecken, Editor, Multiplayer, Einstellungen. Map selection cards with preview, difficulty, PB, medals and immediate play. Keyboard/gamepad navigation and remapping, reduced motion, German default, optional English later. No account gate for offline.

## 5. Content and editor
MVP 5 original maps: First Gear (basic), Apex Run (curves), Airborne (jumps), Gravity Shift (loop/wallride), Full Throttle (mixed challenge). Expand to 25 maps after core acceptance. Difficulty White/Green/Blue/Red/Black. Bronze/Silver/Gold/Author medal times derived from tested runs. Add 15–50 s short maps and longer courses later.
Block-based editor: modular snap grid (initial 16 m cell, adjustable design), height layers, rotations, straight/curve/banked/slope/ramp/loop/wallride/transition/start/checkpoint/finish/boost/decor pieces; socket matching and mesh continuity, rotate/move/delete/duplicate, multi-select, undo/redo, ghost preview, orbit camera, test drive without leaving editor. Separate render mesh, simplified collider and metadata. JSON versioned track format (ID, schema version, block definitions/transforms, ordered gates, spawn, bounds, environment, medals, physics version); canonical hash, input size/complexity limits, no executable user content. Validate track with actual complete run before publication. Import/export local maps, autosave, share online later.

## 6. Multiplayer (after solo)
Start with collision-free time attack in private/public rooms, 2–32 players target; countdown, synchronized round deadline, rankings, spectators, reconnect, track rotation. Later 64+ only after measured load. Bun WebSockets binary versioned protocol, server authoritative race timing/checkpoints and validation; local simulation never waits for server. Send sequenced input batches 20–30 Hz plus tick information; server simulates at agreed fixed rate or verifies runs via replay jobs; visual ghosts use snapshot updates ~10–20 Hz, interpolation and keyframes. Quantize visual positions/orientation/speed, delta encode changed entities, baseline recovery, interest management, rate/size limits, slow-client backpressure, avoid compression on tiny packets unless measured. Do not accept client submitted times as ranked truth. Separate reliable game events from disposable queued state in application protocol; TCP can still head-of-line block. Room isolation, authentication only for online if needed, schema validation, replay protection, bounded queues and server resource limits. SQLite maps/leaderboards for first server, local records stay separate. Network goal <=25 KB/s down, <=5 KB/s up per client with 32 racers as an initial budget, verify including framing under simulated latency/loss.

## 7. Repository layout (planned)
- apps/web/ — TS UI, rendering, input, audio, workers, editor, service worker
- apps/server/ — Bun HTTP, rooms, records, replay validation
- crates/sim/ — Rust simulation
- crates/wasm/ — browser/server bindings
- packages/protocol/ — shared schemas and binary protocol
- packages/tracks/ — map format and original map definitions
- assets/ — original meshes, textures, sounds; source and license records
- tests/ — golden replays, browser E2E, performance and multiplayer load
- docs/ — architecture, benchmark reports, map format, decisions
- .github/workflows/ — CI typecheck, lint, Rust tests, WASM build, browser smoke tests
- Root Bun workspace, Cargo workspace, README, lockfiles, .gitignore. Do not commit generated caches, secrets or huge untracked source assets. Pin toolchains and reproducible builds.

## 8. Performance budgets and verification
Targets, not measured promises: 1080p low/Balanced 60 FPS on representative integrated GPU, 120+ FPS on defined desktop GPU; aim p95 frame time <=16.7 ms or <=8.33 ms respectively, p99 <=25 ms or <=12.5 ms. Initial 120 Hz physics tick p95 <=2 ms on reference client; no sustained overrun. Input-to-visible response measure, aim <=50 ms at 60 Hz. Initial compressed playable payload <=10 MB (one track), memory <=350 MB steady-state desktop, no monotonic growth across 30 restarts. Restart p95 <=150 ms with loaded map. First-play time target <=5 s on declared 50 Mbit/s link with hardware profile. Benchmarks must identify hardware, browser, resolution, settings, sample duration and build version; revise targets with evidence.
Profile actual racing at high speed, hard turns, jumps, loops, camera changes, editor zoom/orbit, 32 ghosts, large maps, startup/restart and 20-minute soak. Collect FPS, frame-time p50/p95/p99, 1% lows, long tasks, physics/worker timings, GPU timestamps if supported, draw calls, allocations, GPU/JS/WASM memory and network bytes. Compare baseline vs change; do not claim hardware results from headless CI. Use adaptive rendering resolution, capped effects and batched draw submissions; keep physics consistent. Test deterministic replay across browsers; malformed tracks, missed/reversed checkpoints, tunneling, respawn, invalid network messages; fake latency/jitter/loss, reconnect. Verify Chrome/Edge/Firefox where supported, clear fallback message where not.

## 9. Ordered development phases / acceptance
P0 Foundation: workspace, pinned toolchains, CI, minimal WebGPU scene, WASM call, input; document browser/hardware targets. Gate: clean build/test, no runtime errors.
P1 Driving vertical slice: one original car and simple map, physics at fixed tick, chase camera, input, wheel animation, start/finish and restart. Gate: feels responsive, repeated runs stable, profiling baseline captured.
P2 Track mechanics: modular blocks, ramps, loops, wallrides, surfaces, checkpoints, CCD and respawn. Gate: real high-speed runs through each feature with no collision seams/tunneling in test matrix.
P3 Solo gameplay: 5 maps, HUD, countdown, PB, medals, ghosts, local persistence, offline cache. Gate: full run/restart/record/ghost path, offline reload.
P4 Visual polish and performance: low-cost stadium, car sound and effects, settings, accessibility, profiling. Gate: hardware benchmark report against budgets; known gaps documented.
P5 Editor: block tools, save/import/export, test-drive and validation. Gate: build a map, validate it, reload and race on it without seams.
P6 Multiplayer: rooms, binary protocol, authoritative rules, reconnect, ranking, replay verification. Gate: 2/8/32 player load test, latency/jitter test, bandwidth and server timing report.
P7 Release: 25 maps if quality permits, browser compatibility, long-session QA, original asset audit, packaging and README; integration with existing game portal only after approval. No deployment until requested.

## 10. GitHub workflow
All future work exclusively in randheimer/Trackhania unless explicitly directed otherwise. Convert phases to issues after approval; branch per coherent feature, PR with scope and evidence, CI and manual gameplay/performance acceptance before merge; no fabricated test results. Keep docs and benchmark history. This initial commit contains only planning, no executable code, no dependencies installed, no CI execution or deployment. Decisions proposed (not yet implemented): Stadium-style visuals, desktop first, offline solo first, multiplayer later, native WebGPU, 120 Hz physics, 5-map MVP and 32-player initial online target.
