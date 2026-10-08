import { create } from 'zustand';
import { DEFAULT_PROFILES, NO_SWAP, type SideMap } from '../engine/gestures';
import { DEFAULT_CALIBRATION } from '../engine/headPose';
import { isGazeModel, type GazeModel } from '../engine/gaze';
import type { ActionId, Bindings, GestureProfiles, HeadCalibration, PointerMode, PointerSource } from '../engine/types';
import { ACTION_IDS, GESTURE_IDS } from '../engine/types';

export type Lang = 'tr' | 'en';
export type Theme = 'system' | 'light' | 'dark';

export interface Phrase {
  id: string;
  text: string;
}

export interface Settings {
  lang: Lang;
  theme: Theme;
  onboarded: boolean;
  cameraId: string | null;
  calibrated: boolean;
  calibration: HeadCalibration;
  scanned: boolean;
  profiles: GestureProfiles;
  sides: SideMap;
  bindings: Bindings;
  pointerSource: PointerSource;
  /** Eye-tracking model from the 9-point calibration; null = not calibrated. */
  gazeModel: GazeModel | null;
  /** Held-out calibration error, share of screen width. */
  gazeError: number | null;
  /** Eye mode: small head movements fine-tune the pointer around where the eyes look. */
  gazeFine: boolean;
  /** Eye mode: every click teaches the model where the user was looking. */
  gazeLearn: boolean;
  pointerMode: PointerMode;
  speed: number;
  smoothing: number;
  sensitivity: number;
  dwellEnabled: boolean;
  dwellMs: number;
  overlayRing: boolean;
  autoCompact: boolean;
  /** false = draw only the face mesh (privacy while screen sharing). */
  showVideo: boolean;
  /** null = use the built-in phrases for the current language. */
  phrases: Phrase[] | null;
  voiceURI: string | null;
  practiceBestMs: number | null;
}

/** Works before any scan: mouth open is the most universally available movement. */
export const DEFAULT_BINDINGS: Bindings = {
  jawOpen: { action: 'leftClick', holdMs: 150 },
  browRaise: { action: 'rightClick', holdMs: 300 },
  eyesClosed: { action: 'togglePause', holdMs: 1200 },
  smile: { action: 'scrollMode', holdMs: 450 },
};

function systemLang(): Lang {
  try {
    return navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en';
  } catch {
    return 'en';
  }
}

export function defaultSettings(): Settings {
  return {
    lang: systemLang(),
    theme: 'system',
    onboarded: false,
    cameraId: null,
    calibrated: false,
    calibration: { ...DEFAULT_CALIBRATION },
    scanned: false,
    profiles: { ...DEFAULT_PROFILES },
    sides: { ...NO_SWAP },
    bindings: { ...DEFAULT_BINDINGS },
    pointerSource: 'eyes',
    gazeModel: null,
    gazeError: null,
    gazeFine: true,
    gazeLearn: true,
    pointerMode: 'absolute',
    speed: 0.45,
    smoothing: 0.55,
    sensitivity: 0.5,
    dwellEnabled: false,
    dwellMs: 1000,
    overlayRing: true,
    autoCompact: true,
    showVideo: true,
    phrases: null,
    voiceURI: null,
    practiceBestMs: null,
  };
}

const KEY = 'mimik.settings.v1';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const unit = (v: unknown, fallback: number) => (isNum(v) ? Math.min(Math.max(v, 0), 1) : fallback);

