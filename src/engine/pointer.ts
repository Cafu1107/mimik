import { offsetToScreen, poseToOffset } from './headPose';
import { clamp } from './math';
import { OneEuroFilter } from './oneEuro';
import type { HeadCalibration, PointerMode, Vec2 } from './types';

export interface PointerSettings {
  mode: PointerMode;
  /** 0..1: how much of the comfortable range is needed to reach the screen edge (higher = less movement). */
  speed: number;
  /** 0..1: higher = steadier but slightly laggier. */
  smoothing: number;
}

/** Joystick dead zone, as a share of the comfortable range. */
const DEAD_ZONE = 0.18;
/** Joystick top speed in screen-widths per second at full deflection. */
const MAX_SPEED = 0.9;

export function absoluteGain(speed: number): number {
  // speed 0 → edge at 100% of range, speed 1 → edge at 45% of range.
  return 1 / (1 - 0.55 * clamp(speed, 0, 1));
}

/** Joystick response curve: dead zone, then a gentle power curve for precision near rest. */
export function joystickVelocity(offset: number, speed: number): number {
  const a = Math.abs(offset);
  if (a <= DEAD_ZONE) return 0;
  const t = clamp((a - DEAD_ZONE) / (1 - DEAD_ZONE), 0, 1.5);
  return Math.sign(offset) * Math.pow(t, 1.6) * MAX_SPEED * (0.4 + 1.2 * clamp(speed, 0, 1));
}

/**
 * Head pose → pointer position in normalized screen space (0..1 per axis).
 * Smoothing happens on the calibrated offset so one setting feels the same
 * for every user, whatever their range of motion.
 */
export class PointerController {
  private fx = new OneEuroFilter();
  private fy = new OneEuroFilter();
  private gx = new OneEuroFilter();
  private gy = new OneEuroFilter();
  private lastT: number | null = null;
  pos: Vec2 = { x: 0.5, y: 0.5 };
  /** Latest filtered offset (±1 = edge of comfortable range). */
  offset: Vec2 = { x: 0, y: 0 };

  reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.gx.reset();
    this.gy.reset();
    this.lastT = null;
  }

  /**
   * Eye mode: the pointer goes where the gaze model says the user looks.
   * Gaze is noisier than head pose, so fixations get heavier smoothing while
   * jumps between targets (saccades) still come through quickly.
   */
  stepGaze(target: Vec2 | null, tMs: number, s: PointerSettings, move: boolean): Vec2 {
    this.lastT = tMs;
    if (!move || !target) return this.pos;
    const minCutoff = 0.12 + (1 - clamp(s.smoothing, 0, 1)) * 0.9; // 1.0 Hz … 0.12 Hz
    this.gx.minCutoff = this.gy.minCutoff = minCutoff;
    this.gx.beta = this.gy.beta = 2.5;
    this.pos = {
      x: clamp(this.gx.filter(clamp(target.x, 0, 1), tMs), 0, 1),
      y: clamp(this.gy.filter(clamp(target.y, 0, 1), tMs), 0, 1),
    };
    return this.pos;
  }

  /** Jump to a position (e.g. after the user moved the real mouse). */
  place(p: Vec2): void {
    this.pos = { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) };
  }

  /** Update the filters from a pose. Returns the filtered offset. */
  track(pose: Vec2, cal: HeadCalibration, tMs: number, s: PointerSettings): Vec2 {
    const minCutoff = 0.25 + (1 - clamp(s.smoothing, 0, 1)) * 1.75; // 2.0 Hz … 0.25 Hz
    this.fx.minCutoff = this.fy.minCutoff = minCutoff;
    this.fx.beta = this.fy.beta = 0.9;
    const raw = poseToOffset(pose, cal);
    this.offset = { x: this.fx.filter(raw.x, tMs), y: this.fy.filter(raw.y, tMs) };
    return this.offset;
  }

  /** Advance the pointer. Call after track(); pass move=false to hold it still. */
  step(tMs: number, s: PointerSettings, move: boolean): Vec2 {
    const dt = this.lastT === null ? 0 : clamp((tMs - this.lastT) / 1000, 0, 0.1);
    this.lastT = tMs;
    if (!move) return this.pos;
    if (s.mode === 'absolute') {
      const g = absoluteGain(s.speed);
      this.pos = { x: offsetToScreen(this.offset.x, g), y: offsetToScreen(this.offset.y, g) };
    } else {
      this.pos = {
        x: clamp(this.pos.x + joystickVelocity(this.offset.x, s.speed) * dt, 0, 1),
        // Screens are wider than tall: keep vertical speed in the same px/s as horizontal.
        y: clamp(this.pos.y + joystickVelocity(this.offset.y, s.speed) * dt * (16 / 9), 0, 1),
      };
    }
    return this.pos;
  }
}

/** Head-controlled scrolling: tilt from where scroll mode began sets the speed. */
export function scrollVelocity(offsetY: number, startY: number): number {
  const v = joystickVelocity(offsetY - startY, 0.5);
  // Wheel units per second; Windows: positive = scroll up, so looking down scrolls down.
  return -v * 1400;
}
