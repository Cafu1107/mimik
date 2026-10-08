import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { native, type OverrideEvent, type ScreenInfo } from '../native/bridge';
import { useRuntime, setRuntime } from '../state/runtime';
import { useSettings } from '../state/settings';
import { KEY_COMBOS } from './actions';
import { GestureDetector, type DetectorFrame, type GestureState } from './detector';
import { Dwell } from './dwell';
import { extractGestures, type Blendshapes } from './gestures';
import { gazeData } from '../state/gazeData';
import { scheduleRetrain } from '../state/gazeTraining';
import { EyePatchSampler } from './eyePatch';
import { BLINK_LIMIT, blinkLevel, gazeFeatures, predictGaze } from './gaze';
import { GazeTracker } from './gazeTracker';
import { headPose, recenter } from './headPose';
import { PointerController, scrollVelocity, type PointerSettings } from './pointer';
import type { ActionId, GestureValues, Vec2 } from './types';
import { Vision, type CameraError, type VisionFrame } from './vision';

export interface Frame {
  t: number;
  face: boolean;
  landmarks: NormalizedLandmark[] | null;
  /** Camera frame aspect ratio (width / height). */
  aspect: number;
  pose: Vec2 | null;
  /** Filtered offset, ±1 = edge of the comfortable range. */
  offset: Vec2;
  /** Pointer target in normalized screen space. */
  pointer: Vec2;
  blendshapes: Blendshapes | null;
  values: GestureValues | null;
  states: GestureState[];
  fired: ActionId[];
  frozen: boolean;
  dwell: number;
  fps: number;
  /** Eye-tracking features this frame (null while blinking or without a face). */
  gazeFeatures: number[] | null;
  /** Stabilized gaze point (normalized screen) when eye mode is calibrated. */
  gaze: Vec2 | null;
}

/** Payload drawn by the overlay window around the real cursor. */
export interface Hud {
  state: 'active' | 'paused';
  face: boolean;
  progress: number;
  frozen: boolean;
  dwell: number;
  scroll: boolean;
  drag: boolean;
  flash: ActionId | null;
}

const PAUSE_ONLY: ReadonlySet<ActionId> = new Set(['togglePause']);
/** The pointer holds still this long after an expression relaxes. */
const FREEZE_TAIL_MS = 180;
/** Face missing for longer than this: treat as gone (cancel holds, stop the pointer). */
const FACE_GRACE_MS = 400;
const DWELL_RADIUS_DIP = 28;
const SCROLL_IDLE_EXIT_MS = 30_000;
const COUNTDOWN_S = 3;
/** Feature history kept for training and learning from clicks. */
const HISTORY_MS = 2500;
/** Click actions that tell us where the user was looking. */
const LEARN_FROM: ReadonlySet<ActionId> = new Set(['leftClick', 'rightClick', 'doubleClick', 'middleClick', 'dragToggle']);

type Listener = (f: Frame) => void;

/**
 * The runtime: camera frame → head pose & expressions → pointer, clicks and
 * keys. One instance for the whole app; React views only subscribe to frames.
 */
class Controller {
  private vision: Vision | null = null;
  private detector = new GestureDetector();
  private pointer = new PointerController();
  private gazeTracker = new GazeTracker();
  private dwell = new Dwell();
  private listeners = new Set<Listener>();
  private screen: ScreenInfo = { x: 0, y: 0, width: 1920, height: 1080, scale: 1 };
  private lastFaceAt = -Infinity;
  private freezeUntil = 0;
  /** When the current pointer hold began (for learning where the user looked just before). */
  private freezeStartedAt = 0;
  private wasFrozen = false;
  private patches = new EyePatchSampler();
  /** Recent gaze features, for training and learning from clicks. */
  private featHistory: { t: number; f: number[] }[] = [];
  private lastSent: Vec2 | null = null;
  private lastFrameAt = 0;
  private fps = 0;
  private hudAt = 0;
  private pendingFlash: ActionId | null = null;
  private scrollStartY = 0;
  private scrollAcc = 0;
  private scrollActiveAt = 0;
  private lastPose: Vec2 | null = null;
  private autoCentered = false;
  private booted = false;
  private countdownToken = 0;
  private restarting = false;
  private lastRestartAt = 0;
  last: Frame | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  get videoDevices(): Promise<MediaDeviceInfo[]> {
    return this.vision?.devices() ?? Promise.resolve([]);
  }

