import { describe, expect, it } from 'vitest';
import { decodeSamples, encodeSamples } from '../state/gazeData';
import { rankNormalize } from './eyePatch';
import {
  checkCalibration,
  cleanSamples,
  GAZE_FEATURES,
  GAZE_VERSION,
  gazeFeatures,
  headFrame,
  isGazeModel,
  LAMBDAS,
  MOTION_FEATURES,
  PATCH_FEATURES,
  predictGaze,
  trainGaze,
  type GazeSample,
} from './gaze';
import { GazeTracker, JUMP_HOLD_MS, JUMP_RADIUS } from './gazeTracker';
import { cholesky, choleskySolve, ridgeSolve } from './linalg';
import type { Vec2 } from './types';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

describe('linear algebra', () => {
  it('solves symmetric positive-definite systems', () => {
    const a = new Float64Array([4, 2, 2, 3]);
    expect(cholesky(a, 2)).toBe(true);
    const b = new Float64Array([10, 8]);
    choleskySolve(a, 2, b);
    expect(b[0]).toBeCloseTo(1.75);
    expect(b[1]).toBeCloseTo(1.5);
    expect(cholesky(new Float64Array([1, 2, 2, 1]), 2)).toBe(false);
  });
  it('ridge never shrinks the bias', () => {
    // A = XᵀX for X = [[1, 1], [1, -1]], b = Xᵀy for y = [3, 1].
    const sol = ridgeSolve(new Float64Array([2, 0, 0, 2]), 2, 1e6, [new Float64Array([4, 2])])!;
    expect(sol[0][0]).toBeCloseTo(2, 4); // mean of y survives
    expect(Math.abs(sol[0][1])).toBeLessThan(1e-4); // slope shrunk away
  });
});

describe('eye patches', () => {
  it('turns brightness into ranks, ties share a rank', () => {
    expect([...rankNormalize([10, 30, 20])]).toEqual([0, 1, 0.5]);
    expect([...rankNormalize([5, 5, 9, 1])]).toEqual([0.5, 0.5, 1, 0]);
  });
});

/** Random face landmarks around a plausible layout (only geometry matters here). */
function face(seed: number) {
  const r = rng(seed);
  const lm = Array.from({ length: 478 }, () => ({ x: 0.4 + r() * 0.2, y: 0.35 + r() * 0.3, z: (r() - 0.5) * 0.05 }));
  lm[33] = { x: 0.42, y: 0.45, z: 0 };
  lm[263] = { x: 0.58, y: 0.45, z: 0 };
  lm[10] = { x: 0.5, y: 0.3, z: -0.01 };
  return lm;
}

describe('head-aligned eye landmarks', () => {
  it('ignore moving, scaling and tilting the head in the image', () => {
    const a = face(1);
    const roll = 0.3;
    const moved = a.map((p) => {
      const x = p.x - 0.5;
      const y = p.y - 0.45;
      return {
        x: 0.55 + (x * Math.cos(roll) - y * Math.sin(roll)) * 1.4,
        y: 0.5 + (x * Math.sin(roll) + y * Math.cos(roll)) * 1.4,
        z: p.z * 1.4,
      };
    });
    const fa = headFrame(a, 1)!;
    const fb = headFrame(moved, 1)!;
    fa.points.forEach((v, i) => expect(fb.points[i]).toBeCloseTo(v, 6));
    expect(fb.angles[0]).not.toBeCloseTo(fa.angles[0], 2); // roll shows up in the angles instead
    expect(fb.scale / fa.scale).toBeCloseTo(1.4, 6);
  });

  it('builds the full feature vector, or nothing while blinking / without eye images', () => {
    const patches = new Float32Array(PATCH_FEATURES).fill(0.5);
    const f = gazeFeatures(face(2), 4 / 3, { x: 0.01, y: 0.02 }, {}, patches)!;
    expect(f).toHaveLength(GAZE_FEATURES);
    expect(f.every(Number.isFinite)).toBe(true);
    expect(gazeFeatures(face(2), 4 / 3, { x: 0, y: 0 }, { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 }, patches)).toBeNull();
    expect(gazeFeatures(face(2), 4 / 3, { x: 0, y: 0 }, {}, null)).toBeNull();
    expect(gazeFeatures(face(2).slice(0, 400), 4 / 3, { x: 0, y: 0 }, {}, patches)).toBeNull();
  });
});

/**
 * Synthetic user: 20 feature dimensions carry the gaze (mixed, noisy), the
 * other 240 are pure noise, as most pixels and landmarks are for one target.
 */
function synth(seed: number, groups: number, perGroup: number, noise = 0.3) {
  const r = rng(seed);
  const mix = Array.from({ length: 20 }, () => [gauss(r), gauss(r)]);
  const make = (x: number, y: number) => {
    const f = new Array<number>(GAZE_FEATURES);
    for (let j = 0; j < GAZE_FEATURES; j++) f[j] = gauss(r) * noise;
    for (let j = 0; j < 20; j++) f[j] += mix[j][0] * (x - 0.5) + mix[j][1] * (y - 0.5);
    return f;
  };
  const samples: GazeSample[] = [];
  for (let g = 0; g < groups; g++) {
    const x = r();
    const y = r();
    for (let i = 0; i < perGroup; i++) samples.push({ f: make(x, y), x, y, group: g + 1 });
  }
  return { samples, make };
}

