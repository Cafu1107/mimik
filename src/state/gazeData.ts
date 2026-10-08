import { GAZE_FEATURES, GAZE_VERSION, type GazeSample } from '../engine/gaze';

/**
 * The user's eye-tracking training data, kept across sessions so every
 * calibration, training click and Mimik click keeps improving the model.
 * Stored compactly as base64 Float32 in its own localStorage key.
 */

const KEY = 'mimik.gazeData.v3';
/** Oldest samples are dropped beyond this (≈1.7 MB stored). */
export const MAX_SAMPLES = 1200;
/** Floats per stored sample: features, x, y, group, weight. */
const STRIDE = GAZE_FEATURES + 4;

let samples: GazeSample[] = [];
let nextGroup = 1;
let loaded = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function encodeSamples(list: GazeSample[]): string {
  const buf = new Float32Array(list.length * STRIDE);
  list.forEach((s, i) => {
    const o = i * STRIDE;
    for (let j = 0; j < GAZE_FEATURES; j++) buf[o + j] = s.f[j];
    buf[o + GAZE_FEATURES] = s.x;
    buf[o + GAZE_FEATURES + 1] = s.y;
    buf[o + GAZE_FEATURES + 2] = s.group;
    buf[o + GAZE_FEATURES + 3] = s.w ?? 1;
  });
  return JSON.stringify({ version: GAZE_VERSION, features: GAZE_FEATURES, data: toBase64(new Uint8Array(buf.buffer)) });
}

/** Decodes stored data; anything from another feature version or malformed yields []. */
export function decodeSamples(raw: string | null): GazeSample[] {
  if (!raw) return [];
  try {
    const p = JSON.parse(raw) as { version?: number; features?: number; data?: string };
    if (p.version !== GAZE_VERSION || p.features !== GAZE_FEATURES || typeof p.data !== 'string') return [];
    const bytes = fromBase64(p.data);
    if (bytes.length % (STRIDE * 4) !== 0) return [];
    const buf = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
    const out: GazeSample[] = [];
    for (let o = 0; o < buf.length; o += STRIDE) {
      const f = buf.slice(o, o + GAZE_FEATURES);
      if (!f.every(Number.isFinite)) continue;
      out.push({
        f,
        x: buf[o + GAZE_FEATURES],
        y: buf[o + GAZE_FEATURES + 1],
        group: buf[o + GAZE_FEATURES + 2],
        w: buf[o + GAZE_FEATURES + 3],
      });
    }
    return out;
  } catch {
    return [];
  }
}

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    samples = decodeSamples(localStorage.getItem(KEY));
  } catch {
    samples = [];
  }
  nextGroup = samples.reduce((m, s) => Math.max(m, s.group), 0) + 1;
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (samples.length) localStorage.setItem(KEY, encodeSamples(samples));
      else localStorage.removeItem(KEY);
    } catch {
      // Quota or storage unavailable: data lives for this session only.
    }
  }, 600);
  for (const fn of listeners) fn();
}

export const gazeData = {
  all(): GazeSample[] {
    load();
    return samples;
  },
  count(): number {
    load();
    return samples.length;
  },
  /** A new group id: all samples taken while looking at one target. */
  newGroup(): number {
    load();
    return nextGroup++;
  },
  add(list: GazeSample[]): void {
    load();
    if (!list.length) return;
    samples = [...samples, ...list];
    if (samples.length > MAX_SAMPLES) samples = samples.slice(samples.length - MAX_SAMPLES);
    scheduleSave();
  },
  /** Replace everything (a fresh calibration starts over). */
  reset(list: GazeSample[] = []): void {
    load();
    samples = list.slice(-MAX_SAMPLES);
    nextGroup = samples.reduce((m, s) => Math.max(m, s.group), 0) + 1;
    scheduleSave();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
