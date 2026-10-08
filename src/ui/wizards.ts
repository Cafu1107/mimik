import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeScan, autoAssign, type ScanRecording, type ScanResult } from '../engine/capability';
import type { Frame } from '../engine/controller';
import { checkCalibration, cleanSamples, GAZE_POINTS, type GazeIssue, type GazeSample } from '../engine/gaze';
import { gazeData } from '../state/gazeData';
import { retrainGaze } from '../state/gazeTraining';
import { extractGestures, USED_BLENDSHAPES, type Blendshapes } from '../engine/gestures';
import { computeCalibration, type CalibrationResult, type CalibrationSamples } from '../engine/headPose';
import type { Bindings, GestureId, Vec2 } from '../engine/types';
import { GESTURE_IDS } from '../engine/types';
import { native } from '../native/bridge';
import { setRuntime, useRuntime } from '../state/runtime';
import { useSettings } from '../state/settings';
import { useFrame } from './hooks';

/* ---------------- Head range calibration ---------------- */

export type CalStep = keyof CalibrationSamples;

export const CAL_STEPS: { id: CalStep; ms: number }[] = [
  { id: 'center', ms: 2600 },
  { id: 'right', ms: 2800 },
  { id: 'left', ms: 2800 },
  { id: 'up', ms: 2600 },
  { id: 'down', ms: 2600 },
];
/** Ignore the first moments of each step while the user reacts to the prompt. */
const CAL_SETTLE_MS = 500;

export interface CalibrationWizard {
  running: boolean;
  step: CalStep | null;
  result: CalibrationResult | null;
  progress: React.RefObject<HTMLElement | null>;
  start: () => void;
  cancel: () => void;
}

export function useCalibrationWizard(): CalibrationWizard {
  const [running, setRunning] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [result, setResult] = useState<CalibrationResult | null>(null);
  const progress = useRef<HTMLElement | null>(null);
  const live = useRef({ running: false, idx: 0, stepStart: 0, samples: emptySamples() });

  const finish = useCallback(() => {
    const r = computeCalibration(live.current.samples);
    live.current.running = false;
    setRunning(false);
    setResult(r);
    setRuntime({ busy: null });
    if (r.ok) useSettings.getState().set({ calibration: r.calibration, calibrated: true });
  }, []);

  useFrame((f: Frame) => {
    const l = live.current;
    if (!l.running) return;
    if (l.stepStart === 0) l.stepStart = f.t;
    const step = CAL_STEPS[l.idx];
    const elapsed = f.t - l.stepStart;
    if (f.pose && elapsed >= CAL_SETTLE_MS) l.samples[step.id].push({ ...f.pose } as Vec2);
    if (progress.current) progress.current.style.transform = `scaleX(${Math.min(elapsed / step.ms, 1)})`;
    if (elapsed >= step.ms) {
      if (l.idx + 1 >= CAL_STEPS.length) finish();
      else {
        l.idx += 1;
        l.stepStart = f.t;
        setStepIdx(l.idx);
      }
    }
  });

  const start = useCallback(() => {
    const rt = useRuntime.getState();
    if (rt.control !== 'off' || rt.busy || rt.camera !== 'ready') return;
    live.current = { running: true, idx: 0, stepStart: 0, samples: emptySamples() };
    setStepIdx(0);
    setResult(null);
    setRunning(true);
    setRuntime({ busy: 'calibration' });
  }, []);

  const cancel = useCallback(() => {
    if (!live.current.running) return;
    live.current.running = false;
    setRunning(false);
    setRuntime({ busy: null });
  }, []);

  // Leaving the view mid-way must never leave the app "busy".
  useEffect(() => () => cancelIfRunning(live.current, 'calibration'), []);

  return { running, step: running ? CAL_STEPS[stepIdx].id : null, result, progress, start, cancel };
}

function emptySamples(): CalibrationSamples {
  return { center: [], right: [], left: [], up: [], down: [] };
}

function cancelIfRunning(l: { running: boolean }, kind: 'calibration' | 'scan') {
  if (l.running) {
    l.running = false;
    if (useRuntime.getState().busy === kind) setRuntime({ busy: null });
  }
}

/* ---------------- Capability scan ---------------- */

export type ScanStep = { kind: 'rest'; ms: number } | { kind: 'gesture'; gesture: GestureId; prepMs: number; ms: number };