function validCalibration(v: unknown): v is HeadCalibration {
  if (!v || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  return (
    ['cx', 'cy', 'left', 'right', 'up', 'down'].every((k) => isNum(c[k])) &&
    (c.signX === 1 || c.signX === -1) &&
    (c.signY === 1 || c.signY === -1) &&
    (['left', 'right', 'up', 'down'] as const).every((k) => (c[k] as number) > 0)
  );
}

function validProfiles(v: unknown): GestureProfiles | null {
  if (!v || typeof v !== 'object') return null;
  const out = { ...DEFAULT_PROFILES };
  for (const g of GESTURE_IDS) {
    const p = (v as Record<string, unknown>)[g] as Record<string, unknown> | undefined;
    if (p && isNum(p.rest) && isNum(p.peak) && typeof p.quality === 'string') {
      out[g] = { rest: p.rest, peak: p.peak, quality: p.quality as GestureProfiles[typeof g]['quality'] };
    }
  }
  return out;
}

function validBindings(v: unknown): Bindings | null {
  if (!v || typeof v !== 'object') return null;
  const out: Bindings = {};
  for (const g of GESTURE_IDS) {
    const b = (v as Record<string, unknown>)[g] as Record<string, unknown> | undefined;
    if (b && (ACTION_IDS as readonly string[]).includes(b.action as string) && isNum(b.holdMs)) {
      out[g] = { action: b.action as ActionId, holdMs: Math.min(Math.max(b.holdMs, 0), 5000) };
    }
  }
  return out;
}

/** Loads saved settings, keeping only values that pass validation. Never throws. */
export function loadSettings(raw: string | null): Settings {
  const d = defaultSettings();
  if (!raw) return d;
  let s: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return d;
    s = parsed as Record<string, unknown>;
  } catch {
    return d;
  }
  const phrases = Array.isArray(s.phrases)
    ? (s.phrases as unknown[])
        .filter((p): p is Phrase => !!p && typeof (p as Phrase).id === 'string' && typeof (p as Phrase).text === 'string')
        .slice(0, 60)
    : null;
  return {
    lang: s.lang === 'tr' || s.lang === 'en' ? s.lang : d.lang,
    theme: s.theme === 'light' || s.theme === 'dark' || s.theme === 'system' ? s.theme : d.theme,
    onboarded: s.onboarded === true,
    cameraId: typeof s.cameraId === 'string' ? s.cameraId : null,
    calibrated: s.calibrated === true && validCalibration(s.calibration),
    calibration: validCalibration(s.calibration) ? s.calibration : d.calibration,
    scanned: s.scanned === true,
    profiles: validProfiles(s.profiles) ?? d.profiles,
    sides:
      s.sides && typeof s.sides === 'object'
        ? { swapEyes: (s.sides as SideMap).swapEyes === true, swapMouth: (s.sides as SideMap).swapMouth === true }
        : d.sides,
    bindings: validBindings(s.bindings) ?? d.bindings,
    pointerSource: s.pointerSource === 'head' ? 'head' : 'eyes',
    gazeModel: isGazeModel(s.gazeModel) ? s.gazeModel : null,
    gazeError: isGazeModel(s.gazeModel) && isNum(s.gazeError) && s.gazeError >= 0 ? s.gazeError : null,
    gazeFine: s.gazeFine !== false,
    gazeLearn: s.gazeLearn !== false,
    pointerMode: s.pointerMode === 'joystick' ? 'joystick' : 'absolute',
    speed: unit(s.speed, d.speed),
    smoothing: unit(s.smoothing, d.smoothing),
    sensitivity: unit(s.sensitivity, d.sensitivity),
    dwellEnabled: s.dwellEnabled === true,
    dwellMs: isNum(s.dwellMs) ? Math.min(Math.max(s.dwellMs, 500), 3000) : d.dwellMs,
    overlayRing: s.overlayRing !== false,
    autoCompact: s.autoCompact !== false,
    showVideo: s.showVideo !== false,
    phrases,
    voiceURI: typeof s.voiceURI === 'string' ? s.voiceURI : null,
    practiceBestMs: isNum(s.practiceBestMs) && s.practiceBestMs > 0 ? s.practiceBestMs : null,
  };
}

function readStorage(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function writeStorage(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage unavailable (private mode, quota): settings live for this session only.
  }
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>((setState, get) => ({
  ...loadSettings(readStorage()),
  set: (patch) => {
    setState(patch);
    writeStorage(snapshot(get()));
  },
  reset: () => {
    const d = defaultSettings();
    setState({ ...d, lang: get().lang, onboarded: true });
    writeStorage(snapshot(get()));
  },
}));

/** Plain settings object without the store's methods. */
export function snapshot(s: SettingsStore | Settings): Settings {
  const out = { ...s } as Partial<SettingsStore>;
  delete out.set;
  delete out.reset;
  return out as Settings;
}
