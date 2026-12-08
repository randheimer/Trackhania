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

Rust/WASM fixed 120 Hz planar arcade vehicle simulation, native WebGPU stadium and vehicle, one procedural closed circuit, interpolated snapshots, local best, ordered checkpoints, HUD, pause and restart. Bun local server serves only the explicit assets.

This is a prototype: no Rapier chassis, suspension, vertical terrain, loops, ghosts, worker, editor, IndexedDB, online multiplayer or hardware performance claims yet. Track boundaries are soft grass/automatic recovery; no physical guardrails. Camera and handling require browser playtesting. Physics is on the main thread for this slice, not yet allocation-optimized. Dependency lockfiles and browser E2E are pending. CI builds/tests and smoke-tests the WASM/server, not actual GPU gameplay.

```sh
bun run check
cargo test --workspace
bun run build
```
