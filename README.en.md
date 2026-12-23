<p align="center">
  <img src="docs/banner.png" alt="Mimik: use your computer with your face" width="100%">
</p>

<p align="center">
  <b>Full computer control with the eyes, head movements and facial expressions, for people who cannot use their hands.</b><br>
  An ordinary webcam is enough. The AI runs on the device and the video never leaves it.
</p>

<p align="center">
  <a href="https://github.com/cankaragoz11/mimik/releases/latest"><img alt="Download for Windows" src="https://img.shields.io/badge/Download%20for%20Windows-Mimik%20installer-c6f135?style=for-the-badge&logo=windows&logoColor=14170a&labelColor=14170a"></a>
</p>

<p align="center">
  <a href="https://github.com/cankaragoz11/mimik/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/cankaragoz11/mimik/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-14170a">
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white">
  <img alt="MediaPipe" src="https://img.shields.io/badge/AI-MediaPipe%20(on%20device)-0097A7">
  <img alt="Offline" src="https://img.shields.io/badge/internet-not%20needed-c6f135?labelColor=14170a">
</p>

<p align="center"><a href="README.md">Türkçe</a></p>

---

## The problem

Many people living with ALS, SMA, spinal cord injury, cerebral palsy or the effects of a stroke are fully present mentally but cannot use a mouse or keyboard. The World Health Organization estimates that about 1.3 billion people live with significant disability. Solutions such as eye trackers need special hardware that is out of reach for most.

## The solution

**Mimik** turns a laptop camera into a complete control system:

- **Point with your eyes or your head.** In eye mode the pointer goes where you look. In head mode it follows where your nose points; that is the most precise method and can also work like a joystick.
- **Click with your expressions.** Ten expressions (open mouth, raise eyebrows, smile, wink and more) can trigger 25 actions: left/right/double click, drag, scroll, Enter, next slide, voice typing and more.
- **Speak.** A speech board reads ready-made phrases aloud, with an emergency "Help me!" button, for users who cannot talk.

### What makes Mimik different

| | |
|---|---|
| **An expression scan that adapts to the person** | Not everyone can make the same movements. A scan of under a minute measures which ones you can make reliably, computes personal thresholds and gives the most frequent action (left click) to your most reliable movement. If no expression is usable it recommends dwell clicking. |
| **Trainable eye tracking** | The model learns 42 head-aligned eye landmarks and small grey images of both eyes (about 260 features) with ridge regression. It improves as you look at the pointer and click, or follow it with your eyes, on the **Eye training** screen, and every click you make with Mimik becomes a new sample. The eyes throw the pointer near the target, small head movements place it exactly (MAGIC pointing). While the eyes rest, the pointer holds still. |
| **Works with limited movement** | Head range is measured separately in four directions. For someone who cannot turn to one side, the screen is centred on the range they do have; if the range is very small, joystick mode is suggested. |
| **Guards against accidental clicks** | The pointer locks while an expression forms (so the click lands on target even if facial muscles move the head). Thresholds use hysteresis and hold times. When several expressions happen at once, only the dominant one fires. A natural blink can never trigger pause. |
| **Caregiver friendly** | Moving the physical mouse instantly takes control back. One-key emergency on/off (Ctrl+Alt+M; if another app owns it, Ctrl+Alt+Shift+M or Ctrl+Alt+F12). |
| **Privacy** | All AI runs offline. Camera frames are never recorded or sent anywhere. While screen sharing, the image can be hidden so only the face mesh shows. |

## Screenshots

<table>
  <tr>
    <td><img src="docs/screenshots/home.png" alt="Control view: face mesh, head position and live expression meters"></td>
    <td><img src="docs/screenshots/scan.png" alt="Expression scan: the face region of the requested movement lights up"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/gestures.png" alt="Expressions view: an action and hold time for each expression"></td>
    <td><img src="docs/screenshots/speak.png" alt="Speech board: ready phrases and an emergency help button"></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/compact.png" alt="Small corner panel shown while control is on" width="360"></p>

## Quick start

