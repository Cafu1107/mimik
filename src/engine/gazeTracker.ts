import { clamp, median } from './math';
import type { Vec2 } from './types';

export interface GazeTrackSettings {
  /**
   * Gaze + head (MAGIC pointing, Zhai et al. 1999): the eyes throw the pointer
   * near the target, small head movements place it exactly. Off = eyes only.
   */
  fine: boolean;
  /** 0..1 speed setting: how far a head movement moves the pointer in fine mode. */
  speed: number;
  /** Screen height / width, so radii are round in pixels. */
  aspect: number;
}

/** Fixations are taken as the median gaze over this window. */
export const WINDOW_MS = 450;
/** Gaze this far from the pointer (in screen widths) means a new target… */
export const JUMP_RADIUS = 0.15;
/** …once it has stayed there this long (filters glances and noise bursts). */
export const JUMP_HOLD_MS = 160;
/** Eyes-only mode: closer than this counts as the same fixation (kills jitter). */
export const DEAD_ZONE = 0.035;
/** Eyes-only mode: share of the remaining distance covered per frame inside a fixation. */
const GLIDE = 0.16;

/**
 * Turns a noisy, coarse gaze estimate into a pointer people can use: it stays
 * still while the eyes fixate, and jumps only when the gaze clearly moved to
 * somewhere else.
 */
export class GazeTracker {
  private buf: { t: number; x: number; y: number }[] = [];
  private anchor: Vec2 | null = null;
  private head0: Vec2 = { x: 0, y: 0 };
  private farSince: number | null = null;
  pos: Vec2 = { x: 0.5, y: 0.5 };
  /** Stabilized gaze (median of the last window), shown in the UI. */
  gaze: Vec2 | null = null;

  reset(): void {
    this.buf = [];
    this.anchor = null;
    this.farSince = null;
    this.gaze = null;
  }

  /**
   * @param raw   this frame's gaze estimate (normalized screen) or null (blink, no face)
   * @param head  filtered head offset (±1 = edge of the comfortable range)
   * @param move  false while the pointer must hold (expression lock, paused…)
   */
  update(raw: Vec2 | null, head: Vec2, t: number, s: GazeTrackSettings, move: boolean): Vec2 {
    if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      this.buf.push({ t, x: clamp(raw.x, 0, 1), y: clamp(raw.y, 0, 1) });
    }
    while (this.buf.length && t - this.buf[0].t > WINDOW_MS) this.buf.shift();
    if (this.buf.length === 0) {
      this.farSince = null;
      return this.pos;
    }
    const m = { x: median(this.buf.map((b) => b.x)), y: median(this.buf.map((b) => b.y)) };
    this.gaze = m;
    if (!move) {
      this.farSince = null;
      return this.pos;
    }

    const ar = s.aspect > 0 ? s.aspect : 9 / 16;
    const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, (a.y - b.y) * ar);
    if (!this.anchor) {
      this.anchor = m;
      this.head0 = { ...head };
    }

    if (s.fine) {
      const gain = 0.12 + 0.25 * clamp(s.speed, 0, 1); // screen widths per full head range
      const place = (): Vec2 => ({
        x: clamp(this.anchor!.x + (head.x - this.head0.x) * gain, 0, 1),
        y: clamp(this.anchor!.y + ((head.y - this.head0.y) * gain) / ar, 0, 1),
      });
      if (dist(m, place()) > JUMP_RADIUS) {
        this.farSince ??= t;
        if (t - this.farSince >= JUMP_HOLD_MS) {
          this.anchor = m;
          this.head0 = { ...head };
          this.farSince = null;
        }
      } else {
        this.farSince = null;
      }
      this.pos = place();
      return this.pos;
    }

    const d = dist(m, this.anchor);
    if (d > JUMP_RADIUS) {
      this.farSince ??= t;
      if (t - this.farSince >= JUMP_HOLD_MS) {
        this.anchor = m;
        this.farSince = null;
      }
    } else {
      this.farSince = null;
      if (d > DEAD_ZONE) {
        this.anchor = {
          x: this.anchor.x + (m.x - this.anchor.x) * GLIDE,
          y: this.anchor.y + (m.y - this.anchor.y) * GLIDE,
        };
      }
    }
    this.pos = { ...this.anchor };
    return this.pos;
  }
}
