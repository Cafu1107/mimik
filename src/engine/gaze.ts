import type { Blendshapes } from './gestures';
import { ridgeSolve } from './linalg';
import { median } from './math';
import type { Vec2 } from './types';

/*
 * Webcam eye tracking, v3.
 *
 * Lessons from two open-source trackers:
 *  - EyeTrax (MIT): use many eye landmarks, expressed in a head-aligned 3D
 *    frame and scaled by the eye distance, plus head angles; standardize and
 *    fit ridge regression.
 *  - WebGazer (Papoutsaki et al., IJCAI 2016): add the eye images themselves
 *    (10×6 grey patches, histogram-equalized) and keep learning from the
 *    user's clicks.
 * A single iris point, as in earlier versions, is far too noisy: the iris
 * travels only a few camera pixels across a whole screen. Dozens of
 * measurements average that noise out.
 */

export const GAZE_VERSION = 3;

// Eye contours (MediaPipe Face Mesh), the person's right then left eye.
const RIGHT_EYE = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const LEFT_EYE = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249];
const IRISES = [468, 469, 470, 471, 472, 473, 474, 475, 476, 477];
const POINTS = [...RIGHT_EYE, ...LEFT_EYE, ...IRISES];
export const EYE_CONTOURS = { right: RIGHT_EYE, left: LEFT_EYE };

const LOOK_KEYS = [
  'eyeLookInLeft',
  'eyeLookOutLeft',
  'eyeLookUpLeft',
  'eyeLookDownLeft',
  'eyeLookInRight',
  'eyeLookOutRight',
  'eyeLookUpRight',
  'eyeLookDownRight',
];

export const PATCH_W = 10;
export const PATCH_H = 6;
export const PATCH_FEATURES = 2 * PATCH_W * PATCH_H;

/** 42 points × xyz, 3 head angles, head pose x/y, face scale, 8 eye-look scores, 2 eye patches. */
export const GAZE_FEATURES = POINTS.length * 3 + 3 + 2 + 1 + LOOK_KEYS.length + PATCH_FEATURES;

/** Feature indices that move when the eyes or head move (used to detect "nothing moved"). */
const IRIS_RIGHT = POINTS.indexOf(468) * 3;
const IRIS_LEFT = POINTS.indexOf(473) * 3;
const HEAD_POSE = POINTS.length * 3 + 3;
export const MOTION_FEATURES = [IRIS_RIGHT, IRIS_RIGHT + 1, IRIS_LEFT, IRIS_LEFT + 1, HEAD_POSE, HEAD_POSE + 1];

/** Blink level above which the eyes cannot be measured. */
export const BLINK_LIMIT = 0.42;

