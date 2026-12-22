import { describe, expect, it } from 'vitest';
import { GAZE_FEATURES, type GazeSample } from '../engine/gaze';
import { BACKUP_VERSION, backupFileName, makeBackup, MAX_BACKUP_BYTES, readBackup } from './backup';
import { defaultSettings } from './settings';

function sample(i: number): GazeSample {
  const f = new Float32Array(GAZE_FEATURES);
  for (let j = 0; j < GAZE_FEATURES; j++) f[j] = (i * 7 + j) / 100;
  return { f, x: 0.25, y: 0.75, group: i, w: 0.5 };
}

describe('backup', () => {
  it('round-trips settings and eye training data', () => {
    const s = { ...defaultSettings(), speed: 0.9, dwellEnabled: true, dwellMs: 1500, pointerSource: 'head' as const };
    const gaze = [sample(1), sample(2), sample(3)];
    const r = readBackup(makeBackup(s, gaze, '1.4.0'), defaultSettings());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.settings.speed).toBeCloseTo(0.9);
    expect(r.backup.settings.dwellEnabled).toBe(true);
    expect(r.backup.settings.dwellMs).toBe(1500);
    expect(r.backup.settings.pointerSource).toBe('head');
    expect(r.backup.gaze).toHaveLength(3);
    expect(r.backup.gaze[1].group).toBe(2);
    expect(r.backup.gaze[1].w).toBeCloseTo(0.5);
    expect(Array.from(r.backup.gaze[2].f)).toEqual(Array.from(gaze[2].f));
  });

  it('keeps this computer camera and language, marks onboarding done', () => {
    const file = { ...defaultSettings(), cameraId: 'other-pc', lang: 'en' as const, onboarded: false };
    const here = { ...defaultSettings(), cameraId: 'this-pc', lang: 'tr' as const };
    const r = readBackup(makeBackup(file, [], '1.4.0'), here);
    expect(r.ok && r.backup.settings).toMatchObject({ cameraId: 'this-pc', lang: 'tr', onboarded: true });
    expect(r.ok && r.backup.gaze).toEqual([]);
  });

  it('cleans invalid values the same way saved settings are cleaned', () => {
    const text = JSON.stringify({
      format: 'mimik-backup',
      version: 1,
      settings: { speed: 99, dwellMs: 10, theme: 'neon', bindings: { blink: { action: 'rm -rf', holdMs: 1 } } },
      gaze: { version: -1, data: 'AAAA' },
    });
    const r = readBackup(text, defaultSettings());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.settings.speed).toBe(1);
    expect(r.backup.settings.dwellMs).toBe(500);
    expect(r.backup.settings.theme).toBe('system');
    expect(r.backup.settings.bindings).toEqual({});
    expect(r.backup.gaze).toEqual([]);
  });

  it('refuses files that are not Mimik backups', () => {
    const d = defaultSettings();
    expect(readBackup('{oops', d)).toEqual({ ok: false, error: 'notJson' });
    expect(readBackup('[]', d)).toEqual({ ok: false, error: 'notBackup' });
    expect(readBackup(JSON.stringify(d), d)).toEqual({ ok: false, error: 'notBackup' });
    expect(readBackup(JSON.stringify({ format: 'mimik-backup', version: 1 }), d)).toEqual({ ok: false, error: 'notBackup' });
    const newer = JSON.stringify({ format: 'mimik-backup', version: BACKUP_VERSION + 1, settings: {} });
    expect(readBackup(newer, d)).toEqual({ ok: false, error: 'newer' });
    expect(readBackup(' '.repeat(MAX_BACKUP_BYTES + 1), d)).toEqual({ ok: false, error: 'tooLarge' });
  });

  it('names the file by date', () => {
    expect(backupFileName(new Date(2027, 0, 5))).toBe('mimik-backup-2027-01-05.json');
  });
});