  get video(): HTMLVideoElement | null {
    return this.vision?.video ?? null;
  }

  get activeDeviceId(): string | null {
    return this.vision?.deviceId ?? null;
  }

  /** One-time wiring: native events, screen size and (after onboarding) the camera. */
  async boot(): Promise<void> {
    if (this.booted) return;
    this.booted = true;
    await native.on<string>('mimik://hotkey', () => {
      if (useRuntime.getState().control === 'off') void this.startControl(false);
      else void this.stopControl();
    });
    await native.on<OverrideEvent>('mimik://override', (e) => {
      setRuntime({ override: e.active });
      // Joystick mode continues from wherever the hand left the cursor.
      if (!e.active && e.x >= 0 && useSettings.getState().pointerMode === 'joystick') {
        this.pointer.place({ x: e.x, y: e.y });
        this.lastSent = null;
      }
    });
    try {
      this.screen = await native.screen();
    } catch {
      /* keep defaults */
    }
    setRuntime({ hotkey: await native.hotkey() });
    window.setInterval(() => this.checkStall(), 1000);
    if (useSettings.getState().onboarded) void this.startCamera();
  }

  /**
   * Starts (or switches) the camera. Calls are serialized: two overlapping
   * starts (e.g. the emergency hotkey during app start-up) would otherwise
   * leave an orphaned camera stream running.
   */
  startCamera(deviceId?: string | null): Promise<boolean> {
    const run = this.cameraQueue.then(() => this.doStartCamera(deviceId));
    this.cameraQueue = run.catch(() => false);
    return run;
  }

  private cameraQueue: Promise<boolean> = Promise.resolve(true);

  private async doStartCamera(deviceId?: string | null): Promise<boolean> {
    // A queued plain restart is pointless if a previous one already succeeded.
    if (deviceId === undefined && useRuntime.getState().camera === 'ready' && this.vision?.active && !this.restarting) {
      return true;
    }
    if (!this.vision) {
      this.vision = new Vision();
      this.vision.onFrame = (f) => this.onFrame(f);
      this.vision.onLost = () => {
        void this.stopControl();
        setRuntime({ camera: 'error', cameraError: 'lost' });
      };
    }
    const id = deviceId === undefined ? useSettings.getState().cameraId : deviceId;
    setRuntime({ camera: 'loading', cameraError: null });
    try {
      await this.vision.start(id);
      this.lastFrameAt = performance.now();
      setRuntime({ camera: 'ready', delegate: this.vision.delegate });
      if (deviceId !== undefined) useSettings.getState().set({ cameraId: deviceId });
      return true;
    } catch (e) {
      const err: CameraError = typeof e === 'string' ? (e as CameraError) : 'unknown';
      setRuntime({ camera: 'error', cameraError: err });
      void this.stopControl();
      return false;
    }
  }

  /** Restart the camera if frames stopped arriving (driver hiccup, sleep/resume). */
  private checkStall(): void {
    const rt = useRuntime.getState();
    if (rt.camera !== 'ready' || this.restarting || !this.vision?.active) return;
    const now = performance.now();
    if (now - this.lastFrameAt < 3000 || now - this.lastRestartAt < 10_000) return;
    this.restarting = true;
    this.lastRestartAt = now;
    console.warn('[mimik] camera stalled, restarting');
    void this.startCamera().finally(() => {
      this.restarting = false;
    });
  }

