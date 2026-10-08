# Changelog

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
