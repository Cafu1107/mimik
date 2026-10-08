import type { Blendshapes } from './gestures';
import { median } from './math';
import type { Vec2 } from './types';

/*
 * Webcam eye tracking. Where you look depends on both the head and the eyes,
 * so the model maps a small feature vector (iris position inside the eyes,
 * eyelid opening, head pose and MediaPipe's eye-look scores) to a screen
 * position with ridge regression, trained by a 9-point calibration.
 *
 * The iris moves only a few camera pixels across a whole screen, about the
 * size of landmark jitter, so the estimate is coarse by nature. Everything
 * here is built to fail soft: floors on feature spread, clipped inputs and
 * outlier-free calibration samples. GazeTracker then turns the coarse estimate
 * into a usable pointer.
 */

// MediaPipe Face Landmarker (478 points) indices.
const RIGHT_IRIS = 468; // the person's right eye
const LEFT_IRIS = 473;
// Eye corners ordered image-left → image-right in an unmirrored frame.
const RIGHT_EYE = [33, 133] as const;
const LEFT_EYE = [362, 263] as const;
// Upper and lower lid midpoints.
const RIGHT_LIDS = [159, 145] as const;
const LEFT_LIDS = [386, 374] as const;

interface Point {
  x: number;
  y: number;
}

/** Features: iris x, iris y, head x, head y, look horizontal, look vertical, lid opening. */
export const GAZE_FEATURES = 7;

/**
 * Smallest spread a feature is assumed to have. A feature that barely moved
 * during calibration (e.g. a perfectly still head) would otherwise get a tiny
 * standard deviation, and normal movement later would explode its weight.
 */
const STD_FLOOR = [0.012, 0.012, 0.012, 0.012, 0.04, 0.04, 0.012];

/** Standardized inputs are clipped to this many standard deviations. */
const Z_LIMIT = 3.5;

/** Blink level above which iris landmarks are unreliable. */
export const BLINK_LIMIT = 0.42;

function eyeFrame(lm: ArrayLike<Point>, corners: readonly [number, number], aspect: number) {
  const a = lm[corners[0]];
  const b = lm[corners[1]];
  if (!a || !b) return null;
  const ux = (b.x - a.x) * aspect;
  const uy = b.y - a.y;
  const w = Math.hypot(ux, uy);
  if (!(w > 1e-4)) return null;
  return { cx: ((a.x + b.x) / 2) * aspect, cy: (a.y + b.y) / 2, ex: ux / w, ey: uy / w, w };
}

/** Point in the eye's frame, in eye-width units: x along the eye axis, y perpendicular (positive = down). */
function inEye(p: Point, f: NonNullable<ReturnType<typeof eyeFrame>>, aspect: number): Vec2 {
  const dx = p.x * aspect - f.cx;
  const dy = p.y - f.cy;
  return { x: (dx * f.ex + dy * f.ey) / f.w, y: (-dx * f.ey + dy * f.ex) / f.w };
}

function eye(
  lm: ArrayLike<Point>,
  iris: number,
  corners: readonly [number, number],
  lids: readonly [number, number],
  aspect: number,
): { iris: Vec2; open: number } | null {
  const f = eyeFrame(lm, corners, aspect);
  const i = lm[iris];
  const up = lm[lids[0]];
  const low = lm[lids[1]];
  if (!f || !i || !up || !low) return null;
  // The upper lid follows vertical gaze, a useful extra cue for up/down.
  return { iris: inEye(i, f, aspect), open: inEye(low, f, aspect).y - inEye(up, f, aspect).y };
}

/** Average blink level of both eyes (0 open … 1 closed). */
export function blinkLevel(bs: Blendshapes): number {
  return ((bs.eyeBlinkLeft ?? 0) + (bs.eyeBlinkRight ?? 0)) / 2;
}

/**
 * Gaze features for one frame, or null when the eyes cannot be measured
 * (landmarks missing or eyes closed).
 */
export function gazeFeatures(lm: ArrayLike<Point>, aspect: number, head: Vec2, bs: Blendshapes): number[] | null {
  if (lm.length < 478 || blinkLevel(bs) > BLINK_LIMIT) return null;
  const r = eye(lm, RIGHT_IRIS, RIGHT_EYE, RIGHT_LIDS, aspect);
  const l = eye(lm, LEFT_IRIS, LEFT_EYE, LEFT_LIDS, aspect);
  if (!r || !l) return null;
  const g = (k: string) => bs[k] ?? 0;
  const lookH = (g('eyeLookInLeft') + g('eyeLookOutRight') - g('eyeLookOutLeft') - g('eyeLookInRight')) / 2;
  const lookV = (g('eyeLookUpLeft') + g('eyeLookUpRight') - g('eyeLookDownLeft') - g('eyeLookDownRight')) / 2;
  return [
    (r.iris.x + l.iris.x) / 2,
    (r.iris.y + l.iris.y) / 2,
    head.x,
    head.y,
    lookH,
    lookV,
    (r.open + l.open) / 2,
  ];
}

export interface GazeModel {
  /** Feature means and standard deviations used to standardize inputs. */
  mean: number[];
  std: number[];
  /** Weights for screen x and y: [bias, w1 … wN] on standardized features. */
  wx: number[];
  wy: number[];
}

export interface GazeSample {
  f: number[];
  /** Target in normalized screen space (0..1). */
  x: number;
  y: number;
  /** Calibration point the sample belongs to. */
  point: number;
}

