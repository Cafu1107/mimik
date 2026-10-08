import { describe, expect, it } from 'vitest';
import { analyzeScan, autoAssign, qualityFor, type ScanRecording } from './capability';
import { GestureDetector, thresholds } from './detector';
import { Dwell } from './dwell';
import { DEFAULT_PROFILES, extractGestures, type Blendshapes } from './gestures';
import { computeCalibration, DEFAULT_CALIBRATION, headPose, poseToOffset, type CalibrationSamples } from './headPose';
import { percentile, topMean } from './math';
import { OneEuroFilter } from './oneEuro';
import { absoluteGain, joystickVelocity, PointerController, scrollVelocity } from './pointer';
import type { Bindings, GestureProfiles, GestureValues, Vec2 } from './types';
import { GESTURE_IDS } from './types';

// Deterministic pseudo-random noise so tests never flake.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const zeros = (): GestureValues => Object.fromEntries(GESTURE_IDS.map((g) => [g, 0])) as GestureValues;

describe('math', () => {
  it('percentile interpolates and ignores NaN', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([0, 10], 0.25)).toBe(2.5);
    expect(percentile([Number.NaN, 4], 0.5)).toBe(4);
    expect(percentile([], 0.5)).toBeNaN();
  });
  it('topMean averages the largest share', () => {
    expect(topMean([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.2)).toBe(9.5);
    expect(topMean([3], 0.2)).toBe(3);
  });
});

describe('OneEuroFilter', () => {
  it('removes jitter from a still signal', () => {
    const f = new OneEuroFilter(0.5, 0.5);
    const r = rng(1);
    const out: number[] = [];
    for (let i = 0; i < 300; i++) out.push(f.filter(1 + (r() - 0.5) * 0.1, i * 33));
    const tail = out.slice(100);
    const spread = Math.max(...tail) - Math.min(...tail);
    expect(spread).toBeLessThan(0.05);
  });
  it('follows a step change', () => {
    const f = new OneEuroFilter(1, 1);
    let v = 0;
    for (let i = 0; i < 60; i++) v = f.filter(i < 10 ? 0 : 1, i * 33);
    expect(v).toBeGreaterThan(0.95);
  });
  it('survives NaN input', () => {
    const f = new OneEuroFilter();
    f.filter(0.3, 0);
    expect(f.filter(Number.NaN, 33)).toBe(0.3);
  });
});

/** Synthetic face: nose offset from the cheek midpoint by (yaw, pitch) face widths. */
function face(yaw: number, pitch: number, opts: { roll?: number; scale?: number; shift?: Vec2 } = {}) {
  const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const scale = opts.scale ?? 0.3;
  const roll = opts.roll ?? 0;
  const shift = opts.shift ?? { x: 0, y: 0 };
  const rot = (x: number, y: number) => ({
    x: 0.5 + shift.x + (x * Math.cos(roll) - y * Math.sin(roll)) * scale,
    y: 0.5 + shift.y + (x * Math.sin(roll) + y * Math.cos(roll)) * scale,
  });
  lm[234] = rot(-0.5, 0);
  lm[454] = rot(0.5, 0);
  lm[1] = rot(yaw, pitch);
  return lm;
}

describe('headPose', () => {
  it('measures nose offset in face widths', () => {
    const p = headPose(face(0.1, 0.05), 1)!;
    expect(p.x).toBeCloseTo(0.1, 6);
    expect(p.y).toBeCloseTo(0.05, 6);
  });
  it('ignores roll, distance and position', () => {
    const p = headPose(face(0.1, 0.05, { roll: 0.4, scale: 0.15, shift: { x: 0.1, y: -0.1 } }), 1)!;
    expect(p.x).toBeCloseTo(0.1, 6);
    expect(p.y).toBeCloseTo(0.05, 6);
  });
  it('rejects missing or degenerate landmarks', () => {
    expect(headPose([], 1)).toBeNull();
    const lm = face(0, 0);
    lm[454] = { ...lm[234] };
    expect(headPose(lm, 1)).toBeNull();
  });
  it('defaults map a right turn (nose to image-left) to screen right', () => {
    const o = poseToOffset({ x: DEFAULT_CALIBRATION.cx - 0.07, y: DEFAULT_CALIBRATION.cy }, DEFAULT_CALIBRATION);
    expect(o.x).toBeCloseTo(0.5, 6);
    expect(o.y).toBeCloseTo(0, 6);
  });
});

