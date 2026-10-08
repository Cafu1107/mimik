/**
 * One Euro filter (Casiez et al., CHI 2012): heavy smoothing when the signal
 * moves slowly (kills jitter), light smoothing when it moves fast (kills lag).
 */
export class OneEuroFilter {
  private prev: number | null = null;
  private dPrev = 0;
  private tPrev = 0;

  constructor(
    public minCutoff = 1,
    public beta = 0.5,
    public dCutoff = 1,
  ) {}

  reset(): void {
    this.prev = null;
    this.dPrev = 0;
  }

  filter(x: number, tMs: number): number {
    if (!Number.isFinite(x)) return this.prev ?? 0;
    if (this.prev === null) {
      this.prev = x;
      this.tPrev = tMs;
      this.dPrev = 0;
      return x;
    }
    const dt = Math.max((tMs - this.tPrev) / 1000, 1e-3);
    this.tPrev = tMs;
    const dx = (x - this.prev) / dt;
    const dHat = lerp(this.dPrev, dx, alpha(dt, this.dCutoff));
    const cutoff = this.minCutoff + this.beta * Math.abs(dHat);
    const xHat = lerp(this.prev, x, alpha(dt, cutoff));
    this.prev = xHat;
    this.dPrev = dHat;
    return xHat;
  }
}

function alpha(dt: number, cutoff: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