interface P3 {
  x: number;
  y: number;
  z: number;
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Average blink level of both eyes (0 open … 1 closed). */
export function blinkLevel(bs: Blendshapes): number {
  return ((bs.eyeBlinkLeft ?? 0) + (bs.eyeBlinkRight ?? 0)) / 2;
}

/**
 * Eye landmarks in a head-aligned frame: origin between the eye corners,
 * x along the eyes, y towards the forehead, scaled by the eye distance. Moving
 * or tilting the head leaves these unchanged; only the eyes (and lids) move them.
 */
export function headFrame(lm: ArrayLike<P3>, aspect: number): { points: number[]; angles: V3; scale: number } | null {
  if (lm.length < 478) return null;
  const p = (i: number): V3 => [lm[i].x * aspect, lm[i].y, (lm[i].z ?? 0) * aspect];
  const a = p(33);
  const b = p(263);
  const top = p(10);
  const d = len(sub(b, a));
  if (!(d > 1e-6)) return null;
  const c = scale([a[0] + b[0], a[1] + b[1], a[2] + b[2]], 0.5);
  const xa = scale(sub(b, a), 1 / d);
  const y0 = sub(top, c);
  const yOrth = sub(y0, scale(xa, dot(y0, xa)));
  const yl = len(yOrth);
  if (!(yl > 1e-6)) return null;
  const ya = scale(yOrth, 1 / yl);
  const za = cross(xa, ya);
  const points: number[] = [];
  for (const i of POINTS) {
    const v = sub(p(i), c);
    points.push(dot(v, xa) / d, dot(v, ya) / d, dot(v, za) / d);
  }
  // Rotation of the head frame relative to the camera, as three angles.
  const angles: V3 = [Math.atan2(xa[1], xa[0]), Math.atan2(-xa[2], Math.hypot(ya[2], za[2])), Math.atan2(ya[2], za[2])];
  return { points, angles, scale: d };
}

/**
 * Gaze features for one frame, or null when the eyes cannot be measured
 * (no face, eyes closed, or no eye images).
 */
export function gazeFeatures(
  lm: ArrayLike<P3>,
  aspect: number,
  headPose: Vec2,
  bs: Blendshapes,
  patches: ArrayLike<number> | null,
): number[] | null {
  if (!patches || patches.length !== PATCH_FEATURES || blinkLevel(bs) > BLINK_LIMIT) return null;
  const h = headFrame(lm, aspect);
  if (!h) return null;
  const f = h.points;
  f.push(h.angles[0], h.angles[1], h.angles[2], headPose.x, headPose.y, h.scale);
  for (const k of LOOK_KEYS) f.push(bs[k] ?? 0);
  for (let i = 0; i < patches.length; i++) f.push(patches[i]);
  return f;
}

/* ------------------------------------------------------------------ model */

export interface GazeModel {
  version: typeof GAZE_VERSION;
  mean: number[];
  std: number[];
  /** Weights on [1, standardized features] for screen x and y. */
  wx: number[];
  wy: number[];
  lambda: number;
}

export interface GazeSample {
  f: ArrayLike<number>;
  /** Target in normalized screen space (0..1). */
  x: number;
  y: number;
  /** Samples taken while looking at the same target share a group. */
  group: number;
  /** Sample weight (default 1). Implicit samples count less. */
  w?: number;
}

const STD_FLOOR = 1e-3;
const Z_LIMIT = 4;
export const LAMBDAS = [1, 10, 100, 1000, 10000];
export const DEFAULT_LAMBDA = 100;

const zc = (z: number) => (z > Z_LIMIT ? Z_LIMIT : z < -Z_LIMIT ? -Z_LIMIT : z);

function stats(samples: GazeSample[]): { mean: Float64Array; std: Float64Array } {
  const d = GAZE_FEATURES;
  const mean = new Float64Array(d);
  const sq = new Float64Array(d);
  for (const s of samples) for (let j = 0; j < d; j++) mean[j] += s.f[j];
  for (let j = 0; j < d; j++) mean[j] /= samples.length;
  for (const s of samples) for (let j = 0; j < d; j++) sq[j] += (s.f[j] - mean[j]) ** 2;
  const std = new Float64Array(d);
  for (let j = 0; j < d; j++) std[j] = Math.max(Math.sqrt(sq[j] / samples.length), STD_FLOOR);
  return { mean, std };
}

/** Standardized rows with a leading 1 (bias). */
function rows(samples: GazeSample[], mean: Float64Array, std: Float64Array): Float64Array[] {
  const d = GAZE_FEATURES;
  return samples.map((s) => {
    const r = new Float64Array(d + 1);
    r[0] = 1;
    for (let j = 0; j < d; j++) r[j + 1] = zc((s.f[j] - mean[j]) / std[j]);
    return r;
  });
}

interface Normal {
  A: Float64Array;
  bx: Float64Array;
  by: Float64Array;
}

function accumulate(rs: Float64Array[], samples: GazeSample[], idx: number[], into?: Normal): Normal {
  const n = GAZE_FEATURES + 1;
  const out = into ?? { A: new Float64Array(n * n), bx: new Float64Array(n), by: new Float64Array(n) };
  for (const i of idx) {
    const r = rs[i];
    const w = samples[i].w ?? 1;
    for (let a = 0; a < n; a++) {
      const ra = r[a] * w;
      if (ra === 0) continue;
      out.bx[a] += ra * samples[i].x;
      out.by[a] += ra * samples[i].y;
      const row = a * n;
      for (let b = a; b < n; b++) out.A[row + b] += ra * r[b];
    }
  }
  return out;
}

function symmetric(A: Float64Array, n: number): Float64Array {
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) A[b * n + a] = A[a * n + b];
  return A;
}

