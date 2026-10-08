import { activation, DEFAULT_PROFILES, extractGestures, MIN_HOLD_MS, type Blendshapes, type SideMap } from './gestures';
import { percentile, topMean } from './math';
import type { ActionId, Bindings, GestureId, GestureProfiles, Quality } from './types';
import { GESTURE_IDS } from './types';

/**
 * Capability scan: the user relaxes, then tries each movement a couple of
 * times. From that we learn, per person, which movements they can make
 * reliably, how strong each one is, and which ones bleed into each other.
 */
export interface ScanRecording {
  rest: Blendshapes[];
  tasks: Partial<Record<GestureId, Blendshapes[]>>;
}

export interface Conflict {
  /** Movement the user was asked to make … */
  doing: GestureId;
  /** … also lifted this one to this share of its own peak. */
  alsoMoves: GestureId;
  level: number;
}

export interface ScanResult {
  profiles: GestureProfiles;
  /** Separation between rest and deliberate peak, per tested movement. */
  scores: Partial<Record<GestureId, number>>;
  conflicts: Conflict[];
  sides: SideMap;
}

/** Share of frames treated as the "peak" while the user repeats a movement. */
const PEAK_SHARE = 0.2;
/** Cross-talk at or above this share of a movement's peak counts as a conflict. */
export const CONFLICT_LEVEL = 0.6;
/** Pairs this entangled are never assigned together. */
const HARD_CONFLICT = 0.85;

export function qualityFor(separation: number): Quality {
  if (!Number.isFinite(separation)) return 'none';
  if (separation >= 0.3) return 'great';
  if (separation >= 0.15) return 'good';
  if (separation >= 0.07) return 'weak';
  return 'none';
}

/** Mean of the top 20% of one blendshape-derived signal across frames. */
function peakOf(frames: Blendshapes[], g: GestureId, sides: SideMap): number {
  return topMean(
    frames.map((f) => extractGestures(f, sides)[g]),
    PEAK_SHARE,
  );
}

/** Decide whether MediaPipe's left/right labels are mirrored for this camera. */
export function detectSides(rec: ScanRecording): SideMap {
  const flip = (left: GestureId, right: GestureId): boolean => {
    let votes = 0;
    const l = rec.tasks[left];
    const r = rec.tasks[right];
    // When asked for "left", the right channel moving more means the labels are swapped.
    if (l && l.length) votes += Math.sign(peakOf(l, right, { swapEyes: false, swapMouth: false }) - peakOf(l, left, { swapEyes: false, swapMouth: false }));
    if (r && r.length) votes += Math.sign(peakOf(r, left, { swapEyes: false, swapMouth: false }) - peakOf(r, right, { swapEyes: false, swapMouth: false }));
    return votes > 0;
  };
  return { swapEyes: flip('winkLeft', 'winkRight'), swapMouth: flip('mouthLeft', 'mouthRight') };
}

export function analyzeScan(rec: ScanRecording): ScanResult {
  const sides = detectSides(rec);
  const restValues = rec.rest.map((f) => extractGestures(f, sides));
  const profiles: GestureProfiles = { ...DEFAULT_PROFILES };
  const scores: Partial<Record<GestureId, number>> = {};

  for (const g of GESTURE_IDS) {
    const frames = rec.tasks[g];
    if (!frames || frames.length === 0) continue;
    const rest = restValues.length ? percentile(restValues.map((v) => v[g]), 0.95) : 0;
    const peak = peakOf(frames, g, sides);
    const sep = peak - rest;
    scores[g] = Number.isFinite(sep) ? sep : 0;
    profiles[g] = {
      rest: Number.isFinite(rest) ? rest : 0,
      peak: Number.isFinite(peak) ? Math.max(peak, rest + 0.05) : rest + 0.05,
      quality: qualityFor(sep),
    };
  }

  const conflicts: Conflict[] = [];
  for (const doing of GESTURE_IDS) {
    const frames = rec.tasks[doing];
    if (!frames || !frames.length || !isUsable(profiles[doing].quality)) continue;
    const values = frames.map((f) => extractGestures(f, sides));
    for (const other of GESTURE_IDS) {
      if (other === doing || !isUsable(profiles[other].quality)) continue;
      const level = topMean(
        values.map((v) => activation(v[other], profiles[other])),
        PEAK_SHARE,
      );
      if (level >= CONFLICT_LEVEL) conflicts.push({ doing, alsoMoves: other, level });
    }
  }
  return { profiles, scores, conflicts, sides };
}

export function isUsable(q: Quality): boolean {
  return q === 'great' || q === 'good';
}

/** Actions in the order they matter most, with the hold each one needs. */
export const ASSIGN_ORDER: { action: ActionId; holdMs: number }[] = [
  { action: 'leftClick', holdMs: 150 },
  { action: 'togglePause', holdMs: 1200 },
  { action: 'rightClick', holdMs: 300 },
  { action: 'scrollMode', holdMs: 350 },
  { action: 'dragToggle', holdMs: 400 },
  { action: 'speakBoard', holdMs: 600 },
];

/**
 * Hands out actions to the user's most reliable movements: the best movement
 * gets the most frequent action (left click), and strongly entangled pairs are
 * never both used. Involuntary movements (eyes closed) only get long holds.
 */
export function autoAssign(result: ScanResult): Bindings {
  const ranked = GESTURE_IDS.filter((g) => isUsable(result.profiles[g].quality)).sort(
    (a, b) => (result.scores[b] ?? 0) - (result.scores[a] ?? 0),
  );
  const hard = (a: GestureId, b: GestureId) =>
    result.conflicts.some(
      (c) => c.level >= HARD_CONFLICT && ((c.doing === a && c.alsoMoves === b) || (c.doing === b && c.alsoMoves === a)),
    );

  const bindings: Bindings = {};
  const used: GestureId[] = [];
  for (const { action, holdMs } of ASSIGN_ORDER) {
    // Closing both eyes is natural for "pause", so prefer it there when available.
    const pool =
      action === 'togglePause' && ranked.includes('eyesClosed')
        ? ['eyesClosed' as GestureId, ...ranked.filter((g) => g !== 'eyesClosed')]
        : ranked;
    const pick = pool.find(
      (g) => !used.includes(g) && holdMs >= (MIN_HOLD_MS[g] ?? 0) && !used.some((u) => hard(u, g)),
    );
    if (!pick) continue;
    used.push(pick);
    bindings[pick] = { action, holdMs };
  }
  return bindings;
}
