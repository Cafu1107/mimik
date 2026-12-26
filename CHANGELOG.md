# Changelog

## Unreleased

- The camera view now says what to fix when tracking is about to suffer: the room is dark, there is a window or lamp behind you, or you sit too far from or too close to the camera. The check runs on the device like everything else.

## 1.4.0 (2026-12-23)

Keep your eye training when you reinstall, and up-to-date tools.

- Backups: Settings > Data can save your settings and eye training to a file and load them back, so a reinstall or a new Windows account does not mean calibrating again. Loaded files are checked like saved settings; this computer's camera and language are kept.
- CI and release workflows pin every action to a commit; CI runs with a read-only token. Dependabot proposes monthly updates (MediaPipe stays a manual update because it changes tracking behaviour).
- Updated tools and libraries: Tauri 2.13, React 19.3.1, Vite 8, Vitest 5, TypeScript 7. The app bundle is a little smaller with Vite 8's minifier.
- New CONTRIBUTING.md, SECURITY.md and two issue forms (bug report, "It is hard for me"), in English and Turkish.

## 1.3.0 (2026-10-08)

A new eye model built on lessons from open-source eye trackers, and eye training.

- Richer eye features (about 260 instead of 7): 42 eye and iris landmarks in a head-aligned 3D frame scaled by eye distance, head angles, eye-look scores (idea from EyeTrax, MIT) and both eyes as 10×6 grey, histogram-equalized images (idea from WebGazer, Papoutsaki et al. 2016). A single iris point was far too noisy.
- Ridge regression on standardized features with the regularization strength picked by cross-validation over targets; the reported error is measured on targets the model did not see.
- Eye training (Setup > Eye training): put the pointer somewhere, look at its tip and click; or hold the button and follow the moving pointer with your eyes. The model refits after every click and shows where it thought you looked.
- Learn while in use: each click made with Mimik adds where you were looking as a new sample (Settings, on by default).
- Training data is kept across sessions (up to 1200 samples); a new 9-point calibration starts it over. Settings can delete it.
- Older eye models are replaced; calibrate once after updating.

## 1.2.0 (2026-10-08)

Much steadier eye tracking.

- Gaze + head fine-tuning (MAGIC pointing): the eyes throw the pointer near the target, small head movements place it exactly. On by default in eye mode; can be turned off for users who cannot move their head.
- Fixation filter: the pointer holds still while the eyes rest on something (median of the last 0.45 s) and jumps only when the gaze clearly moved elsewhere for 160 ms. Brief glances are ignored.
- Sturdier gaze model: eyelid opening as an extra up/down cue, minimum feature spreads and clipped inputs (a head that stayed still during calibration can no longer fling the pointer later), outlier-free calibration samples, longer settle and sampling per dot.
- New "Test gaze" screen shows the live gaze point full screen with reference marks.
- Eye models from 1.1.0 use the old feature set; recalibrate once after updating.

## 1.1.0 (2026-10-08)

- Eye tracking: the pointer can now follow where you look (new default). A 9-point full-screen calibration learns iris position, head pose and eye-look scores together with ridge regression, then reports an honest error estimate measured on points left out of training. The pointer holds still during blinks.
- The pointer source (eyes or head) can be switched in Setup and Settings; head mode stays available as the most precise option.
- Branded installer: Mimik icon for the installer and uninstaller, header and sidebar images, publisher name.
- The emergency shortcut keys wrap instead of overflowing the sidebar.

## 1.0.0 (2026-10-08)

First release.

- Head pointer with absolute ("point") and joystick modes, One Euro smoothing and a 125 Hz Rust pointer engine
- 10 facial expressions mapped to 25 actions (mouse, Mimik and keyboard), with per-mapping hold times
- Personal expression scan: measures reliability per movement, sets personal thresholds, suggests a mapping, detects mirrored left/right channels
- Four-direction head range calibration that rebalances a limited side
- Expression lock, hysteresis and dominant-expression arbitration against accidental clicks
- Dwell clicking, pointer ring overlay, compact always-on-top panel
- Physical mouse override and emergency on/off shortcut with automatic fallbacks
- Speech board with built-in and personal phrases, emergency help with alarm, large-text mode
- Practice mode with shrinking targets
- Turkish and English UI, light and dark themes, camera-image privacy mode
