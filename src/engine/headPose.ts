import type { HeadCalibration, Vec2 } from './types';
import { clamp, median, percentile } from './math';

// MediaPipe Face Mesh indices.
const NOSE_TIP = 1;
const CHEEK_A = 234; // user's right cheek edge (left side of an unmirrored frame)
const CHEEK_B = 454; // user's left cheek edge

interface Point {
  x: number;
  y: number;
}

/**
 * Head rotation from face landmarks, expressed as the nose tip's offset from
 * the cheek midpoint in face-width units. Measured in the face's own frame, so
 * leaning sideways (roll) or moving closer/further does not move the pointer.
 *
 * `aspect` is frameWidth / frameHeight (landmarks are normalized per axis).
 * Returns null when the landmarks are degenerate.
 */
export function headPose(landmarks: ArrayLike<Point>, aspect: number): Vec2 | null {
  if (landmarks.length <= CHEEK_B) return null;
  const n = landmarks[NOSE_TIP];
  const a = landmarks[CHEEK_A];
  const b = landmarks[CHEEK_B];
  const ux = (b.x - a.x) * aspect;
  const uy = b.y - a.y;
  const w = Math.hypot(ux, uy);
  if (!(w > 1e-4)) return null;
  const ex = ux / w;
  const ey = uy / w;
  const dx = (n.x - (a.x + b.x) / 2) * aspect;
  const dy = n.y - (a.y + b.y) / 2;
  // Project onto the face axes: e = cheek-to-cheek, perpendicular = (-ey, ex).
  return { x: (dx * ex + dy * ey) / w, y: (-dx * ey + dy * ex) / w };
}

/**
 * Defaults before calibration. In an unmirrored camera frame, turning the head
 * to the user's right moves the nose toward smaller x (signX = -1), and
 * looking up moves it toward smaller y (signY = 1 keeps "up" = screen up).
 */
export const DEFAULT_CALIBRATION: HeadCalibration = {
  cx: 0,
  cy: 0.05,
  left: 0.14,
  right: 0.14,
  up: 0.09,
  down: 0.09,
  signX: -1,
  signY: 1,
};

/** Pose → offset where ±1 is the edge of the user's comfortable range. Not clamped. */
export function poseToOffset(pose: Vec2, cal: HeadCalibration): Vec2 {
  const dx = cal.signX * (pose.x - cal.cx);
  const dy = cal.signY * (pose.y - cal.cy);
  return {
    x: dx >= 0 ? dx / cal.right : dx / cal.left,
    y: dy >= 0 ? dy / cal.down : dy / cal.up,
  };
}

export interface CalibrationSamples {
  center: Vec2[];
  right: Vec2[];
  left: Vec2[];
  up: Vec2[];
  down: Vec2[];
}

export type CalibrationIssue =
  | 'noFace'
  | 'tooSmallX'
  | 'tooSmallY'
  | 'sameDirectionX'
  | 'sameDirectionY';

export type CalibrationNote = 'limitedX' | 'limitedY' | 'smallRange';

export type CalibrationResult =
  | { ok: true; calibration: HeadCalibration; notes: CalibrationNote[] }
  | { ok: false; issue: CalibrationIssue };

/** Smallest usable movement per direction (pose units ≈ fraction of face width). */
export const MIN_RANGE = 0.012;
/** Below this the user is probably better served by joystick mode. */
export const SMALL_RANGE = 0.035;
/** If one side reaches less than this share of the other, rebalance around the midpoint. */
const ASYMMETRY = 0.35;

interface Extreme {
  magnitude: number;
  sign: number;
}

function extreme(values: number[], center: number): Extreme {
  const offsets = values.map((v) => v - center);
  const magnitude = percentile(offsets.map(Math.abs), 0.9);
  if (!Number.isFinite(magnitude) || magnitude === 0) return { magnitude: 0, sign: 0 };
  // Direction = sign of the typical offset among the larger movements.
  const big = offsets.filter((o) => Math.abs(o) >= magnitude * 0.5);
  return { magnitude, sign: Math.sign(median(big)) };
}

function axis(
  negSamples: number[],
  posSamples: number[],
  center: number,
): { neg: number; pos: number; sign: 1 | -1; center: number; limited: boolean } | 'tooSmall' | 'same' {
  const n = extreme(negSamples, center);
  const p = extreme(posSamples, center);
  if (n.magnitude < MIN_RANGE && p.magnitude < MIN_RANGE) return 'tooSmall';
  let sign: 1 | -1;
  if (p.magnitude >= MIN_RANGE && n.magnitude >= MIN_RANGE) {
    if (p.sign === n.sign) return 'same';
    sign = p.sign >= 0 ? 1 : -1;
  } else if (p.magnitude >= MIN_RANGE) {
    sign = p.sign >= 0 ? 1 : -1;
  } else {
    sign = n.sign >= 0 ? -1 : 1;
  }
  let neg = Math.max(n.magnitude, MIN_RANGE);
  let pos = Math.max(p.magnitude, MIN_RANGE);
  let c = center;
  let limited = false;
  if (Math.min(neg, pos) < ASYMMETRY * Math.max(neg, pos)) {
    // One side barely moves: centre the mapping on the reachable span instead,
    // so the whole screen stays reachable without straining the weak side.
    const lo = -neg;
    const hi = pos;
    const mid = (lo + hi) / 2;
    c = center + sign * mid;
    neg = pos = (hi - lo) / 2;
    limited = true;
  }
  return { neg, pos, sign, center: c, limited };
}

export function computeCalibration(s: CalibrationSamples): CalibrationResult {
  if (s.center.length < 5) return { ok: false, issue: 'noFace' };
  const cx = median(s.center.map((p) => p.x));
  const cy = median(s.center.map((p) => p.y));
  const xa = axis(
    s.left.map((p) => p.x),
    s.right.map((p) => p.x),
    cx,
  );
  if (xa === 'tooSmall') return { ok: false, issue: 'tooSmallX' };
  if (xa === 'same') return { ok: false, issue: 'sameDirectionX' };
  const ya = axis(
    s.up.map((p) => p.y),
    s.down.map((p) => p.y),
    cy,
  );
  if (ya === 'tooSmall') return { ok: false, issue: 'tooSmallY' };
  if (ya === 'same') return { ok: false, issue: 'sameDirectionY' };

  const notes: CalibrationNote[] = [];
  if (xa.limited) notes.push('limitedX');
  if (ya.limited) notes.push('limitedY');
  if (Math.min(xa.neg, xa.pos, ya.neg, ya.pos) < SMALL_RANGE) notes.push('smallRange');
  return {
    ok: true,
    notes,
    calibration: {
      cx: xa.center,
      cy: ya.center,
      left: xa.neg,
      right: xa.pos,
      up: ya.neg,
      down: ya.pos,
      signX: xa.sign,
      signY: ya.sign,
    },
  };
}

/** Moves the centre to the current pose, keeping the measured ranges. */
export function recenter(cal: HeadCalibration, pose: Vec2): HeadCalibration {
  return { ...cal, cx: pose.x, cy: pose.y };
}

/** Clamp helper used by the pointer in absolute mode. */
export function offsetToScreen(offset: number, gain: number): number {
  return 0.5 + 0.5 * clamp(offset * gain, -1, 1);
}