function predictRow(wx: ArrayLike<number>, wy: ArrayLike<number>, r: Float64Array): Vec2 {
  let x = 0;
  let y = 0;
  for (let j = 0; j < r.length; j++) {
    x += wx[j] * r[j];
    y += wy[j] * r[j];
  }
  return { x, y };
}

export function predictGaze(m: GazeModel, f: ArrayLike<number>): Vec2 {
  let x = m.wx[0];
  let y = m.wy[0];
  for (let j = 0; j < GAZE_FEATURES; j++) {
    const z = zc((f[j] - m.mean[j]) / m.std[j]);
    x += m.wx[j + 1] * z;
    y += m.wy[j + 1] * z;
  }
  return { x, y };
}

/**
 * Within each calibration target, drops the samples furthest from the group's
 * typical feature vector (eyes still travelling, half-blinks, glances).
 */
export function cleanSamples(samples: GazeSample[], dropShare = 0.2): GazeSample[] {
  const groups = new Map<number, GazeSample[]>();
  for (const s of samples) {
    const g = groups.get(s.group);
    if (g) g.push(s);
    else groups.set(s.group, [s]);
  }
  const out: GazeSample[] = [];
  for (const g of groups.values()) {
    if (g.length < 8) {
      out.push(...g);
      continue;
    }
    const med = Array.from({ length: GAZE_FEATURES }, (_, j) => median(g.map((s) => s.f[j])));
    const spread = med.map((m, j) => Math.max(median(g.map((s) => Math.abs(s.f[j] - m))), STD_FLOOR));
    const scored = g.map((s) => {
      let d = 0;
      for (let j = 0; j < GAZE_FEATURES; j++) d += Math.abs(s.f[j] - med[j]) / spread[j];
      return { s, d };
    });
    scored.sort((a, b) => a.d - b.d);
    out.push(...scored.slice(0, Math.ceil(g.length * (1 - dropShare))).map((x) => x.s));
  }
  return out;
}

export interface GazeTraining {
  model: GazeModel;
  /** Cross-validated error (median per target, in screen widths); null without enough targets. */
  error: number | null;
}

/**
 * Fits the gaze model. With `lambda` omitted, the regularization strength is
 * chosen by cross-validation over targets (groups), which also yields an
 * honest error estimate on targets the model did not see.
 *
 * @param aspect screen height / width (vertical errors count in pixels like horizontal ones)
 * @param opts.lambda fixed regularization (skips the search)
 * @param opts.cv false = quick refit without error estimate (live training)
 */
