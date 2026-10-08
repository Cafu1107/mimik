import { describe, expect, it } from 'vitest';
import { calibrateGaze, fitGaze, GAZE_POINTS, gazeFeatures, isGazeModel, predictGaze, solve, type GazeSample } from './gaze';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Synthetic person: eyes do most of the work, the head helps a little, with landmark noise. */
function session(seed: number, noise = 0.006, perPoint = 30): GazeSample[] {
  const r = rng(seed);
  const n = () => (r() - 0.5) * 2 * noise;
  const out: GazeSample[] = [];
  GAZE_POINTS.forEach((p, point) => {
    const head = { x: (p.x - 0.5) * 0.04, y: (p.y - 0.5) * 0.03 };
    for (let i = 0; i < perPoint; i++) {
      const ix = (p.x - 0.5) * 0.24 - head.x * 0.5 + n();
      const iy = (p.y - 0.5) * 0.12 + n();
      out.push({
        f: [ix, iy, head.x + n() / 3, head.y + n() / 3, (p.x - 0.5) * 0.6 + n() * 5, (0.5 - p.y) * 0.4 + n() * 5],
        x: p.x,
        y: p.y,
        point,
      });
    }
  });
  return out;
}

describe('linear solver', () => {
  it('solves a small system and rejects singular ones', () => {
    const x = solve(
      [
        [2, 1],
        [1, 3],
      ],
      [5, 10],
    )!;
    expect(x[0]).toBeCloseTo(1);
    expect(x[1]).toBeCloseTo(3);
    expect(
      solve(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });
});

describe('gaze model', () => {
  it('learns where the user looks from iris and head features', () => {
    const m = fitGaze(session(1))!;
    expect(isGazeModel(m)).toBe(true);
    for (const p of GAZE_POINTS) {
      const head = { x: (p.x - 0.5) * 0.04, y: (p.y - 0.5) * 0.03 };
      const g = predictGaze(m, [(p.x - 0.5) * 0.24 - head.x * 0.5, (p.y - 0.5) * 0.12, head.x, head.y, (p.x - 0.5) * 0.6, (0.5 - p.y) * 0.4]);
      expect(Math.abs(g.x - p.x)).toBeLessThan(0.05);
      expect(Math.abs(g.y - p.y)).toBeLessThan(0.05);
    }
  });

  it('reports an honest held-out error that grows with noise', () => {
    const clean = calibrateGaze(session(2, 0.004), 16 / 9);
    const noisy = calibrateGaze(session(3, 0.03), 16 / 9);
    expect(clean.ok && noisy.ok).toBe(true);
    if (!clean.ok || !noisy.ok) return;
    expect(clean.result.error).toBeLessThan(0.08);
    expect(noisy.result.error).toBeGreaterThan(clean.result.error);
  });

  it('refuses to calibrate when neither eyes nor head moved', () => {
    const still = session(4).map((s) => ({ ...s, f: [0.01, 0.02, 0.1, 0.05, 0, 0] }));
    expect(calibrateGaze(still, 16 / 9)).toEqual({ ok: false, issue: 'noMovement' });
    expect(calibrateGaze(session(5).filter((s) => s.point < 3), 16 / 9)).toEqual({ ok: false, issue: 'noFace' });
  });

  it('survives a constant feature (no NaN)', () => {
    const s = session(6).map((x) => ({ ...x, f: [...x.f.slice(0, 4), 0, 0] }));
    const m = fitGaze(s)!;
    expect(m.wx.every(Number.isFinite)).toBe(true);
    expect(isGazeModel(m)).toBe(true);
  });

  it('validates stored models', () => {
    expect(isGazeModel(null)).toBe(false);
    expect(isGazeModel({ mean: [1], std: [1], wx: [1], wy: [1] })).toBe(false);
    const m = fitGaze(session(7))!;
    expect(isGazeModel({ ...m, std: m.std.map(() => 0) })).toBe(false);
  });
});

describe('gaze features', () => {
  const face = (irisShift: number) => {
    const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    // Right eye (image left) and left eye (image right), 0.08 wide.
    lm[33] = { x: 0.36, y: 0.45 };
    lm[133] = { x: 0.44, y: 0.45 };
    lm[362] = { x: 0.56, y: 0.45 };
    lm[263] = { x: 0.64, y: 0.45 };
    lm[468] = { x: 0.4 + irisShift, y: 0.45 };
    lm[473] = { x: 0.6 + irisShift, y: 0.45 };
    return lm;
  };
  it('measures iris position in eye widths, same sign for both eyes', () => {
    const f = gazeFeatures(face(0.008), 1, { x: 0, y: 0 }, {})!;
    expect(f[0]).toBeCloseTo(0.1, 5);
    expect(f[1]).toBeCloseTo(0, 5);
  });
  it('returns null while blinking or without iris landmarks', () => {
    expect(gazeFeatures(face(0), 1, { x: 0, y: 0 }, { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 })).toBeNull();
    expect(gazeFeatures(face(0).slice(0, 468), 1, { x: 0, y: 0 }, {})).toBeNull();
  });
});
