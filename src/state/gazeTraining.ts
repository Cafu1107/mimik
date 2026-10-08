import { DEFAULT_LAMBDA, trainGaze, type GazeTraining } from '../engine/gaze';
import { gazeData } from './gazeData';
import { useSettings } from './settings';

/** Screen height / width, so vertical errors count in the same pixels as horizontal ones. */
export function screenAspect(): number {
  const w = window.screen?.width || 1920;
  const h = window.screen?.height || 1080;
  return h / w;
}

/**
 * Refits the eye model from all stored samples and saves it.
 * cv = true searches the regularization and measures the error on unseen
 * targets (~1 s with lots of data); cv = false is a quick refit for live training.
 */
export function retrainGaze(cv: boolean): GazeTraining | null {
  const s = useSettings.getState();
  const r = trainGaze(gazeData.all(), screenAspect(), cv ? {} : { lambda: s.gazeModel?.lambda ?? DEFAULT_LAMBDA, cv: false });
  if (r) s.set({ gazeModel: r.model, gazeError: r.error ?? s.gazeError });
  return r;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let pendingCv = false;

/** Debounced retrain, so a burst of new samples triggers one fit. */
export function scheduleRetrain(delayMs: number, cv = false): void {
  pendingCv ||= cv;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const doCv = pendingCv;
    pendingCv = false;
    retrainGaze(doCv);
  }, delayMs);
}
