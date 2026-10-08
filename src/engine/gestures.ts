import { clamp } from './math';
import type { GestureId, GestureProfile, GestureProfiles, GestureValues } from './types';
import { GESTURE_IDS } from './types';

/** MediaPipe blendshape scores by category name (0..1). */
export type Blendshapes = Record<string, number>;

/** Blendshape names Mimik reads; the scan stores only these. */
export const USED_BLENDSHAPES = [
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'browDownLeft',
  'browDownRight',
  'jawOpen',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthPucker',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'mouthLeft',
  'mouthRight',
] as const;

/**
 * Which side MediaPipe calls "left" is not guaranteed to match the user's
 * left, so the capability scan detects it and stores these flags.
 */
export interface SideMap {
  swapEyes: boolean;
  swapMouth: boolean;
}

export const NO_SWAP: SideMap = { swapEyes: false, swapMouth: false };

const avg = (a: number, b: number) => (a + b) / 2;

export function extractGestures(bs: Blendshapes, sides: SideMap = NO_SWAP): GestureValues {
  const g = (k: string) => bs[k] ?? 0;
  const blinkL = sides.swapEyes ? g('eyeBlinkRight') : g('eyeBlinkLeft');
  const blinkR = sides.swapEyes ? g('eyeBlinkLeft') : g('eyeBlinkRight');
  const mouthL = sides.swapMouth ? g('mouthRight') : g('mouthLeft');
  const mouthR = sides.swapMouth ? g('mouthLeft') : g('mouthRight');
  return {
    browRaise: Math.max(g('browInnerUp'), avg(g('browOuterUpLeft'), g('browOuterUpRight'))),
    jawOpen: g('jawOpen'),
    smile: avg(g('mouthSmileLeft'), g('mouthSmileRight')),
    pucker: g('mouthPucker'),
    browDown: avg(g('browDownLeft'), g('browDownRight')),
    // A wink is one eye closed while the other stays open; normal blinks cancel out.
    winkLeft: clamp(blinkL - blinkR, 0, 1),
    winkRight: clamp(blinkR - blinkL, 0, 1),
    mouthLeft: mouthL,
    mouthRight: mouthR,
    eyesClosed: Math.min(blinkL, blinkR),
  };
}

/** Untested defaults: conservative so nothing fires by accident before a scan. */
export const DEFAULT_PROFILES: GestureProfiles = Object.fromEntries(
  GESTURE_IDS.map((id) => [id, { rest: 0.15, peak: 0.75, quality: 'untested' } satisfies GestureProfile]),
) as GestureProfiles;

/** Normalized activation: 0 = resting, 1 = the user's typical deliberate peak. */
export function activation(value: number, p: GestureProfile): number {
  const span = Math.max(p.peak - p.rest, 0.02);
  return clamp((value - p.rest) / span, 0, 1.5);
}

/**
 * Some movements happen involuntarily (blinking). They are only safe for
 * actions that need a long hold.
 */
export const MIN_HOLD_MS: Partial<Record<GestureId, number>> = {
  eyesClosed: 800,
};
