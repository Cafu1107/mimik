# Mimik

Hands-free computer control (head pointer + facial-expression clicks) for people who cannot use their hands. Tauri 2 desktop app, Windows-first. UI is Turkish + English.

## Layout
- `src/engine/` framework-free core (head pose, calibration, One Euro, detector, capability scan, dwell, controller). All logic is unit tested in `engine.test.ts` and `gaze.test.ts`.
- Eye mode: `gaze.ts` (features → ridge regression, std floors, z-clipping, outlier cleaning, leave-one-point-out error) and `gazeTracker.ts` (fixation median + jump rule, optional head fine-tune = MAGIC pointing). Webcam gaze is inherently coarse; never feed raw predictions straight to the cursor.
- `src/ui/` React views; per-frame drawing goes through `useFrame` + refs, never React state.
- `src/overlay/` click-through full-screen cursor ring window.
- `src-tauri/src/input.rs` 125 Hz cursor engine + `SendInput`; refuses clicks/keys while control is off.
- `src-tauri/src/lib.rs` windows (both created in Rust with identical WebView2 args), camera auto-permission, compact mode, emergency hotkey with fallbacks.

## Commands
- `npm test` (Vitest), `npm run typecheck`, `npm run e2e` (headless Chrome, fake camera; `FACE_VIDEO=clip.mjpeg` for face checks)
- `cd src-tauri && cargo clippy --all-targets -- -D warnings && cargo test`
- `npm run tauri build`, then **always** `npm run verify:bundle` (runs `mimik.exe --verify-assets dist`: decodes every embedded asset and compares it with dist/, no window needed; the release workflow publishes only if it passes).

## Gotchas
- A local release build once embedded corrupted JS/WASM, identically on every rebuild. Cause: a dependency artifact miscompiled during crashing parallel builds (see below) and reused from `target/`; a clean build with the same settings verified fine. If `verify:bundle` ever fails, delete `src-tauri/target/release` and rebuild. The release profile stays at defaults (lighter builds).
- The dev machine (i9-14900KF) crashes rustc under heavy parallel builds; use `CARGO_BUILD_JOBS=2`. Ship installers built by the `release.yml` workflow, not locally.
- Ctrl+Alt+M is taken by another app on the dev machine; the app falls back to Ctrl+Alt+Shift+M / Ctrl+Alt+F12 and the UI shows the active one.
- Debug builds accept `MIMIK_BROWSER_ARGS` (e.g. `--remote-debugging-port=9334 --use-fake-device-for-media-stream --use-file-for-fake-video-capture=...`); dev builds expose `window.__mimik` for CDP tests. Release builds honour `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`.
- UI copy: no em/en dashes (a test enforces it); every key needs TR and EN (type-checked + tested).
- README screenshots use `showVideo: false` (mesh only) so no face image is committed.
