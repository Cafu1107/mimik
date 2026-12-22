import type { GazeSample } from '../engine/gaze';
import { decodeSamples, encodeSamples } from './gazeData';
import { loadSettings, type Settings } from './settings';

/**
 * A backup file holds the settings and the eye training data, so a
 * reinstall or a new Windows user does not mean calibrating from scratch.
 * Everything is validated on the way back in, the same way saved settings are.
 */

export const BACKUP_FORMAT = 'mimik-backup';
export const BACKUP_VERSION = 1;
/** Larger files are refused before parsing (1200 samples are about 1.7 MB). */
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;

export interface Backup {
  settings: Settings;
  gaze: GazeSample[];
}

export type BackupError = 'tooLarge' | 'notJson' | 'notBackup' | 'newer';

export function makeBackup(settings: Settings, gaze: GazeSample[], app: string, now = new Date()): string {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app,
    created: now.toISOString(),
    settings,
    gaze: gaze.length ? JSON.parse(encodeSamples(gaze)) : null,
  });
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `mimik-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

/**
 * Reads a backup file. Invalid values fall back to defaults; this device's
 * camera choice and language are kept because they belong to this computer
 * and this person, not to the file.
 */
export function readBackup(text: string, current: Settings): { ok: true; backup: Backup } | { ok: false; error: BackupError } {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: 'tooLarge' };
  let p: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'notBackup' };
    p = parsed as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'notJson' };
  }
  if (p.format !== BACKUP_FORMAT || typeof p.version !== 'number' || !p.settings || typeof p.settings !== 'object') {
    return { ok: false, error: 'notBackup' };
  }
  if (p.version > BACKUP_VERSION) return { ok: false, error: 'newer' };
  const settings = loadSettings(JSON.stringify(p.settings));
  settings.cameraId = current.cameraId;
  settings.lang = current.lang;
  settings.onboarded = true;
  const gaze = p.gaze ? decodeSamples(JSON.stringify(p.gaze)) : [];
  return { ok: true, backup: { settings, gaze } };
}