export const SCAN_STEPS: ScanStep[] = [
  { kind: 'rest', ms: 4000 },
  ...GESTURE_IDS.map((gesture): ScanStep => ({ kind: 'gesture', gesture, prepMs: 1300, ms: 3800 })),
];

export interface ScanWizard {
  running: boolean;
  step: ScanStep | null;
  /** True during the short "get ready" part of a gesture step. */
  preparing: boolean;
  index: number;
  result: ScanResult | null;
  suggestion: Bindings | null;
  progress: React.RefObject<HTMLElement | null>;
  level: React.RefObject<HTMLElement | null>;
  start: () => void;
  skip: () => void;
  cancel: () => void;
}

function pick(bs: Blendshapes): Blendshapes {
  const out: Blendshapes = {};
  for (const k of USED_BLENDSHAPES) out[k] = bs[k] ?? 0;
  return out;
}

/** Live feedback while scanning. Left/right are combined because sides are only known afterwards. */
function scanLevel(bs: Blendshapes, g: GestureId): number {
  const v = extractGestures(bs);
  if (g === 'winkLeft' || g === 'winkRight') return Math.max(v.winkLeft, v.winkRight);
  if (g === 'mouthLeft' || g === 'mouthRight') return Math.max(v.mouthLeft, v.mouthRight);
  return v[g];
}

export function useScanWizard(): ScanWizard {
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const [preparing, setPreparing] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [suggestion, setSuggestion] = useState<Bindings | null>(null);
  const progress = useRef<HTMLElement | null>(null);
  const level = useRef<HTMLElement | null>(null);
  const live = useRef({
    running: false,
    idx: 0,
    stepStart: 0,
    preparing: false,
    rec: { rest: [], tasks: {} } as ScanRecording,
  });

  const finish = useCallback(() => {
    const l = live.current;
    l.running = false;
    const r = analyzeScan(l.rec);
    const s = autoAssign(r);
    setRunning(false);
    setResult(r);
    setSuggestion(s);
    setRuntime({ busy: null });
    // Measurements are always worth keeping; the mapping is applied on request.
    useSettings.getState().set({ profiles: r.profiles, sides: r.sides, scanned: true });
  }, []);

  const advance = useCallback(
    (t: number) => {
      const l = live.current;
      if (l.idx + 1 >= SCAN_STEPS.length) {
        finish();
        return;
      }
      l.idx += 1;
      l.stepStart = t;
      setIndex(l.idx);
    },
    [finish],
  );

  useFrame((f: Frame) => {
    const l = live.current;
    if (!l.running) return;
    if (l.stepStart === 0) l.stepStart = f.t;
    const step = SCAN_STEPS[l.idx];
    const elapsed = f.t - l.stepStart;
    const prep = step.kind === 'gesture' ? step.prepMs : 0;
    const isPrep = elapsed < prep;
    if (isPrep !== l.preparing) {
      l.preparing = isPrep;
      setPreparing(isPrep);
    }
    if (f.blendshapes && !isPrep) {
      if (step.kind === 'rest') l.rec.rest.push(pick(f.blendshapes));
      else (l.rec.tasks[step.gesture] ??= []).push(pick(f.blendshapes));
    }
    if (progress.current) {
      const p = isPrep ? 0 : (elapsed - prep) / step.ms;
      progress.current.style.transform = `scaleX(${Math.min(Math.max(p, 0), 1)})`;
    }
    if (level.current) {
      const v = step.kind === 'gesture' && f.blendshapes ? scanLevel(f.blendshapes, step.gesture) : 0;
      level.current.style.transform = `scaleX(${Math.min(v, 1).toFixed(3)})`;
    }
    if (elapsed >= prep + step.ms) advance(f.t);
  });

  const start = useCallback(() => {
    const rt = useRuntime.getState();
    if (rt.control !== 'off' || rt.busy || rt.camera !== 'ready') return;
    live.current = { running: true, idx: 0, stepStart: 0, preparing: false, rec: { rest: [], tasks: {} } };
    setIndex(0);
    setResult(null);
    setSuggestion(null);
    setPreparing(false);
    setRunning(true);
    setRuntime({ busy: 'scan' });
  }, []);

  const skip = useCallback(() => {
    const l = live.current;
    if (!l.running) return;
    const step = SCAN_STEPS[l.idx];
    if (step.kind === 'gesture') delete l.rec.tasks[step.gesture];
    advance(performance.now());
  }, [advance]);

  const cancel = useCallback(() => {
    if (!live.current.running) return;
    live.current.running = false;
    setRunning(false);
    setRuntime({ busy: null });
  }, []);

  useEffect(() => () => cancelIfRunning(live.current, 'scan'), []);

  return {
    running,
    step: running ? SCAN_STEPS[index] : null,
    preparing,
    index,
    result,
    suggestion,
    progress,
    level,
    start,
    skip,
    cancel,
  };
}

