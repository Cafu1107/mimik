import { activation } from './gestures';
import type { ActionId, Bindings, GestureId, GestureProfiles, GestureValues } from './types';
import { GESTURE_IDS } from './types';

export interface DetectorOptions {
  /** 0..1, higher = triggers with smaller movements. */
  sensitivity: number;
}

export interface GestureState {
  gesture: GestureId;
  action: ActionId;
  /** Normalized activation, 0 = rest, 1 = typical peak. */
  level: number;
  /** Activation needed to start charging. */
  on: number;
  /** 0..1 while the hold timer runs, 1 once fired. */
  progress: number;
  phase: 'idle' | 'charging' | 'fired';
}

export interface DetectorFrame {
  /** Actions to run this frame (at most one). */
  fired: ActionId[];
  states: GestureState[];
  /** True while a bound expression is forming: the pointer should hold still. */
  expressionActive: boolean;
}

/** Below this share of the trigger level the pointer is released again. */
const FREEZE_SHARE = 0.55;

export function thresholds(sensitivity: number): { on: number; off: number } {
  const s = Math.min(Math.max(sensitivity, 0), 1);
  const on = 0.75 - 0.4 * s; // 0.75 (strict) … 0.35 (sensitive); default 0.5 → 0.55
  return { on, off: on * 0.55 };
}

interface Runtime {
  phase: 'idle' | 'charging' | 'fired';
  since: number;
}

/**
 * Turns per-frame expression levels into discrete actions.
 *
 * - Hysteresis: start above `on`, release below `off`, so a level hovering
 *   around the threshold cannot machine-gun clicks.
 * - Hold time: the expression must be held for the binding's `holdMs`.
 * - Arbitration: when several bound expressions are up at once (a smile also
 *   lifts the cheeks, opening the mouth can raise the brows), only the one
 *   furthest above its own baseline may charge. Cross-talk cannot double-fire.
 */
export class GestureDetector {
  private rt = new Map<GestureId, Runtime>();

  reset(): void {
    this.rt.clear();
  }

  update(
    values: GestureValues,
    profiles: GestureProfiles,
    bindings: Bindings,
    tMs: number,
    opts: DetectorOptions,
    /** When set, only bindings with these actions are evaluated (used while paused). */
    only?: ReadonlySet<ActionId>,
  ): DetectorFrame {
    const { on, off } = thresholds(opts.sensitivity);
    const bound: { g: GestureId; action: ActionId; holdMs: number; level: number }[] = [];
    for (const g of GESTURE_IDS) {
      const b = bindings[g];
      if (!b || b.action === 'none') continue;
      if (only && !only.has(b.action)) continue;
      bound.push({ g, action: b.action, holdMs: b.holdMs, level: activation(values[g], profiles[g]) });
    }

    // Pick the single strongest engaged expression.
    let winner: GestureId | null = null;
    let best = -Infinity;
    for (const b of bound) {
      const r = this.rt.get(b.g);
      const engaged = b.level >= on || (r?.phase === 'charging' && b.level >= off);
      if (engaged && b.level > best) {
        best = b.level;
        winner = b.g;
      }
    }

    const fired: ActionId[] = [];
    const states: GestureState[] = [];
    let expressionActive = false;
    for (const b of bound) {
      let r = this.rt.get(b.g);
      if (!r) {
        r = { phase: 'idle', since: tMs };
        this.rt.set(b.g, r);
      }
      if (r.phase === 'fired') {
        if (b.level < off) r.phase = 'idle';
      } else if (b.g === winner) {
        if (r.phase === 'idle') {
          r.phase = 'charging';
          r.since = tMs;
        }
        if (tMs - r.since >= b.holdMs && fired.length === 0) {
          r.phase = 'fired';
          fired.push(b.action);
        }
      } else if (r.phase === 'charging') {
        r.phase = 'idle';
      }
      if (b.level >= on * FREEZE_SHARE || r.phase !== 'idle') expressionActive = true;
      const progress =
        r.phase === 'fired' ? 1 : r.phase === 'charging' ? Math.min((tMs - r.since) / Math.max(b.holdMs, 1), 1) : 0;
      states.push({ gesture: b.g, action: b.action, level: b.level, on, progress, phase: r.phase });
    }
    // Forget bindings that were removed.
    for (const g of this.rt.keys()) if (!bound.some((b) => b.g === g)) this.rt.delete(g);
    return { fired, states, expressionActive };
  }
}
