# Trackhania

Original browser arcade racer with Rust/WASM, native WebGPU, TypeScript and Bun. See [MASTERPLAN.md](MASTERPLAN.md) for the intended architecture and [open issues](https://github.com/randheimer/Trackhania/issues) for the remaining work.

## Run locally

Install Bun, Rust and the WASM target.

```cmd
rustup target add wasm32-unknown-unknown
bun install
set PORT=3001
bun run dev
```

Open http://localhost:3001 in a desktop browser with WebGPU support. Default port 3000 if PORT is unset. No account needed. Three licensed Ferrari recording-derived engine loops are bundled and copied locally; no audio download is required. An offline synthesized fallback is explicitly labeled when recordings are missing. See [audio credits](assets/audio/CREDITS.md).

## Current features

- Full-screen tile menu, solo campaign and difficulty filters, 50 original point-to-point tracks, records, ghost runs, checkpoint splits, settings and race HUD.
- Fixed 120 Hz Rust/WASM arcade simulation, surface grip, turbo, elevation profiles and basic ballistic jumps.
- Directional swept checkpoint crossing, campaign guardrails with swept-disk contact approximation, wheel spin and front-wheel steering animation. Wheel suspension is animated from the road contact profile; full Rapier chassis contact remains open.
- Original procedural formula car, stadium geometry, native WebGPU lighting, contact shadows, track minimaps.
- Flat waypoint-based custom closed-circuit editor with undo, import/export and test drive.
- Local bests, cosmetic replay data and preferences in versioned IndexedDB (legacy localStorage migration and fallback). Physics version 5 isolates incompatible previous records.
- Casual private Bun WebSocket rooms for up to eight drivers, cosmetic interpolated peer vehicles on a shared track. Server-replayed inputs, synchronized rounds and persistent server-validated records; no authenticated accounts or public matchmaking yet.

## Multiplayer

All drivers need the same server. By default it listens only on 127.0.0.1. On a trusted LAN set HOST=0.0.0.0 explicitly; firewall settings and WebGPU secure-context requirements may require HTTPS for remote clients.

## Development status

Code-only iteration requested by owner. CI is manual-only. No builds, tests, GPU profiling or gameplay verification performed for the latest changes. The initial local build was reported successful earlier, but that does not verify subsequent versions. Full Rapier3D vehicle contact, wallrides, loops, banked roads, professional Blender car assets, wheel suspension, dedicated authentic racing-engine recordings, modular 3D editor, validated multiplayer, performance verification remains open. No deployment.

## Optional developer commands

```sh
bun run check
cargo test --workspace
bun run build
```

## Controls, garage and rooms
Keyboard bindings, gamepad axis/buttons and deadzone are editable and stored locally. Seven original paint palettes alter vehicle visuals only. Private rooms now have host ownership, ready status, host-only map selection and host-triggered start after all members are ready. Host migration on departure. Start is a casual event, not yet clock-synchronized or server-validated. No build or test run for this update.

## Multiplayer round protocol v1
Server-scheduled 4-second start and 3-minute round, monotonic client clock offset estimated by ping RTT, casual finish arrival times and return to lobby. Pose updates use a 12-byte versioned quantized binary frame, suppress unchanged poses and drop backlogged pose sends. Lobby messages remain JSON. Results are unverified and cannot become local PBs; no anti-cheat or authoritative simulation yet. Full delta baselines and bandwidth measurement remain open. No build/test execution.

Best-run replay viewer: play/pause, seek, 0.25x–2x speed, chase/close/overhead views and return to records. Recorded poses are cosmetic and do not verify race inputs. No build/test execution.

## Stadium Series 02 and offline storage
25 additional independently authored control-point layouts, preserving all original map IDs and PBs. Five difficulty groups in each series, shared solo and multiplayer track catalog. Medal targets and jump tuning are provisional and not playtested. IndexedDB stores local bests, cosmetic replays, settings, custom track layout and control/livery preferences. Existing localStorage values migrate on launch; fallback is available. The generated service worker caches the current build and available audio locally on first successful load in a secure context. Solo can subsequently reload without a running server while the cache remains available. Multiplayer still requires a server. Close all game tabs to activate pending updates. Browser storage can be cleared or evicted. No build/test execution.

Storage failures fall back to a recoverable localStorage journal or session memory if browser persistence is unavailable. The menu shows the selected storage mode; offline availability depends on successful cache installation and retention.

## GPU rendering and previews
Native WebGPU vehicle instancing shares one static car mesh and updates a compact instance buffer per frame, with wheel rotation and steering in the vertex shader. Balanced/high graphics use 4x MSAA; low uses single sampling. Visible campaign cards request genuine offscreen 3D renders of the actual track geometry; route diagrams remain fallback. Five stadium color palettes vary by map. Hardware FPS, browser compatibility, shadows and visual acceptance remain unverified. No build/test execution.

## Physics worker
Live Rust/WASM stepping runs in a dedicated worker with fixed 120 Hz steps in bounded batches (up to 12, one outstanding batch). Packed transferable snapshots include every step for replay recording; stale replies are discarded by epoch after reset/map change/respawn. The main thread retains a separate non-stepping WASM instance for synchronous course metadata and custom layout validation. Pausing stops new steps; one already dispatched batch may complete. Slow workers drop excess wall time rather than create an unbounded queue. Worker bundle is included in the offline cache. No build/test or performance measurement.

## Room reconnect and spectators
Temporary disconnections retry for up to 35 seconds using a rotated server-issued random resume token; disconnected sessions are kept for 45 seconds. Reconnect resumes a driver in the same round in the same open browser tab, or joins as spectator if the round changed. Spectators can join running rooms, watch a driver from an overhead camera, and cannot submit positions, ready flags or finish messages. Separate limits of eight drivers and eight spectators. Tokens are held in memory, not persisted across browser reload; no account or ranked validation. No build/test execution.

Reconnect reservations are bounded per room; reconnect may be canceled from the lobby. Disconnected online runs remain separate from local PBs. Physics stepping is dispatched by the existing render-frame accumulator, rather than an independent worker timer.

## Validated online records
Online drivers send versioned 8-byte control batches (quantized gas/brake/steer, sequence and count). The server runs the identical compiled Rust/WASM simulation per driver, rejects gaps and inputs ahead of server elapsed time, derives checkpoint completion and relays server-derived poses. Client finish claims are ignored. The leaderboard uses server elapsed time (includes latency and pauses), floored by simulated step duration. SQLite stores best time per map, exact WASM SHA-256 version and locally generated guest identifier (hashed on server). Display names are not authenticated accounts; bots/TAS and identity abuse are not prevented. No manual respawn online. Reconnect preserves the server run, but lost or divergent inputs may invalidate completion. Local PBs are separate. No build/test or load testing. Network delta pose work remains open.

An invalid input sequence is shown explicitly and cannot create a record. If a reconnect reveals a mismatch between dispatched and accepted inputs, the client stops that attempt instead of silently resuming a divergent simulation. No authenticated account system or competitive anti-bot guarantee.

Each persisted best also stores its bounded versioned binary input replay for later server-side audit; proofs and hashed guest IDs are not exposed by the leaderboard API.

## Stadium and render upgrade
Five stadium layouts with distinct city, wooded, glacier, canyon and industrial silhouettes, colored seating, grandstand variation and track markings. Scenery is outside playable geometry. Balanced/high rendering adds a local directional 2048² shadow pass and 3x3 comparison filtering, low retains contact shadows, material response remains approximate (not a full PBR texture pipeline). Network protocol 3 uses 7-byte signed pose deltas when in range, full 12-byte keyframes at least once per second while transmitting, per-recipient baselines and bounded backpressure. No builds, tests, GPU acceptance or measured bandwidth.

Bundled CC BY-SA 3.0 Ferrari 458 and F430 GT recording-derived engine loops at measured RPM anchors (2977, 6040, 7252), load-dependent gain/filtering and synthetic shift transients. Not F1 recordings. No network dependency for engine audio. See asset credits. Independent on/off-throttle recordings and listening acceptance remain desirable.

## Contact and suspension
Continuous swept capsule contact (including segment endpoints), iterative earliest impact and remaining-motion clipping against visible rail centerlines. Four contact-sampled, damped wheel suspension offsets from road geometry and airborne state drive wheel articulation in the GPU shader. Arcade chassis remains planar with vertical ballistic motion; the springs do not yet apply rigid-body forces and the suspension arms are static. Full Rapier contact and inversion remain open. Local PB namespace is now physics-5. No tests/builds.

## Formula car asset
Original Blender 5.3 formula-style model with separate tire/rim/spoke components, sculpted monocoque, cambered wings, halo, driver and suspension detail. High and low GLB exports and editable .blend source are versioned. The game loads equivalent Blender-exported native interleaved meshes for WebGPU, preserving wheel ranges and liveries. Low resolution selects the low-detail mesh; procedural fallback remains available if an asset cannot load. Offline cache includes both meshes. Blender export succeeded; game rendering/build not tested.

## Rapier3D migration (implementation)
Pinned Rapier3D 0.22.0 with enhanced-determinism replaces the planar simulation. The same 120 Hz WASM binary serves client and server; a dynamic chassis with CCD, four suspension rays, contact forces, tire friction and gravity drives the car. Road ribbon frames are shared through WASM exports. Courses 48–50 now introduce wallride, banked turns and a complete laterally offset vertical loop. Arcade downforce is applied only during contact, with no centerline snapping. Handling, stability, loop traversability and performance are unverified: no game build or tests have been run.

Full 3D orientation is preserved by quaternion interpolation for cameras, ghosts, spectators and peer vehicles. Protocol 4 compresses three position coordinates and four quaternion components into 16-byte keyframes or 9-byte delta frames. Old clients are rejected by protocol and WASM version. Local PB namespace is physics-6 because old replay geometry and physics are incompatible.

## 3D route editor
Grid-based ordered modules with editable elevation, banking, surface presets and ramp/steep-curve/wallride/turbo templates, undo/redo, collision-clearance and transition checks, v1 import migration, v2 JSON import/export, save, WebGPU offscreen 3D preview, and a test drive using the exact same sampled spatial route in Rapier. The custom track editor supports banked ramps and separated overpasses, not user-authored full inversion pieces. Campaign World Final provides the authored full loop. No build/test execution or playability verification.

Advanced geometry safeguards: banking raises the road above the terrain; the loop has a compulsory checkpoint near its apex, and unsafe inverted checkpoints respawn at the last upright checkpoint (earlier checkpoints must be repeated). Metadata-only WASM selection builds route frames without allocating 50 Rapier worlds for campaign previews. Collider vertices are welded within each surface group. These are source-level measures; actual drivability and performance are unverified.

## Stable handling and ramp correction (physics 7)
Guardrail HUD warning uses actual Rapier chassis/rail contact impulses, not braking or landing deceleration. Increased suspension travel, damped support-normal alignment, road-relative downforce on nearby supporting road, restrained free-flight angular motion, and stronger arcade air gravity (1.6g) with an 8.5 m/s upward launch cap on departure from upright road. Genuine gaps remain free flight; camera orientation is smoothed separately. Local PB namespace is physics-7; multiplayer already checks the exact WASM digest. Added regression source cases for landing/braking versus actual rail impact. No build, tests or gameplay tuning/acceptance performed in this change.

## Road stability, reverse and solid guardrails (physics 8)
Arcade tire forces act at the center of mass with separate yaw moments; supported vehicles use a road-relative tilt limit and speed-dependent yaw limit. Brake/reverse uses the same configured control: hold S/down after slowing, accelerate to brake reverse and resume forward drive. Reverse target is capped by engine force taper at 40 km/h. The HUD displays R while moving backwards. Rails are closed 0.35 m thick ribbons from -0.20 to 1.45 m in road coordinates, with matching rendered geometry, a wider chassis contact hull, eight CCD substeps and a second translational shape sweep against actual rails. Low rail friction and exclusion of rails from suspension rays help the car back away. True gaps remain open, so airborne vehicles can still clear a rail above its height. Local PB namespace is physics-8; online records use the WASM hash. Added regression source cases for reverse, high-speed steering and rail containment; no build or tests run, gameplay acceptance pending.

## Multiplayer frame pacing and protocol 5
Inputs are coalesced for up to 25 ms into bounded batches of the existing 8-byte control records (max 8 records / 48 ticks). Server still validates the identical WASM simulation; it sends independently decodable, server-clock stamped room snapshots at 25 Hz instead of relaying after inputs. The client uses an adaptive 80–240 ms remote interpolation buffer, short (65 ms) bounded extrapolation, and smoothed clock estimates. Local vehicle prediction remains independent of RTT, with render smoothing independent of the worker accumulator; packet congestion is bounded and shown with ping in the HUD. Rendering avoids queued track preview work while racing, caps two submitted frames in flight, reduces hidden menu rendering and HUD/minimap update frequency; local ghosts are suppressed in multiplayer. Protocol 5 requires updated clients and server. Full quaternion snapshots trade some payload compression for independent decoding; no claim of measured bandwidth/FPS improvement. Server WASM validation still runs synchronously, and reconnect with missing inputs invalidates a run. No builds, tests, load tests or gameplay verification performed.
