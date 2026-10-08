import { describe, expect, it } from 'vitest';
import {
  calibrateGaze,
  cleanSamples,
  fitGaze,
  GAZE_FEATURES,
  GAZE_POINTS,
  gazeFeatures,
  isGazeModel,
  predictGaze,
  solve,
  type GazeSample,
} from './gaze';
import { GazeTracker, JUMP_HOLD_MS, JUMP_RADIUS } from './gazeTracker';
import type { Vec2 } from './types';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Feature vector a synthetic person produces when looking at p with head pose `head`. */
function features(p: Vec2, head: Vec2, n: () => number): number[] {
  return [
    (p.x - 0.5) * 0.24 - head.x * 0.5 + n(),
    (p.y - 0.5) * 0.12 + n(),
    head.x + n() / 3,
    head.y + n() / 3,
    (p.x - 0.5) * 0.6 + n() * 5,
    (0.5 - p.y) * 0.4 + n() * 5,
    0.32 - (p.y - 0.5) * 0.06 + n(),
  ];
}

/** Eyes do most of the work, the head helps a little, with landmark noise. */
function session(seed: number, noise = 0.006, perPoint = 30, stillHead = false): GazeSample[] {
  const r = rng(seed);
  const n = () => (r() - 0.5) * 2 * noise;
  const out: GazeSample[] = [];
  GAZE_POINTS.forEach((p, point) => {
    const head = stillHead ? { x: 0, y: 0 } : { x: (p.x - 0.5) * 0.04, y: (p.y - 0.5) * 0.03 };
    for (let i = 0; i < perPoint; i++) out.push({ f: features(p, head, n), x: p.x, y: p.y, point });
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
  it('learns where the user looks from eye and head features', () => {
    const m = fitGaze(session(1))!;
    expect(isGazeModel(m)).toBe(true);
    for (const p of GAZE_POINTS) {
      const head = { x: (p.x - 0.5) * 0.04, y: (p.y - 0.5) * 0.03 };
      const g = predictGaze(m, features(p, head, () => 0));
      expect(Math.abs(g.x - p.x)).toBeLessThan(0.06);
      expect(Math.abs(g.y - p.y)).toBeLessThan(0.06);
    }
  });

  it('stays sane when the head moves later although it was still during calibration', () => {
    const m = fitGaze(session(2, 0.006, 30, true))!;
    // Looking at the centre but with the head turned well past anything seen in calibration.
    const g = predictGaze(m, features({ x: 0.5, y: 0.5 }, { x: 0.15, y: 0.1 }, () => 0));
    expect(g.x).toBeGreaterThan(-0.6);
    expect(g.x).toBeLessThan(1.6);
    expect(g.y).toBeGreaterThan(-0.6);
    expect(g.y).toBeLessThan(1.6);
  });

  it('reports an honest held-out error that grows with noise', () => {
    const clean = calibrateGaze(session(3, 0.004), 16 / 9);
    const noisy = calibrateGaze(session(4, 0.03), 16 / 9);
    expect(clean.ok && noisy.ok).toBe(true);
    if (!clean.ok || !noisy.ok) return;
    expect(clean.result.error).toBeLessThan(0.08);
    expect(noisy.result.error).toBeGreaterThan(clean.result.error);
  });

  it('removes glances and half-blinks from calibration samples', () => {
    const s = session(5);
    const polluted = s.map((x, i) => (i % 10 === 0 ? { ...x, f: x.f.map((v) => v + 0.3) } : x));
    const kept = cleanSamples(polluted);
    expect(kept.length).toBeLessThan(polluted.length);
    expect(kept.some((x) => polluted.indexOf(x) % 10 === 0)).toBe(false);
    const a = calibrateGaze(polluted, 16 / 9);
    const b = calibrateGaze(s, 16 / 9);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.result.error).toBeLessThan(b.result.error * 1.5 + 0.01);
  });

  it('refuses to calibrate when neither eyes nor head moved', () => {
    const still = session(6).map((s) => ({ ...s, f: [0.01, 0.02, 0.1, 0.05, 0, 0, 0.3] }));
    expect(calibrateGaze(still, 16 / 9)).toEqual({ ok: false, issue: 'noMovement' });
    expect(calibrateGaze(session(7).filter((s) => s.point < 3), 16 / 9)).toEqual({ ok: false, issue: 'noFace' });
  });

  it('survives a constant feature (no NaN)', () => {
    const s = session(8).map((x) => ({ ...x, f: [...x.f.slice(0, 4), 0, 0, 0.3] }));
    const m = fitGaze(s)!;
    expect(m.wx.every(Number.isFinite)).toBe(true);
    expect(isGazeModel(m)).toBe(true);
  });

  it('validates stored models (older 6-feature models must be recalibrated)', () => {
    expect(isGazeModel(null)).toBe(false);
    const m = fitGaze(session(9))!;
    expect(m.mean).toHaveLength(GAZE_FEATURES);
    expect(isGazeModel({ ...m, std: m.std.map(() => 0) })).toBe(false);
    expect(isGazeModel({ mean: m.mean.slice(1), std: m.std.slice(1), wx: m.wx.slice(1), wy: m.wy.slice(1) })).toBe(false);
  });
});