  async startControl(countdown = true): Promise<void> {
    const rt = useRuntime.getState();
    if (rt.control !== 'off' || rt.busy || rt.countdown !== null) return;
    // Marks this start attempt; a cancel during camera start-up or countdown invalidates it.
    const attempt = ++this.countdownToken;
    if (rt.camera !== 'ready') {
      const ok = await this.startCamera();
      if (!ok || attempt !== this.countdownToken) return;
    }
    if (countdown) {
      // Give the user a moment to settle before the cursor becomes theirs.
      const token = attempt;
      for (let left = COUNTDOWN_S; left > 0; left--) {
        setRuntime({ countdown: left });
        await new Promise((r) => window.setTimeout(r, 1000));
        if (token !== this.countdownToken) return; // cancelled
      }
      setRuntime({ countdown: null });
    }
    try {
      this.screen = await native.screen();
      await native.enable(true);
    } catch (e) {
      setRuntime({ notice: String(e) });
      return;
    }
    this.pointer.reset();
    this.gazeTracker.reset();
    this.detector.reset();
    this.dwell.reset();
    this.lastSent = null;
    this.pointer.place({ x: 0.5, y: 0.5 });
    setRuntime({ control: 'active', scroll: false, drag: false, override: false });
    const s = useSettings.getState();
    if (s.overlayRing) native.overlay(true);
    if (s.autoCompact && !useRuntime.getState().compact) await this.setCompact(true);
  }

  /** Cancels a running countdown without starting. */
  cancelCountdown(): void {
    this.countdownToken++;
    if (useRuntime.getState().countdown !== null) setRuntime({ countdown: null });
  }

  async stopControl(): Promise<void> {
    this.cancelCountdown();
    const rt = useRuntime.getState();
    if (rt.control === 'off') return;
    setRuntime({ control: 'off', scroll: false, drag: false, override: false });
    native.overlay(false);
    try {
      await native.enable(false); // also releases a held drag button
    } catch {
      /* engine gone: nothing to release */
    }
  }

  async setCompact(on: boolean): Promise<void> {
    try {
      await native.compact(on);
      setRuntime({ compact: on });
    } catch (e) {
      setRuntime({ notice: String(e) });
    }
  }

  togglePause(): void {
    const c = useRuntime.getState().control;
    if (c === 'active') {
      this.releaseModes();
      setRuntime({ control: 'paused' });
    } else if (c === 'paused') {
      this.pointer.reset();
      this.gazeTracker.reset();
      setRuntime({ control: 'active' });
    }
  }

  private releaseModes(): void {
    const rt = useRuntime.getState();
    if (rt.drag) native.button('left', false);
    if (rt.drag || rt.scroll) setRuntime({ drag: false, scroll: false });
  }

  /** Use the current head position as the new centre. */
  recenter(): boolean {
    if (!this.lastPose) return false;
    const s = useSettings.getState();
    s.set({ calibration: recenter(s.calibration, this.lastPose) });
    this.pointer.reset();
    return true;
  }

  run(action: ActionId): void {
    const rt = useRuntime.getState();
    this.pendingFlash = action;
    switch (action) {
      case 'none':
        return;
      case 'leftClick':
        native.click('left', 1);
        return;
      case 'rightClick':
        native.click('right', 1);
        return;
      case 'doubleClick':
        native.click('left', 2);
        return;
      case 'middleClick':
        native.click('middle', 1);
        return;
      case 'dragToggle':
        native.button('left', !rt.drag);
        setRuntime({ drag: !rt.drag });
        return;
      case 'scrollMode':
        if (!rt.scroll) {
          this.scrollStartY = this.pointer.offset.y;
          this.scrollAcc = 0;
          this.scrollActiveAt = performance.now();
        }
        setRuntime({ scroll: !rt.scroll });
        return;
      case 'togglePause':
        this.togglePause();
        return;
      case 'recenter':
        this.recenter();
        return;
      case 'speakBoard':
        setRuntime({ view: 'speak' });
        if (rt.compact) void this.setCompact(false);
        native.bringToFront();
        return;
      case 'keyboard':
        native.openKeyboard()?.catch((e) => setRuntime({ notice: String(e) }));
        return;
      default: {
        const combo = KEY_COMBOS[action];
        if (combo) native.keys(combo);
      }
    }
  }

