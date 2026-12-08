# Trackhania

Early playable vertical-slice candidate of an original browser arcade racer. See [MASTERPLAN.md](MASTERPLAN.md) for the full roadmap.

## Local development

Install Bun, Rust and the WASM target:
```sh
rustup target add wasm32-unknown-unknown
bun install
bun run dev
```
Open http://127.0.0.1:3000 in a WebGPU-compatible desktop browser. No external service or account required.

WASD/arrows, Space brake, R restart, Backspace checkpoint respawn, C chase camera, Esc pause. Gamepad analog steering and triggers supported. Complete three checkpoints in order and cross start/finish to record a local best.

## Scope and verification

Rust/WASM fixed 120 Hz planar arcade vehicle simulation, native WebGPU stadium and vehicle, five procedural closed circuits with asphalt, dirt, ice and boost pads, interpolated snapshots, per-track local best, provisional medals, cosmetic best-run ghost, ordered checkpoints, HUD, pause and restart. Bun local server serves only the explicit assets.

This is a prototype: no Rapier chassis, suspension, vertical terrain, loops, verified input replays, worker, full modular block editor, IndexedDB, online multiplayer or hardware performance claims yet. Track boundaries are soft grass/automatic recovery; no physical guardrails. Camera and handling require browser playtesting. Physics is on the main thread for this slice, not yet allocation-optimized. Dependency lockfiles and browser E2E are pending. A first waypoint-based planar custom circuit editor supports drag, add, remove, undo, validation, JSON import/export and immediate driving, with local layout storage and per-layout best records. Procedural engine/tire audio and render-resolution settings are implemented. The editor is not a full 3D block editor. CI is manual-only at the user's request. This update was not built or tested. Medal thresholds are provisional; track selection, ghost playback and surface tuning await gameplay verification.

```sh
bun run check
cargo test --workspace
bun run build
```

## Graphics and audio upgrade
See [visual/audio plan](docs/VISUAL-AUDIO-PLAN.md). The first build attempts to cache three CC0 recorded-car-derived engine loops; afterwards they play offline from local files. If unavailable, manually obtain the licensed samples per [credits](assets/audio/CREDITS.md). No synthesized engine tone is used as a fallback; the motor remains silent when no recordings are present. Wind and tire effects are procedural. The model is original procedural geometry, not an official F1 model. Gear/RPM are visual/audio approximations, not a new physics gearbox. This change is untested.

## Campaign update
25 original start-to-finish layouts (see [campaign](docs/CAMPAIGN-PLAN.md)), five difficulty groups, new track geometry, ramps, supported elevated road, gap jumps and basic vertical physics. The editor remains closed-circuit. Prior local bests are isolated under the old physics version. New medals and jumps are unverified. Full Rapier contact, wallrides and loops remain future work.

## Front end and casual rooms
The game opens at the tiled menu. Solo lists all 25 original route previews with PBs and difficulty filters. Escape opens the menu. Multiplayer private rooms relay cosmetic vehicle poses for up to eight people; no synchronized ranked race, authoritative physics, accounts or public matchmaking yet. By default the server is local; set HOST=0.0.0.0 explicitly for trusted LAN play (firewall permitting). All players must access the same server. WebGPU requires a secure context; remote LAN clients may require HTTPS. Recorded engine loops are preferred; a synthesized offline fallback is used if they are missing. No build or test run for this change.

Checkpoint split comparisons use the locally saved personal-best splits when present. Cosmetic remote vehicle poses are interpolated; the same-room track is fixed when the first player creates it. No build/test execution for this update.