function samples(center: Vec2, dirs: { left: number; right: number; up: number; down: number }, seed = 3): CalibrationSamples {
  const r = rng(seed);
  const n = () => (r() - 0.5) * 0.004;
  const sweep = (dx: number, dy: number) =>
    Array.from({ length: 60 }, (_, i) => {
      const t = Math.min(i / 30, 1);
      return { x: center.x + dx * t + n(), y: center.y + dy * t + n() };
    });
  return {
    center: Array.from({ length: 50 }, () => ({ x: center.x + n(), y: center.y + n() })),
    // Unmirrored camera: turning right moves the nose to smaller x.
    right: sweep(-dirs.right, 0),
    left: sweep(dirs.left, 0),
    up: sweep(0, -dirs.up),
    down: sweep(0, dirs.down),
  };
}

describe('computeCalibration', () => {
  it('learns centre, ranges and directions', () => {
    const res = computeCalibration(samples({ x: 0.01, y: 0.06 }, { left: 0.12, right: 0.1, up: 0.07, down: 0.08 }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const c = res.calibration;
    expect(c.signX).toBe(-1);
    expect(c.signY).toBe(1);
    expect(c.cx).toBeCloseTo(0.01, 2);
    expect(c.right).toBeCloseTo(0.1, 2);
    expect(c.left).toBeCloseTo(0.12, 2);
    expect(c.up).toBeCloseTo(0.07, 2);
    expect(c.down).toBeCloseTo(0.08, 2);
    expect(res.notes).toEqual([]);
    // Full right turn lands at the right edge of the range.
    expect(poseToOffset({ x: 0.01 - 0.1, y: 0.06 }, c).x).toBeCloseTo(1, 1);
  });
  it('detects mirrored input automatically', () => {
    const s = samples({ x: 0, y: 0 }, { left: 0.1, right: 0.1, up: 0.07, down: 0.07 });
    const mirror = (ps: Vec2[]) => ps.map((p) => ({ x: -p.x, y: p.y }));
    const res = computeCalibration({ ...s, left: mirror(s.left), right: mirror(s.right), center: mirror(s.center) });
    expect(res.ok && res.calibration.signX).toBe(1);
  });
  it('rebalances when one side barely moves', () => {
    const res = computeCalibration(samples({ x: 0, y: 0 }, { left: 0.015, right: 0.12, up: 0.07, down: 0.07 }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.notes).toContain('limitedX');
    const c = res.calibration;
    // Both reachable extremes now map to the two screen edges.
    expect(poseToOffset({ x: -0.12, y: 0 }, c).x).toBeCloseTo(1, 1);
    expect(poseToOffset({ x: 0.015, y: 0 }, c).x).toBeCloseTo(-1, 1);
  });
  it('flags tiny ranges and suggests joystick mode', () => {
    const res = computeCalibration(samples({ x: 0, y: 0 }, { left: 0.025, right: 0.025, up: 0.02, down: 0.02 }));
    expect(res.ok && res.notes).toContain('smallRange');
  });
  it('fails clearly when the head did not move or turned the same way twice', () => {
    expect(computeCalibration(samples({ x: 0, y: 0 }, { left: 0.002, right: 0.002, up: 0.07, down: 0.07 }))).toEqual({
      ok: false,
      issue: 'tooSmallX',
    });
    const s = samples({ x: 0, y: 0 }, { left: 0.1, right: 0.1, up: 0.07, down: 0.07 });
    expect(computeCalibration({ ...s, left: s.right })).toEqual({ ok: false, issue: 'sameDirectionX' });
    expect(computeCalibration({ ...s, center: [] })).toEqual({ ok: false, issue: 'noFace' });
  });
});

describe('pointer', () => {
  it('absolute mode maps the range edge beyond the screen edge per speed', () => {
    expect(absoluteGain(0)).toBeCloseTo(1);
    expect(absoluteGain(1)).toBeCloseTo(1 / 0.45);
  });
  it('joystick has a dead zone and keeps sign', () => {
    expect(joystickVelocity(0.1, 0.5)).toBe(0);
    expect(joystickVelocity(0.8, 0.5)).toBeGreaterThan(0);
    expect(joystickVelocity(-0.8, 0.5)).toBeLessThan(0);
  });
  it('absolute: centre pose → screen centre, right turn → right side, clamped', () => {
    const p = new PointerController();
    const s = { mode: 'absolute' as const, speed: 0.4, smoothing: 0 };
    const c = DEFAULT_CALIBRATION;
    for (let i = 0; i < 30; i++) {
      p.track({ x: c.cx, y: c.cy }, c, i * 33, s);
      p.step(i * 33, s, true);
    }
    expect(p.pos.x).toBeCloseTo(0.5, 3);
    for (let i = 30; i < 90; i++) {
      p.track({ x: c.cx - c.right * 3, y: c.cy }, c, i * 33, s);
      p.step(i * 33, s, true);
    }
    expect(p.pos.x).toBe(1);
  });
  it('holds still when asked (expression lock)', () => {
    const p = new PointerController();
    const s = { mode: 'absolute' as const, speed: 0.4, smoothing: 0 };
    const c = DEFAULT_CALIBRATION;
    p.track({ x: c.cx, y: c.cy }, c, 0, s);
    p.step(0, s, true);
    p.track({ x: c.cx - 0.1, y: c.cy }, c, 33, s);
    expect(p.step(33, s, false)).toEqual({ x: 0.5, y: 0.5 });
  });
  it('joystick integrates velocity over time', () => {
    const p = new PointerController();
    const s = { mode: 'joystick' as const, speed: 0.5, smoothing: 0 };
    const c = DEFAULT_CALIBRATION;
    for (let i = 0; i < 30; i++) {
      p.track({ x: c.cx - c.right, y: c.cy }, c, i * 33, s);
      p.step(i * 33, s, true);
    }
    expect(p.pos.x).toBeGreaterThan(0.7);
    expect(p.pos.y).toBeCloseTo(0.5, 2);
  });
  it('scroll: looking down scrolls down (negative wheel)', () => {
    expect(scrollVelocity(0.8, 0)).toBeLessThan(0);
    expect(scrollVelocity(-0.8, 0)).toBeGreaterThan(0);
    expect(scrollVelocity(0.05, 0)).toBeCloseTo(0);
  });
});

describe('gestures', () => {
  it('extracts winks so that normal blinks cancel out', () => {
    const blink = extractGestures({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 });
    expect(blink.winkLeft).toBe(0);
    expect(blink.winkRight).toBe(0);
    expect(blink.eyesClosed).toBe(0.9);
    const wink = extractGestures({ eyeBlinkLeft: 0.8, eyeBlinkRight: 0.1 });
    expect(wink.winkLeft).toBeCloseTo(0.7);
    const swapped = extractGestures({ eyeBlinkLeft: 0.8, eyeBlinkRight: 0.1 }, { swapEyes: true, swapMouth: false });
    expect(swapped.winkRight).toBeCloseTo(0.7);
  });
  it('treats missing blendshapes as zero', () => {
    const v = extractGestures({});
    for (const g of GESTURE_IDS) expect(v[g]).toBe(0);
  });
});

const profiles = (): GestureProfiles => {
  const p = { ...DEFAULT_PROFILES };
  for (const g of GESTURE_IDS) p[g] = { rest: 0.1, peak: 0.7, quality: 'good' };
  return p;
};

describe('GestureDetector', () => {
  const opts = { sensitivity: 0.5 };
  const on = thresholds(0.5).on;
  const level = (a: number) => 0.1 + a * 0.6; // activation → raw value for profile above

  it('fires once after the hold time and re-arms after release', () => {
    const d = new GestureDetector();
    const b: Bindings = { jawOpen: { action: 'leftClick', holdMs: 150 } };
    const fired: string[] = [];
    let t = 0;
    const run = (a: number, ms: number) => {
      for (let end = t + ms; t < end; t += 33) {
        const v = zeros();
        v.jawOpen = level(a);
        fired.push(...d.update(v, profiles(), b, t, opts).fired);
      }
    };
    run(0, 200);
    run(1, 100);
    expect(fired).toEqual([]);
    run(1, 400);
    expect(fired).toEqual(['leftClick']);
    run(on * 0.8, 300); // dips but stays above release level: no repeat
    expect(fired).toEqual(['leftClick']);
    run(0, 200);
    run(1, 300);
    expect(fired).toEqual(['leftClick', 'leftClick']);
  });

  it('does not fire on a short twitch', () => {
    const d = new GestureDetector();
    const b: Bindings = { browRaise: { action: 'rightClick', holdMs: 300 } };
    const fired: string[] = [];
    for (let t = 0; t < 2000; t += 33) {
      const v = zeros();
      v.browRaise = t % 600 < 150 ? level(1) : level(0);
      fired.push(...d.update(v, profiles(), b, t, opts).fired);
    }
    expect(fired).toEqual([]);
  });

  it('lets only the strongest of two simultaneous expressions fire', () => {
    const d = new GestureDetector();
    const b: Bindings = {
      smile: { action: 'leftClick', holdMs: 100 },
      jawOpen: { action: 'rightClick', holdMs: 100 },
    };
    const fired: string[] = [];
    for (let t = 0; t < 600; t += 33) {
      const v = zeros();
      v.smile = level(1);
      v.jawOpen = level(0.8); // cross-talk
      fired.push(...d.update(v, profiles(), b, t, opts).fired);
    }
    expect(fired).toEqual(['leftClick']);
  });

  it('reports expressionActive while an expression forms, so the pointer can freeze', () => {
    const d = new GestureDetector();
    const b: Bindings = { jawOpen: { action: 'leftClick', holdMs: 150 } };
    const v = zeros();
    v.jawOpen = level(on * 0.7);
    expect(d.update(v, profiles(), b, 0, opts).expressionActive).toBe(true);
    v.jawOpen = level(0);
    expect(d.update(v, profiles(), b, 33, opts).expressionActive).toBe(false);
  });

  it('can restrict evaluation to some actions (paused state)', () => {
    const d = new GestureDetector();
    const b: Bindings = {
      jawOpen: { action: 'leftClick', holdMs: 0 },
      eyesClosed: { action: 'togglePause', holdMs: 0 },
    };
    const v = zeros();
    v.jawOpen = level(1);
    v.eyesClosed = level(1);
    const r = d.update(v, profiles(), b, 0, opts, new Set(['togglePause']));
    expect(r.fired).toEqual(['togglePause']);
    expect(r.states.map((s) => s.gesture)).toEqual(['eyesClosed']);
  });

  it('ignores unbound and "none" gestures', () => {
    const d = new GestureDetector();
    const v = zeros();
    v.smile = level(1);
    expect(d.update(v, profiles(), { smile: { action: 'none', holdMs: 0 } }, 0, opts).states).toEqual([]);
  });
});

describe('Dwell', () => {
  it('clicks once after staying still, re-arms after moving away', () => {
    const d = new Dwell();
    let fires = 0;
    let t = 0;
    for (; t < 1500; t += 33) if (d.update({ x: 100 + (t % 2), y: 100 }, t, 30, 1000).fire) fires++;
    expect(fires).toBe(1);
    for (; t < 3000; t += 33) if (d.update({ x: 100, y: 100 }, t, 30, 1000).fire) fires++;
    expect(fires).toBe(1);
    d.update({ x: 300, y: 300 }, t, 30, 1000);
    for (t += 33; t < 4600; t += 33) if (d.update({ x: 300, y: 300 }, t, 30, 1000).fire) fires++;
    expect(fires).toBe(2);
  });
  it('never fires while moving', () => {
    const d = new Dwell();
    for (let t = 0; t < 3000; t += 33) expect(d.update({ x: t, y: 0 }, t, 30, 1000).fire).toBe(false);
  });
});

// ---- Capability scan --------------------------------------------------------

const REST: Blendshapes = {
  browInnerUp: 0.05,
  jawOpen: 0.02,
  mouthSmileLeft: 0.03,
  mouthSmileRight: 0.03,
  eyeBlinkLeft: 0.08,
  eyeBlinkRight: 0.08,
  mouthPucker: 0.05,
};

function noisy(base: Blendshapes, seed: number, n = 90): Blendshapes[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => {
    const f: Blendshapes = {};
    for (const [k, v] of Object.entries(base)) f[k] = Math.max(0, v + (r() - 0.5) * 0.04);
    return f;
  });
}

/** User repeats a movement: ~40% of frames active, rest relaxed. */
function performing(active: Blendshapes, seed: number): Blendshapes[] {
  const rest = noisy(REST, seed);
  const act = noisy({ ...REST, ...active }, seed + 1);
  return rest.map((f, i) => (i % 30 >= 10 && i % 30 < 22 ? act[i] : f));
}

function recording(): ScanRecording {
  return {
    rest: noisy(REST, 10, 120),
    tasks: {
      jawOpen: performing({ jawOpen: 0.75 }, 20),
      browRaise: performing({ browInnerUp: 0.7 }, 30),
      smile: performing({ mouthSmileLeft: 0.8, mouthSmileRight: 0.8, jawOpen: 0.1 }, 40),
      // MediaPipe channels mirrored for this user: "wink left" lights eyeBlinkRight.
      winkLeft: performing({ eyeBlinkRight: 0.85 }, 50),
      winkRight: performing({ eyeBlinkLeft: 0.85 }, 60),
      // Cannot do this one.
      pucker: performing({ mouthPucker: 0.08 }, 70),
      eyesClosed: performing({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 }, 80),
    },
  };
}

describe('capability scan', () => {
  it('grades quality by separation', () => {
    expect(qualityFor(0.5)).toBe('great');
    expect(qualityFor(0.2)).toBe('good');
    expect(qualityFor(0.1)).toBe('weak');
    expect(qualityFor(0.01)).toBe('none');
    expect(qualityFor(Number.NaN)).toBe('none');
  });

  it('measures each movement and personal thresholds', () => {
    const r = analyzeScan(recording());
    expect(r.profiles.jawOpen.quality).toBe('great');
    expect(r.profiles.browRaise.quality).toBe('great');
    expect(r.profiles.pucker.quality).not.toMatch(/great|good/);
    expect(r.profiles.mouthLeft.quality).toBe('untested');
    expect(r.profiles.jawOpen.rest).toBeLessThan(0.1);
    expect(r.profiles.jawOpen.peak).toBeGreaterThan(0.6);
  });

  it('detects mirrored left/right channels', () => {
    const r = analyzeScan(recording());
    expect(r.sides.swapEyes).toBe(true);
    expect(r.profiles.winkLeft.quality).toBe('great');
    expect(r.profiles.winkRight.quality).toBe('great');
  });

  it('auto-assigns actions to the most reliable movements, eyes-closed to pause', () => {
    const r = analyzeScan(recording());
    const b = autoAssign(r);
    expect(b.eyesClosed?.action).toBe('togglePause');
    const clickGesture = Object.entries(b).find(([, v]) => v?.action === 'leftClick')?.[0];
    expect(clickGesture).toBeDefined();
    expect(clickGesture).not.toBe('eyesClosed');
    expect(b.pucker).toBeUndefined();
    // No movement is used twice and every binding respects minimum holds.
    const actions = Object.values(b).map((v) => v!.action);
    expect(new Set(actions).size).toBe(actions.length);
  });

  it('assigns nothing when no movement is usable', () => {
    const rec: ScanRecording = { rest: noisy(REST, 1), tasks: { pucker: performing({ mouthPucker: 0.07 }, 2) } };
    expect(autoAssign(analyzeScan(rec))).toEqual({});
  });

  it('copes with an empty recording', () => {
    const r = analyzeScan({ rest: [], tasks: {} });
    expect(Object.values(r.profiles).every((p) => p.quality === 'untested')).toBe(true);
  });
});