1. Download `Mimik_x64-setup.exe` from the [latest release](https://github.com/cankaragoz11/mimik/releases/latest) and install it (no admin rights needed).
2. Open Mimik and click **Turn on the camera and start**.
3. On the **Setup** screen, run the eye calibration (or pick **Head** and measure your head range), then run the expression scan. Then click **Start control**.

> If Windows shows an "unknown publisher" warning, choose **More info > Run anyway**. The app is an unsigned open-source project.

## How it works

```mermaid
flowchart LR
  A[Webcam] --> B[MediaPipe Face Landmarker<br/>478 points + 52 expression scores]
  B --> C[Gaze or head pose<br/>iris + head, calibrated per person]
  B --> D[Expression levels<br/>relative to personal rest and peak]
  C --> E[One Euro filter + calibration]
  D --> F[Hysteresis + hold time + dominant expression]
  E --> G[Rust input engine<br/>smooth 125 Hz pointer]
  F --> G
  G --> H[Windows SendInput<br/>clicks, scroll, keys]
```

- **Vision:** MediaPipe Face Landmarker runs inside WebView2 with WebAssembly and the GPU. The model and runtime ship with the app; no internet needed.
- **Eye tracking:** the iris position relative to the eye corners in both eyes, the head pose and the eye-look scores form one feature vector. The 9-point calibration learns a ridge regression from it to screen position.
- **Head pose:** the nose tip's position relative to the midpoint of the cheek edges, measured along the face's own axes. Tilting the head sideways or leaning closer does not move the pointer.
- **Smoothing:** the camera delivers about 30 frames a second. A One Euro filter removes jitter and a 125 Hz engine in Rust glides the pointer between frames.
- **Input:** Rust (Tauri 2) drives the real Windows cursor and clicks through `SendInput`. Click and key commands are refused while control is off.

## Features

- **Eye pointer**: 9-point calibration + **Eye training** (click, or follow the pointer with your eyes), learning while in use, persistent training data, look to jump + head to fine-tune, fixation filter, live gaze test
- Head pointer: **point** (absolute) and **joystick** modes, speed and smoothing
- 10 expressions × 25 actions, a hold time per mapping, global sensitivity
- Personal **expression scan** with a suggested mapping; automatic fix for cameras that report left and right mirrored
- Four-direction **head range calibration** that adapts to a limited side
- **Dwell clicking** for people who cannot make expressions
- A **pointer ring** anywhere on screen: fills while a click charges, flashes when it fires, shows pause, scroll and drag
- **Compact mode**: when control starts, Mimik shrinks into an always-on-top corner panel
- **Speech board**: built-in and personal phrases, Turkish/English voices, large-text mode, emergency help with an alarm
- **Practice**: shrinking targets that measure average time and accuracy
- Turkish and English UI, light/dark theme, and **Atkinson Hyperlegible**, a typeface designed for low-vision readers

## FAQ

<details>
<summary>The camera does not open</summary>

In Windows Settings > Privacy & security > Camera, "Let desktop apps access your camera" must be on. If another app (Zoom, Teams) is using the camera, close it first.
</details>

<details>
<summary>Eye tracking is off target or jittery</summary>

Webcam eye tracking is coarse: across the whole screen the iris moves only a few camera pixels. So Mimik uses the eyes to throw the pointer near the target and small head movements to place it exactly (Settings > Pointer > Fine-tune with the head). Light your face from the front, calibrate in the position you will use, and check the result on the **Test gaze** screen. The biggest gain comes from **Eye training**: a few minutes of looking at the pointer and clicking all over the screen improves the model clearly. If it is still hard, **Head** mode is the most precise method.
</details>

<details>
<summary>The pointer is jittery or laggy</summary>

Raise **Smoothing** in Settings > Pointer for a steadier pointer, or lower it for a quicker one. Good lighting on your face also reduces jitter.
</details>

<details>
<summary>Clicks do not work in some windows</summary>

Windows does not let normal apps send clicks to programs running as administrator (such as Task Manager). This is a Windows security rule.
</details>

## For developers

<details>
<summary>Build, test and project layout</summary>

Requirements: Node.js 22+, Rust (stable), Windows 10/11 and the Visual Studio C++ build tools.

```bash
npm install
npm run tauri dev      # development
npm test               # TypeScript unit tests (Vitest)
npm run typecheck
cd src-tauri && cargo test && cargo clippy -- -D warnings
npm run tauri build    # installer: src-tauri/target/release/bundle/nsis/
```

| Folder | Contents |
|---|---|
| `src/engine/` | Framework-free core: head pose, calibration, One Euro filter, expression detector, capability scan, dwell, control loop |
| `src/ui/` | React UI (views, camera stage, wizards) |
| `src/overlay/` | Full-screen, click-through pointer ring window |
| `src-tauri/src/input.rs` | 125 Hz pointer engine, physical mouse detection, `SendInput` |
| `src-tauri/src/keys.rs` | Shortcut parser (tested) |
| `scripts/e2e/` | End-to-end browser test with a fake camera |

Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · Security: [SECURITY.md](SECURITY.md) · Details (Turkish): [docs/MIMARI.md](docs/MIMARI.md)
</details>

## Acknowledgements

The eye model builds on ideas from two open-source projects (no code taken): eye-region images and continuous learning from clicks from [WebGazer](https://github.com/brownhci/WebGazer) (Papoutsaki et al., IJCAI 2016), head-aligned eye landmarks with standardized ridge regression from [EyeTrax](https://github.com/ck-zhang/EyeTrax). Look-to-jump plus head fine-tuning is MAGIC pointing (Zhai et al., CHI 1999).

## License

[MIT](LICENSE) © 2026 cankaragoz11. The face model and runtime are Google MediaPipe (Apache 2.0). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
