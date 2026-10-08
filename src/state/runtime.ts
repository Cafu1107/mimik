import { create } from 'zustand';
import type { CameraError } from '../engine/vision';
import type { ControlState } from '../engine/types';

export type View = 'home' | 'setup' | 'gestures' | 'speak' | 'practice' | 'settings';
export type CameraStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Session state that is never persisted. */
export interface Runtime {
  view: View;
  control: ControlState;
  camera: CameraStatus;
  cameraError: CameraError | null;
  delegate: 'GPU' | 'CPU' | null;
  compact: boolean;
  override: boolean;
  scroll: boolean;
  drag: boolean;
  /** Seconds left before control starts, null when not counting down. */
  countdown: number | null;
  /** A setup wizard owns the camera; control cannot start meanwhile. */
  busy: 'calibration' | 'scan' | 'gaze' | null;
  /** Last error from a native action (e.g. on-screen keyboard), shown as a notice. */
  notice: string | null;
  /** Emergency on/off shortcut that was actually registered, e.g. "Ctrl+Alt+M". */
  hotkey: string | null;
}

export const useRuntime = create<Runtime>(() => ({
  view: 'home',
  control: 'off',
  camera: 'idle',
  cameraError: null,
  delegate: null,
  compact: false,
  override: false,
  scroll: false,
  drag: false,
  countdown: null,
  busy: null,
  notice: null,
  hotkey: null,
}));

export const setRuntime = (patch: Partial<Runtime>) => useRuntime.setState(patch);