/* ---------------- Eye calibration ---------------- */

/** Time for the eyes to reach and settle on a new dot before samples count. */
export const GAZE_MOVE_MS = 1000;
export const GAZE_COLLECT_MS = 1500;

export type GazeOutcome = { ok: true; error: number | null } | { ok: false; issue: GazeIssue };

export interface GazeWizard {
  running: boolean;
  index: number;
  collecting: boolean;
  result: GazeOutcome | null;
  /** True while the model is being fitted after the last dot. */
  computing: boolean;
  start: () => void;
  cancel: () => void;
}

/**
 * Nine dots across the full screen; the user looks at each. The window goes
 * fullscreen on the primary monitor so dot positions equal pointer positions.
 */
export function useGazeWizard(): GazeWizard {
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const [collecting, setCollecting] = useState(false);
  const [result, setResult] = useState<GazeOutcome | null>(null);
  const [computing, setComputing] = useState(false);
  const live = useRef({
    running: false,
    idx: 0,
    pointStart: 0,
    collecting: false,
    samples: [] as GazeSample[],
    groups: [] as number[],
  });

  const stop = useCallback(() => {
    live.current.running = false;
    setRunning(false);
    setCollecting(false);
    void native.fullscreen(false)?.catch(() => {});
    if (useRuntime.getState().busy === 'gaze') setRuntime({ busy: null });
  }, []);

  const finish = useCallback(() => {
    const samples = live.current.samples;
    stop();
    const issue = checkCalibration(samples);
    if (issue) {
      setResult({ ok: false, issue });
      return;
    }
    // A fresh calibration starts the training data over (new seat, new light).
    setComputing(true);
    window.setTimeout(() => {
      gazeData.reset(cleanSamples(samples));
      const r = retrainGaze(true);
      setComputing(false);
      setResult(r ? { ok: true, error: r.error } : { ok: false, issue: 'noFace' });
    }, 30);
  }, [stop]);

  useFrame((f: Frame) => {
    const l = live.current;
    if (!l.running) return;
    if (l.pointStart === 0) l.pointStart = f.t;
    const elapsed = f.t - l.pointStart;
    const now = elapsed >= GAZE_MOVE_MS;
    if (now !== l.collecting) {
      l.collecting = now;
      setCollecting(now);
    }
    if (now && f.gazeFeatures) {
      const p = GAZE_POINTS[l.idx];
      l.samples.push({ f: f.gazeFeatures, x: p.x, y: p.y, group: l.groups[l.idx] });
    }
    if (elapsed >= GAZE_MOVE_MS + GAZE_COLLECT_MS) {
      if (l.idx + 1 >= GAZE_POINTS.length) finish();
      else {
        l.idx += 1;
        l.pointStart = f.t;
        l.collecting = false;
        setCollecting(false);
        setIndex(l.idx);
      }
    }
  });

  const start = useCallback(() => {
    const rt = useRuntime.getState();
    if (rt.control !== 'off' || rt.busy || rt.camera !== 'ready') return;
    live.current = {
      running: true,
      idx: 0,
      pointStart: 0,
      collecting: false,
      samples: [],
      groups: GAZE_POINTS.map(() => gazeData.newGroup()),
    };
    setIndex(0);
    setResult(null);
    setCollecting(false);
    setRunning(true);
    setRuntime({ busy: 'gaze' });
    void native.fullscreen(true)?.catch(() => {});
  }, []);

  const cancel = useCallback(() => {
    if (live.current.running) stop();
  }, [stop]);

  useEffect(
    () => () => {
      if (live.current.running) {
        live.current.running = false;
        void native.fullscreen(false)?.catch(() => {});
        if (useRuntime.getState().busy === 'gaze') setRuntime({ busy: null });
      }
    },
    [],
  );

  return { running, index, collecting, result, computing, start, cancel };
}
