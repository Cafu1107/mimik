import { invoke } from '@tauri-apps/api/core';
import { emitTo, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

/**
 * Thin wrapper over the Rust commands. Outside Tauri (plain browser during
 * development or tests) every call becomes a harmless no-op, so the whole UI
 * and vision pipeline can run in a normal browser.
 */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface ScreenInfo {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

export interface OverrideEvent {
  active: boolean;
  /** Normalized cursor position when the event fired, -1 if unknown. */
  x: number;
  y: number;
}

export type MouseButton = 'left' | 'right' | 'middle';

const FALLBACK_SCREEN: ScreenInfo = { x: 0, y: 0, width: 1920, height: 1080, scale: 1 };

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
  if (!isTauri) return undefined;
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    console.warn(`[mimik] ${cmd} failed:`, e);
    throw e;
  }
}

/** Fire-and-forget variant for the 30 Hz pointer stream: errors are logged, never thrown. */
function send(cmd: string, args?: Record<string, unknown>): void {
  if (!isTauri) return;
  invoke(cmd, args).catch((e) => console.warn(`[mimik] ${cmd} failed:`, e));
}

export const native = {
  async screen(): Promise<ScreenInfo> {
    if (!isTauri) {
      return { ...FALLBACK_SCREEN, width: window.screen.width, height: window.screen.height, scale: devicePixelRatio };
    }
    return (await call<ScreenInfo>('screen_info')) ?? FALLBACK_SCREEN;
  },
  enable: (enabled: boolean) => call<void>('control_enable', { enabled }),
  target: (x: number, y: number) => send('pointer_target', { x, y }),
  click: (button: MouseButton, count = 1) => send('mouse_click', { button, count }),
  button: (button: MouseButton, down: boolean) => send('mouse_button', { button, down }),
  scroll: (delta: number) => send('mouse_scroll', { delta: Math.round(delta) }),
  keys: (combo: string) => send('send_keys', { combo }),
  openKeyboard: () => call<void>('open_keyboard'),
  overlay: (visible: boolean) => send('overlay_visible', { visible }),
  compact: (on: boolean) => call<void>('set_compact', { on }),
  fullscreen: (on: boolean) => call<void>('set_fullscreen', { on }),
  bringToFront: () => send('bring_to_front'),
  async hotkey(): Promise<string | null> {
    if (!isTauri) return 'Ctrl+Alt+M';
    return (await call<string | null>('hotkey_label').catch(() => null)) ?? null;
  },
  hud(payload: unknown): void {
    if (isTauri) emitTo('overlay', 'mimik://hud', payload).catch(() => {});
  },
  async on<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
    if (!isTauri) return () => {};
    return listen<T>(event, (e) => handler(e.payload));
  },
  window: {
    show: () => (isTauri ? getCurrentWindow().show() : Promise.resolve()),
    minimize: () => (isTauri ? getCurrentWindow().minimize() : Promise.resolve()),
    toggleMaximize: () => (isTauri ? getCurrentWindow().toggleMaximize() : Promise.resolve()),
    close: () => (isTauri ? getCurrentWindow().close() : Promise.resolve()),
  },
};