describe('gaze model training', () => {
  it('learns gaze from many noisy features and reports a held-out error', () => {
    const { samples, make } = synth(1, 40, 15);
    const r = trainGaze(samples, 9 / 16)!;
    expect(r).not.toBeNull();
    expect(isGazeModel(r.model)).toBe(true);
    expect(LAMBDAS).toContain(r.model.lambda);
    expect(r.error).not.toBeNull();
    expect(r.error!).toBeLessThan(0.12);
    // New targets the model never saw.
    let err = 0;
    for (let i = 0; i < 20; i++) {
      const x = 0.1 + 0.04 * i;
      const y = 0.9 - 0.04 * i;
      const p = predictGaze(r.model, make(x, y));
      err += Math.hypot(p.x - x, (p.y - y) * (9 / 16));
    }
    expect(err / 20).toBeLessThan(0.15);
  });

  it('more training data gives a better model', () => {
    const few = trainGaze(synth(2, 9, 15).samples, 9 / 16)!;
    const many = trainGaze(synth(2, 60, 15).samples, 9 / 16)!;
    expect(many.error!).toBeLessThan(few.error!);
  });

  it('quick refit without cross-validation keeps the given strength', () => {
    const r = trainGaze(synth(3, 20, 10).samples, 9 / 16, { lambda: 10, cv: false })!;
    expect(r.model.lambda).toBe(10);
    expect(r.error).toBeNull();
  });

  it('refuses too little or malformed data', () => {
    expect(trainGaze(synth(4, 1, 10).samples, 9 / 16)).toBeNull();
    const bad = synth(5, 10, 10).samples.map((s) => ({ ...s, f: [1, 2, 3] }));
    expect(trainGaze(bad, 9 / 16)).toBeNull();
  });

  it('drops outlier frames within a target', () => {
    const { samples } = synth(6, 3, 20, 0.05);
    const polluted = samples.map((s, i) => (i % 10 === 0 ? { ...s, f: Array.from(s.f, (v) => v + 5) } : s));
    const kept = cleanSamples(polluted);
    expect(kept.length).toBeLessThan(polluted.length);
    expect(kept.some((s) => polluted.indexOf(s) % 10 === 0)).toBe(false);
  });

  it('spots a calibration where nothing moved', () => {
    const { samples } = synth(7, 9, 10);
    const still = samples.map((s) => {
      const f = Array.from(s.f);
      for (const j of MOTION_FEATURES) f[j] = 0.1;
      return { ...s, f };
    });
    expect(checkCalibration(still)).toBe('noMovement');
    expect(checkCalibration(samples.filter((s) => s.group < 4))).toBe('noFace');
    const moving = samples.map((s) => {
      const f = Array.from(s.f);
      MOTION_FEATURES.forEach((j, k) => (f[j] = (k % 2 ? s.y : s.x) * 0.1));
      return { ...s, f };
    });
    expect(checkCalibration(moving)).toBeNull();
  });

  it('rejects models from other feature versions', () => {
    const m = trainGaze(synth(8, 10, 10).samples, 9 / 16)!.model;
    expect(isGazeModel(m)).toBe(true);
    expect(isGazeModel({ ...m, version: GAZE_VERSION - 1 })).toBe(false);
    expect(isGazeModel({ ...m, mean: m.mean.slice(1) })).toBe(false);
    expect(isGazeModel(null)).toBe(false);
  });
});

describe('stored training data', () => {
  it('round-trips through compact storage', () => {
    const { samples } = synth(9, 3, 4);
    const withW = samples.map((s, i) => ({ ...s, w: i % 2 ? 0.5 : 1 }));
    const back = decodeSamples(encodeSamples(withW));
    expect(back).toHaveLength(withW.length);
    back.forEach((b, i) => {
      expect(b.x).toBeCloseTo(withW[i].x, 5);
      expect(b.group).toBe(withW[i].group);
      expect(b.w).toBe(withW[i].w);
      expect(b.f[7]).toBeCloseTo(withW[i].f[7] as number, 4);
    });
  });
  it('ignores data from another version or garbage', () => {
    expect(decodeSamples(null)).toEqual([]);
    expect(decodeSamples('{bad')).toEqual([]);
    expect(decodeSamples(JSON.stringify({ version: 2, features: GAZE_FEATURES, data: '' }))).toEqual([]);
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
    t = run(tr, t, 600, () => ({ x: 0.5, y: 0.5 }), opts, () => ({ x: 0.3, y: 0 }));
    expect(tr.pos.x).toBeGreaterThan(0.55);
    expect(tr.pos.x).toBeLessThan(0.5 + JUMP_RADIUS);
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
