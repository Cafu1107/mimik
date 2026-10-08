import type { Vec2 } from './types';

export interface DwellFrame {
  /** 0..1 while waiting for a click. */
  progress: number;
  fire: boolean;
}

/**
 * Dwell clicking for people who cannot make any facial movement reliably:
 * keep the pointer inside a small circle long enough and it clicks once.
 * It re-arms only after the pointer leaves the circle, so it never repeats.
 */
export class Dwell {
  private anchor: Vec2 | null = null;
  private since = 0;
  private armed = false;

  reset(): void {
    this.anchor = null;
    this.armed = false;
  }

  update(posPx: Vec2, tMs: number, radiusPx: number, timeMs: number): DwellFrame {
    if (!this.anchor || Math.hypot(posPx.x - this.anchor.x, posPx.y - this.anchor.y) > radiusPx) {
      this.anchor = { ...posPx };
      this.since = tMs;
      this.armed = true;
      return { progress: 0, fire: false };
    }
    if (!this.armed) return { progress: 0, fire: false };
    // Short grace period so passing over a spot does not show a ring.
    const grace = Math.min(250, timeMs * 0.25);
    const elapsed = tMs - this.since;
    if (elapsed >= timeMs) {
      this.armed = false;
      return { progress: 1, fire: true };
    }
    return { progress: elapsed <= grace ? 0 : (elapsed - grace) / (timeMs - grace), fire: false };
  }
}