  /** Features recorded between two times (ms, performance.now()). */
  recentFeatures(from: number, to: number): number[][] {
    return this.featHistory.filter((h) => h.t >= from && h.t <= to).map((h) => h.f);
  }

  /**
   * Learn while in use (as WebGazer does): when the user clicks, they were
   * looking at the pointer. The frames just before the pointer froze for the
   * click become new, lightly weighted training samples.
   */
  private learnFromClick(t: number, frozen: boolean): void {
    const end = frozen ? this.freezeStartedAt - 50 : t - 100;
    const feats = this.recentFeatures(end - 500, end);
    if (feats.length < 4) return;
    const group = gazeData.newGroup();
    const { x, y } = this.pointer.pos;
    gazeData.add(feats.map((f) => ({ f, x, y, group, w: 0.5 })));
    scheduleRetrain(1500);
  }

  private gazeSettings() {
    const s = useSettings.getState();
    return { fine: s.gazeFine, speed: s.speed, aspect: this.screen.height / Math.max(this.screen.width, 1) };
  }

  private sendTarget(p: Vec2): void {
    const l = this.lastSent;
    if (l && Math.abs(l.x - p.x) < 0.0004 && Math.abs(l.y - p.y) < 0.0004) return;
    this.lastSent = { ...p };
    native.target(p.x, p.y);
  }

  private updateScroll(t: number, dtMs: number, face: boolean): void {
    if (!face) return;
    const v = scrollVelocity(this.pointer.offset.y, this.scrollStartY);
    if (v !== 0) this.scrollActiveAt = t;
    else if (t - this.scrollActiveAt > SCROLL_IDLE_EXIT_MS) {
      setRuntime({ scroll: false });
      return;
    }
    this.scrollAcc += (v * dtMs) / 1000;
    // Small, frequent wheel steps scroll smoothly in modern apps.
    if (Math.abs(this.scrollAcc) >= 20) {
      native.scroll(this.scrollAcc);
      this.scrollAcc = 0;
    }
  }

