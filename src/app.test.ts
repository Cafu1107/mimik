import { describe, expect, it } from 'vitest';
import { ACTION_GROUPS, defaultHold, KEY_COMBOS } from './engine/actions';
import { ACTION_IDS, GESTURE_IDS } from './engine/types';
import { dictionaries, translate } from './i18n';
import { en } from './i18n/en';
import { tr } from './i18n/tr';
import { DEFAULT_PHRASES } from './state/phrases';
import { defaultSettings, DEFAULT_BINDINGS, loadSettings } from './state/settings';

describe('i18n', () => {
  it('has the same keys in every language, none empty', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
    for (const [lang, dict] of Object.entries(dictionaries)) {
      for (const [k, v] of Object.entries(dict)) expect(v.trim(), `${lang}:${k}`).not.toBe('');
    }
  });

  it('keeps placeholders consistent between languages', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(tr) as (keyof typeof tr)[]) expect(vars(en[k]), k).toEqual(vars(tr[k]));
  });

  it('labels every gesture, action and quality', () => {
    for (const g of GESTURE_IDS) {
      expect(tr).toHaveProperty(`gesture.${g}`);
      expect(tr).toHaveProperty(`do.${g}`);
    }
    for (const a of ACTION_IDS) expect(tr).toHaveProperty(`action.${a}`);
  });

  it('uses no em or en dashes in UI copy', () => {
    for (const dict of Object.values(dictionaries)) {
      for (const v of Object.values(dict)) expect(v).not.toMatch(/[–—]/);
    }
  });

  it('interpolates variables', () => {
    expect(translate('tr', 'control.countdown', { n: 3 })).toBe('3 saniye içinde başlıyor');
    expect(translate('en', 'practice.progress', { n: 2, total: 12 })).toBe('2 / 12');
  });

  it('ships phrases in both languages', () => {
    for (const lang of ['tr', 'en'] as const) {
      for (const list of Object.values(DEFAULT_PHRASES[lang])) expect(list.length).toBeGreaterThan(2);
    }
  });
});

describe('actions', () => {
  it('every key action has a shortcut, every action is offered in the UI', () => {
    for (const a of ACTION_IDS.filter((x) => /^key[A-Z]/.test(x))) expect(KEY_COMBOS[a], a).toBeTruthy();
    const offered = new Set(ACTION_GROUPS.flatMap((g) => g.actions));
    for (const a of ACTION_IDS) if (a !== 'none') expect(offered.has(a), a).toBe(true);
  });

  it('pause needs a long hold so a blink can never trigger it', () => {
    expect(defaultHold('togglePause')).toBeGreaterThanOrEqual(1000);
    expect(DEFAULT_BINDINGS.eyesClosed?.holdMs).toBeGreaterThanOrEqual(1000);
  });
});

describe('settings', () => {
  it('falls back to defaults for missing or corrupt data', () => {
    const d = defaultSettings();
    expect(loadSettings(null)).toEqual(d);
    expect(loadSettings('{not json')).toEqual(d);
    expect(loadSettings('42')).toEqual(d);
    expect(loadSettings('null')).toEqual(d);
  });

  it('keeps valid values and drops invalid ones field by field', () => {
    const s = loadSettings(
      JSON.stringify({
        lang: 'tr',
        theme: 'neon',
        onboarded: true,
        speed: 7,
        smoothing: 0.2,
        dwellMs: 50,
        pointerMode: 'joystick',
        calibrated: true,
        calibration: { cx: 0, cy: 0, left: -1, right: 0.1, up: 0.1, down: 0.1, signX: 1, signY: 1 },
        bindings: {
          jawOpen: { action: 'leftClick', holdMs: 150 },
          smile: { action: 'formatDisk', holdMs: 10 },
          browRaise: { action: 'rightClick', holdMs: 99999 },
        },
        phrases: [{ id: 'a', text: 'Merhaba' }, { id: 3 }, 'x'],
        practiceBestMs: -5,
      }),
    );
    expect(s.lang).toBe('tr');
    expect(s.theme).toBe('system');
    expect(s.onboarded).toBe(true);
    expect(s.speed).toBe(1);
    expect(s.smoothing).toBe(0.2);
    expect(s.dwellMs).toBe(500);
    expect(s.pointerMode).toBe('joystick');
    // A calibration with a negative range is rejected, and so is the "calibrated" flag.
    expect(s.calibrated).toBe(false);
    expect(s.calibration.left).toBeGreaterThan(0);
    expect(s.bindings.jawOpen).toEqual({ action: 'leftClick', holdMs: 150 });
    expect(s.bindings.smile).toBeUndefined();
    expect(s.bindings.browRaise?.holdMs).toBe(5000);
    expect(s.phrases).toEqual([{ id: 'a', text: 'Merhaba' }]);
    expect(s.practiceBestMs).toBeNull();
  });
});