export function trainGaze(
  raw: GazeSample[],
  aspect: number,
  opts: { lambda?: number; cv?: boolean } = {},
): GazeTraining | null {
  const lambda = opts.lambda;
  const samples = raw.filter((s) => s.f.length === GAZE_FEATURES && Number.isFinite(s.x) && Number.isFinite(s.y));
  if (samples.length < 20) return null;
  const n = GAZE_FEATURES + 1;
  const { mean, std } = stats(samples);
  const rs = rows(samples, mean, std);
  const all = samples.map((_, i) => i);
  const total = accumulate(rs, samples, all);

  const groups = [...new Set(samples.map((s) => s.group))];
  let best = lambda ?? DEFAULT_LAMBDA;
  let error: number | null = null;
  if (opts.cv !== false && groups.length >= 4) {
    const k = Math.min(6, groups.length);
    const foldOf = new Map(groups.map((g, i) => [g, i % k]));
    const folds = Array.from({ length: k }, (_, fi) => all.filter((i) => foldOf.get(samples[i].group) === fi));
    const foldNormals = folds.map((idx) => accumulate(rs, samples, idx));
    const candidates = lambda === undefined ? LAMBDAS : [lambda];
    let bestErr = Infinity;
    for (const lam of candidates) {
      const errs: number[] = [];
      for (let fi = 0; fi < k; fi++) {
        const A = new Float64Array(total.A);
        const bx = new Float64Array(total.bx);
        const by = new Float64Array(total.by);
        const fn = foldNormals[fi];
        for (let i = 0; i < A.length; i++) A[i] -= fn.A[i];
        for (let i = 0; i < n; i++) {
          bx[i] -= fn.bx[i];
          by[i] -= fn.by[i];
        }
        const sol = ridgeSolve(symmetric(A, n), n, lam, [bx, by]);
        if (!sol) continue;
        // Error per held-out target: median prediction vs where the user looked.
        const byGroup = new Map<number, Vec2[]>();
        for (const i of folds[fi]) {
          const p = predictRow(sol[0], sol[1], rs[i]);
          const g = byGroup.get(samples[i].group);
          if (g) g.push(p);
          else byGroup.set(samples[i].group, [p]);
        }
        for (const [g, ps] of byGroup) {
          const s = samples.find((x) => x.group === g)!;
          const px = median(ps.map((p) => p.x));
          const py = median(ps.map((p) => p.y));
          errs.push(Math.hypot(px - s.x, (py - s.y) * aspect));
        }
      }
      const e = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : Infinity;
      if (e < bestErr) {
        bestErr = e;
        best = lam;
      }
    }
    error = Number.isFinite(bestErr) ? bestErr : null;
  }
  const sol = ridgeSolve(symmetric(total.A, n), n, best, [total.bx, total.by]);
  if (!sol) return null;
  return {
    model: { version: GAZE_VERSION, mean: [...mean], std: [...std], wx: [...sol[0]], wy: [...sol[1]], lambda: best },
    error,
  };
}

export type GazeIssue = 'noFace' | 'noMovement';

/** Spread of the motion features across targets below which nothing moved. */
const MIN_SPREAD = 0.015;

/** Checks that calibration data is usable before training. */
export function checkCalibration(samples: GazeSample[]): GazeIssue | null {
  const groups = [...new Set(samples.map((s) => s.group))];
  if (groups.length < 5) return 'noFace';
  const spread = (j: number) => {
    const v = groups.map((g) => median(samples.filter((s) => s.group === g).map((s) => s.f[j])));
    return Math.max(...v) - Math.min(...v);
  };
  // Following the dots with the eyes or with the head both work; neither moving does not.
  return MOTION_FEATURES.every((j) => spread(j) < MIN_SPREAD) ? 'noMovement' : null;
}

/** Calibration targets: a 3×3 grid, centre first, then around the edges. */
export const GAZE_POINTS: Vec2[] = [
  { x: 0.5, y: 0.5 },
  { x: 0.08, y: 0.1 },
  { x: 0.5, y: 0.1 },
  { x: 0.92, y: 0.1 },
  { x: 0.92, y: 0.5 },
  { x: 0.92, y: 0.9 },
  { x: 0.5, y: 0.9 },
  { x: 0.08, y: 0.9 },
  { x: 0.08, y: 0.5 },
];

export function isGazeModel(v: unknown): v is GazeModel {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  const nums = (a: unknown, n: number) =>
    Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && Number.isFinite(x));
  return (
    m.version === GAZE_VERSION &&
    typeof m.lambda === 'number' &&
    nums(m.mean, GAZE_FEATURES) &&
    nums(m.std, GAZE_FEATURES) &&
    nums(m.wx, GAZE_FEATURES + 1) &&
    nums(m.wy, GAZE_FEATURES + 1) &&
    (m.std as number[]).every((s) => s > 0)
  );
}