/** Solves A·x = b (n×n) with partial pivoting; null when singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = m[r][c] / m[c][c];
      for (let k2 = c; k2 <= n; k2++) m[r][k2] -= k * m[c][k2];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

const zClip = (z: number) => (z > Z_LIMIT ? Z_LIMIT : z < -Z_LIMIT ? -Z_LIMIT : z);

/** Ridge regression on standardized features. `lambda` is relative to the sample count. */
export function fitGaze(samples: GazeSample[], lambda = 0.05): GazeModel | null {
  if (samples.length < GAZE_FEATURES + 2) return null;
  const n = GAZE_FEATURES;
  const mean = Array.from({ length: n }, (_, j) => samples.reduce((s, x) => s + x.f[j], 0) / samples.length);
  const std = mean.map((m, j) => {
    const v = samples.reduce((s, x) => s + (x.f[j] - m) ** 2, 0) / samples.length;
    return Math.max(Math.sqrt(v), STD_FLOOR[j] ?? 0.01);
  });
  const rows = samples.map((s) => [1, ...s.f.map((v, j) => zClip((v - mean[j]) / std[j]))]);
  const d = n + 1;
  const XtX = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  const XtTx = new Array<number>(d).fill(0); // Xᵀ · target x
  const XtTy = new Array<number>(d).fill(0); // Xᵀ · target y
  rows.forEach((r, i) => {
    for (let a = 0; a < d; a++) {
      XtTx[a] += r[a] * samples[i].x;
      XtTy[a] += r[a] * samples[i].y;
      for (let b = 0; b < d; b++) XtX[a][b] += r[a] * r[b];
    }
  });
  const ridge = lambda * samples.length;
  for (let a = 1; a < d; a++) XtX[a][a] += ridge; // never shrink the bias
  const wx = solve(XtX, XtTx);
  const wy = solve(XtX, XtTy);
  if (!wx || !wy) return null;
  return { mean, std, wx, wy };
}

export function predictGaze(model: GazeModel, f: number[]): Vec2 {
  let x = model.wx[0];
  let y = model.wy[0];
  for (let j = 0; j < f.length; j++) {
    const z = zClip((f[j] - model.mean[j]) / model.std[j]);
    x += model.wx[j + 1] * z;
    y += model.wy[j + 1] * z;
  }
  return { x, y };
}

/**
 * Drops samples taken while the eyes were still travelling, half-blinking or
 * glancing away: anything far from the point's own median on any feature.
 * Always keeps the closest half of each point's samples.
 */
export function cleanSamples(samples: GazeSample[]): GazeSample[] {
  const out: GazeSample[] = [];
  for (const p of new Set(samples.map((s) => s.point))) {
    const own = samples.filter((s) => s.point === p);
    const med = Array.from({ length: GAZE_FEATURES }, (_, j) => median(own.map((s) => s.f[j])));
    const scale = med.map((m, j) =>
      Math.max(1.4826 * median(own.map((s) => Math.abs(s.f[j] - m))), (STD_FLOOR[j] ?? 0.01) / 3),
    );
    const scored = own.map((s) => ({ s, d: Math.max(...s.f.map((v, j) => Math.abs(v - med[j]) / scale[j])) }));
    scored.sort((a, b) => a.d - b.d);
    const keep = Math.max(Math.ceil(own.length / 2), scored.filter((x) => x.d <= 3).length);
    for (const x of scored.slice(0, keep)) out.push(x.s);
  }
  return out;
}

export type GazeIssue = 'noFace' | 'noMovement';

export interface GazeCalibration {
  model: GazeModel;
  /** Leave-one-point-out error, as a share of the screen width (honest accuracy estimate). */
  error: number;
}

/** Spread of a feature across calibration points below which nothing moved. */
const MIN_SPREAD = 0.02;

/**
 * Fits the model and estimates real accuracy by predicting each calibration
 * point from a model trained on the others.
 */
export function calibrateGaze(
  raw: GazeSample[],
  aspect: number,
): { ok: true; result: GazeCalibration } | { ok: false; issue: GazeIssue } {
  const samples = cleanSamples(raw);
  const points = [...new Set(samples.map((s) => s.point))];
  if (points.length < 5) return { ok: false, issue: 'noFace' };
  const med = (p: number, j: number) => median(samples.filter((s) => s.point === p).map((s) => s.f[j]));
  const spread = (j: number) => {
    const v = points.map((p) => med(p, j));
    return Math.max(...v) - Math.min(...v);
  };
  // Following the dots with the eyes or with the head both work; neither moving does not.
  if ([0, 1, 2, 3].every((j) => spread(j) < MIN_SPREAD)) return { ok: false, issue: 'noMovement' };
  const model = fitGaze(samples);
  if (!model) return { ok: false, issue: 'noFace' };
  let total = 0;
  for (const p of points) {
    const others = fitGaze(samples.filter((s) => s.point !== p));
    const own = samples.filter((s) => s.point === p);
    if (!others || own.length === 0) continue;
    const f = Array.from({ length: GAZE_FEATURES }, (_, j) => median(own.map((s) => s.f[j])));
    const g = predictGaze(others, f);
    // Error in screen-width units (vertical scaled by the screen's aspect ratio).
    total += Math.hypot(g.x - own[0].x, (g.y - own[0].y) / aspect);
  }
  return { ok: true, result: { model, error: total / points.length } };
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
  const nums = (a: unknown, len: number) =>
    Array.isArray(a) && a.length === len && a.every((x) => typeof x === 'number' && Number.isFinite(x));
  return (
    nums(m.mean, GAZE_FEATURES) &&
    nums(m.std, GAZE_FEATURES) &&
    nums(m.wx, GAZE_FEATURES + 1) &&
    nums(m.wy, GAZE_FEATURES + 1) &&
    (m.std as number[]).every((s) => s > 0)
  );
}