describe('gaze features', () => {
  const face = (irisShift: number, lidGap = 0.024) => {
    const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    // Right eye (image left) and left eye (image right), 0.08 wide.
    lm[33] = { x: 0.36, y: 0.45 };
    lm[133] = { x: 0.44, y: 0.45 };
    lm[362] = { x: 0.56, y: 0.45 };
    lm[263] = { x: 0.64, y: 0.45 };
    lm[468] = { x: 0.4 + irisShift, y: 0.45 };
    lm[473] = { x: 0.6 + irisShift, y: 0.45 };
    lm[159] = { x: 0.4, y: 0.45 - lidGap / 2 };
    lm[145] = { x: 0.4, y: 0.45 + lidGap / 2 };
    lm[386] = { x: 0.6, y: 0.45 - lidGap / 2 };
    lm[374] = { x: 0.6, y: 0.45 + lidGap / 2 };
    return lm;
  };
  it('measures iris position and lid opening in eye widths', () => {
    const f = gazeFeatures(face(0.008), 1, { x: 0, y: 0 }, {})!;
    expect(f).toHaveLength(GAZE_FEATURES);
    expect(f[0]).toBeCloseTo(0.1, 5);
    expect(f[1]).toBeCloseTo(0, 5);
    expect(f[6]).toBeCloseTo(0.3, 5);
  });
  it('returns null while blinking or without iris landmarks', () => {
    expect(gazeFeatures(face(0), 1, { x: 0, y: 0 }, { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 })).toBeNull();
    expect(gazeFeatures(face(0).slice(0, 468), 1, { x: 0, y: 0 }, {})).toBeNull();
  });
});

describe('GazeTracker', () => {
  const still = { x: 0, y: 0 };
  const run = (
    tr: GazeTracker,
    from: number,
    ms: number,
    gaze: (t: number) => Vec2 | null,
    opts = { fine: false, speed: 0.5, aspect: 9 / 16 },
    head: (t: number) => Vec2 = () => still,
  ) => {
    let t = from;
    for (; t < from + ms; t += 33) tr.update(gaze(t), head(t), t, opts, true);
    return t;
  };

  it('holds still while the eyes fixate, despite estimate jitter', () => {
    const tr = new GazeTracker();
    const r = rng(1);
    let t = run(tr, 0, 600, () => ({ x: 0.3, y: 0.4 }));
    const start = { ...tr.pos };
    let maxMove = 0;
    for (const end = t + 2000; t < end; t += 33) {
      tr.update({ x: 0.3 + (r() - 0.5) * 0.08, y: 0.4 + (r() - 0.5) * 0.08 }, still, t, { fine: false, speed: 0.5, aspect: 9 / 16 }, true);
      maxMove = Math.max(maxMove, Math.hypot(tr.pos.x - start.x, tr.pos.y - start.y));
    }
    expect(maxMove).toBeLessThan(0.04);
  });

  it('jumps to a new target when the gaze clearly moved there', () => {
    const tr = new GazeTracker();
    let t = run(tr, 0, 600, () => ({ x: 0.2, y: 0.5 }));
    t = run(tr, t, 900, () => ({ x: 0.8, y: 0.5 }));
    expect(tr.pos.x).toBeGreaterThan(0.7);
  });

  it('ignores a brief glance', () => {
    const tr = new GazeTracker();
    let t = run(tr, 0, 600, () => ({ x: 0.2, y: 0.5 }));
    t = run(tr, t, 120, () => ({ x: 0.9, y: 0.5 }));
    run(tr, t, 600, () => ({ x: 0.2, y: 0.5 }));
    expect(tr.pos.x).toBeLessThan(0.3);
  });

  it('fine mode: the head places the pointer precisely around the gaze target', () => {
    const tr = new GazeTracker();
    const opts = { fine: true, speed: 0.5, aspect: 9 / 16 };
    let t = run(tr, 0, 600, () => ({ x: 0.5, y: 0.5 }), opts);
    expect(tr.pos.x).toBeCloseTo(0.5, 2);
    // Head turns a little to the right while the eyes stay on the same area.
    t = run(tr, t, 600, () => ({ x: 0.5, y: 0.5 }), opts, () => ({ x: 0.3, y: 0 }));
    expect(tr.pos.x).toBeGreaterThan(0.55);
    expect(tr.pos.x).toBeLessThan(0.5 + JUMP_RADIUS);
    // Looking far away re-anchors there and forgets the head offset.
    run(tr, t, 600 + JUMP_HOLD_MS, () => ({ x: 0.1, y: 0.2 }), opts, () => ({ x: 0.3, y: 0 }));
    expect(tr.pos.x).toBeLessThan(0.2);
    expect(tr.pos.y).toBeLessThan(0.3);
  });

  it('holds when told not to move and when the gaze is lost', () => {
    const tr = new GazeTracker();
    let t = run(tr, 0, 600, () => ({ x: 0.2, y: 0.2 }));
    const held = { ...tr.pos };
    for (const end = t + 800; t < end; t += 33) tr.update({ x: 0.9, y: 0.9 }, still, t, { fine: false, speed: 0.5, aspect: 9 / 16 }, false);
    expect(tr.pos).toEqual(held);
    t = run(tr, t + 1000, 800, () => null);
    expect(tr.pos).toEqual(held);
  });
});