  private onFrame({ result, t, video }: VisionFrame): void {
    const s = useSettings.getState();
    const rt = useRuntime.getState();
    const dtMs = this.lastFrameAt ? Math.min(t - this.lastFrameAt, 200) : 33;
    if (dtMs > 0) this.fps = this.fps ? this.fps * 0.9 + (1000 / dtMs) * 0.1 : 1000 / dtMs;
    this.lastFrameAt = t;

    const landmarks = result.faceLandmarks?.[0] ?? null;
    const aspect = video.videoWidth / video.videoHeight || 4 / 3;
    const pose = landmarks ? headPose(landmarks, aspect) : null;
    let blendshapes: Blendshapes | null = null;
    if (pose) {
      blendshapes = {};
      for (const c of result.faceBlendshapes?.[0]?.categories ?? []) blendshapes[c.categoryName] = c.score;
      this.lastFaceAt = t;
      this.lastPose = pose;
      // Before calibration, centre on the first face so the defaults are usable at once.
      if (!s.calibrated && !this.autoCentered) {
        this.autoCentered = true;
        s.set({ calibration: recenter(s.calibration, pose) });
      }
    }
    const face = pose !== null;
    const faceRecent = t - this.lastFaceAt < FACE_GRACE_MS;
    const values = blendshapes ? extractGestures(blendshapes, s.sides) : null;
    const ctl = rt.control;

    let det: DetectorFrame = { fired: [], states: [], expressionActive: false };
    if (values && !rt.busy) {
      det = this.detector.update(
        values,
        s.profiles,
        s.bindings,
        t,
        { sensitivity: s.sensitivity },
        ctl === 'paused' ? PAUSE_ONLY : undefined,
      );
    } else if (!faceRecent) {
      this.detector.reset();
    }

    const ps: PointerSettings = { mode: s.pointerMode, speed: s.speed, smoothing: s.smoothing };
    if (pose) this.pointer.track(pose, s.calibration, t, ps);
    if (det.expressionActive) this.freezeUntil = t + FREEZE_TAIL_MS;

    // Eye mode (falls back to the head until the eyes are calibrated). Features
    // are also needed while calibrating or training, whatever the pointer source.
    const needGaze = s.pointerSource === 'eyes' || rt.busy === 'gaze';
    const feats =
      needGaze && pose && landmarks && blendshapes
        ? gazeFeatures(landmarks, aspect, pose, blendshapes, this.patches.sample(video, landmarks))
        : null;
    if (feats) {
      this.featHistory.push({ t, f: feats });
      while (this.featHistory.length && t - this.featHistory[0].t > HISTORY_MS) this.featHistory.shift();
    }
    const useGaze = s.pointerSource === 'eyes' && s.gazeModel !== null;
    const gazeRaw = useGaze && feats && s.gazeModel ? predictGaze(s.gazeModel, feats) : null;
    // Eyelids hide the iris during a blink: hold the pointer instead of letting it dip.
    if (useGaze && blendshapes && blinkLevel(blendshapes) > BLINK_LIMIT) {
      this.freezeUntil = Math.max(this.freezeUntil, t + FREEZE_TAIL_MS);
    }
    const frozen = t < this.freezeUntil;
    if (frozen && !this.wasFrozen) this.freezeStartedAt = t;
    this.wasFrozen = frozen;

    let dwell = 0;
    const fired = [...det.fired];
    const pointerLive = ctl === 'active' && !rt.override && !rt.scroll;
    if (useGaze && !pointerLive) this.gazeTracker.update(gazeRaw, this.pointer.offset, t, this.gazeSettings(), false);
    if (ctl === 'active' && !rt.override) {
      if (rt.scroll) {
        this.pointer.step(t, ps, false);
        this.updateScroll(t, dtMs, face);
        this.dwell.reset();
      } else {
        let pos: Vec2;
        if (useGaze) {
          this.pointer.step(t, ps, false);
          pos = this.gazeTracker.update(gazeRaw, this.pointer.offset, t, this.gazeSettings(), face && !frozen);
          this.pointer.place(pos);
        } else {
          pos = this.pointer.step(t, ps, face && !frozen);
        }
        if (face) this.sendTarget(pos);
        if (s.dwellEnabled && face && !frozen) {
          const px = { x: pos.x * this.screen.width, y: pos.y * this.screen.height };
          const d = this.dwell.update(px, t, DWELL_RADIUS_DIP * this.screen.scale, s.dwellMs);
          dwell = d.progress;
          if (d.fire && fired.length === 0) fired.push(rt.drag ? 'dragToggle' : 'leftClick');
        } else {
          this.dwell.reset();
        }
      }
    } else {
      this.pointer.step(t, ps, false);
      this.dwell.reset();
    }

    // Off: expressions are only shown (practice without moving the cursor).
    for (const a of fired) {
      if (ctl === 'active' || (ctl === 'paused' && a === 'togglePause')) {
        if (useGaze && s.gazeLearn && LEARN_FROM.has(a)) this.learnFromClick(t, frozen);
        this.run(a);
      }
    }

    const after = useRuntime.getState();
    if (after.control !== 'off' && t - this.hudAt >= 30) {
      this.hudAt = t;
      const progress = det.states.reduce((m, st) => (st.phase === 'charging' ? Math.max(m, st.progress) : m), 0);
      const hud: Hud = {
        state: after.control,
        face: faceRecent,
        progress,
        frozen,
        dwell,
        scroll: after.scroll,
        drag: after.drag,
        flash: this.pendingFlash,
      };
      this.pendingFlash = null;
      native.hud(hud);
    }

    const frame: Frame = {
      t,
      face,
      landmarks,
      aspect,
      pose,
      offset: this.pointer.offset,
      pointer: this.pointer.pos,
      blendshapes,
      values,
      states: det.states,
      fired: det.fired,
      frozen,
      dwell,
      fps: this.fps,
      gazeFeatures: feats,
      gaze: useGaze ? this.gazeTracker.gaze : null,
    };
    this.last = frame;
    for (const fn of this.listeners) {
      try {
        fn(frame);
      } catch (e) {
        console.error('[mimik] frame listener failed', e);
      }
    }
  }
}

export const controller = new Controller();
