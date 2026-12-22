import { useEffect, useRef, useState } from 'react';
import { controller } from '../../engine/controller';
import { useT } from '../../i18n';
import { backupFileName, makeBackup, readBackup } from '../../state/backup';
import { gazeData } from '../../state/gazeData';
import { useRuntime } from '../../state/runtime';
import { snapshot, useSettings } from '../../state/settings';
import { Segmented, Slider, Switch } from '../kit';

const VERSION = import.meta.env.VITE_APP_VERSION ?? '1.0.0';

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="row-between">
      <div className="field">
        <span className="field-label">{label}</span>
        <span className="field-hint">{hint}</span>
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export function SettingsView() {
  const t = useT();
  const s = useSettings();
  const camera = useRuntime((r) => r.camera);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [gazeCleared, setGazeCleared] = useState(false);
  const [backupNote, setBackupNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const saveBackup = () => {
    const text = makeBackup(snapshot(useSettings.getState()), gazeData.all(), VERSION);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackupNote(t('settings.backup.saved'));
  };

  const loadBackup = async (file: File) => {
    const r = readBackup(await file.text(), snapshot(useSettings.getState()));
    if (!r.ok) {
      setBackupNote(t(`settings.backup.${r.error}`));
      return;
    }
    void controller.stopControl();
    gazeData.reset(r.backup.gaze);
    s.set(r.backup.settings);
    setGazeCleared(false);
    setBackupNote(t('settings.backup.loaded', { n: String(r.backup.gaze.length) }));
  };

  useEffect(() => {
    let alive = true;
    void controller.videoDevices.then((d) => alive && setDevices(d));
    return () => {
      alive = false;
    };
  }, [camera]);

  const activeId = s.cameraId ?? controller.activeDeviceId ?? '';

  return (
    <section className="view">
      <header className="view-header">
        <h1>{t('settings.title')}</h1>
      </header>

      <div className="settings-grid">
        <div className="panel">
          <div className="panel-title">{t('settings.pointer')}</div>
          <div className="setting">
            <span className="field-label">{t('source.label')}</span>
            <Segmented
              label={t('source.label')}
              value={s.pointerSource}
              onChange={(v) => s.set({ pointerSource: v })}
              options={[
                { value: 'eyes', label: t('source.eyes') },
                { value: 'head', label: t('source.head') },
              ]}
            />
            <span className="field-hint">
              {s.pointerSource === 'eyes' ? t('source.eyes.hint') : t('source.head.hint')}
            </span>
          </div>
          {s.pointerSource === 'eyes' && (
            <ToggleRow
              label={t('settings.gazeLearn')}
              hint={t('settings.gazeLearn.hint')}
              checked={s.gazeLearn}
              onChange={(v) => s.set({ gazeLearn: v })}
            />
          )}
          {s.pointerSource === 'eyes' && (
            <ToggleRow
              label={t('settings.gazeFine')}
              hint={t('settings.gazeFine.hint')}
              checked={s.gazeFine}
              onChange={(v) => s.set({ gazeFine: v })}
            />
          )}
          {s.pointerSource === 'head' && (
          <div className="setting">
            <span className="field-label">{t('settings.mode')}</span>
            <Segmented
              label={t('settings.mode')}
              value={s.pointerMode}
              onChange={(v) => s.set({ pointerMode: v })}
              options={[
                { value: 'absolute', label: t('settings.mode.absolute') },
                { value: 'joystick', label: t('settings.mode.joystick') },
              ]}
            />
            <span className="field-hint">
              {s.pointerMode === 'absolute' ? t('settings.mode.absolute.hint') : t('settings.mode.joystick.hint')}
            </span>
          </div>
          )}
          {(s.pointerSource === 'head' || s.gazeFine) && (
            <Slider
              label={t('settings.speed')}
              value={s.speed}
              onChange={(v) => s.set({ speed: v })}
              left={t('settings.slow')}
              right={t('settings.fast')}
            />
          )}
          <Slider
            label={t('settings.smoothing')}
            value={s.smoothing}
            onChange={(v) => s.set({ smoothing: v })}
            left={t('settings.quick')}
            right={t('settings.steady')}
          />
        </div>

        <div className="panel">
          <div className="panel-title">{t('settings.click')}</div>
          <ToggleRow
            label={t('settings.dwell')}
            hint={t('settings.dwell.hint')}
            checked={s.dwellEnabled}
            onChange={(v) => s.set({ dwellEnabled: v })}
          />
          {s.dwellEnabled && (
            <Slider
              label={t('settings.dwellTime')}
              value={s.dwellMs}
              min={500}
              max={3000}
              step={100}
              onChange={(v) => s.set({ dwellMs: v })}
              format={(v) => t('practice.seconds', { n: (v / 1000).toFixed(1) })}
            />
          )}
          <ToggleRow
            label={t('settings.ring')}
            hint={t('settings.ring.hint')}
            checked={s.overlayRing}
            onChange={(v) => s.set({ overlayRing: v })}
          />
          <ToggleRow
            label={t('settings.autoCompact')}
            hint={t('settings.autoCompact.hint')}
            checked={s.autoCompact}
            onChange={(v) => s.set({ autoCompact: v })}
          />
        </div>

        <div className="panel">
          <div className="panel-title">{t('settings.camera')}</div>
          <label className="field">
            <span className="sr-only">{t('settings.camera')}</span>
            <select
              value={activeId}
              onChange={(e) => void controller.startCamera(e.currentTarget.value || null)}
              disabled={devices.length === 0}
            >
              {devices.length === 0 && <option value="">{t('settings.cameraDefault')}</option>}
              {devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `${t('settings.camera')} ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
          <ToggleRow
            label={t('settings.showVideo')}
            hint={t('settings.showVideo.hint')}
            checked={s.showVideo}
            onChange={(v) => s.set({ showVideo: v })}
          />
          <div className="setting">
            <span className="field-label">{t('settings.privacy')}</span>
            <p className="field-hint">{t('settings.privacy.body')}</p>
          </div>
        </div>

        <div className="panel">
          <div className="panel-title">{t('settings.look')}</div>
          <div className="row-between">
            <span className="field-label">{t('settings.language')}</span>
            <Segmented
              label={t('settings.language')}
              value={s.lang}
              onChange={(v) => s.set({ lang: v })}
              options={[
                { value: 'tr', label: 'Türkçe' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>
          <div className="row-between">
            <span className="field-label">{t('settings.theme')}</span>
            <Segmented
              label={t('settings.theme')}
              value={s.theme}
              onChange={(v) => s.set({ theme: v })}
              options={[
                { value: 'system', label: t('settings.theme.system') },
                { value: 'light', label: t('settings.theme.light') },
                { value: 'dark', label: t('settings.theme.dark') },
              ]}
            />
          </div>
        </div>

        <div className="panel">
          <div className="panel-title">{t('settings.data')}</div>
          {confirmReset ? (
            <div className="setting">
              <span className="field-hint">{t('settings.resetConfirm')}</span>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    void controller.stopControl();
                    gazeData.reset();
                    s.reset();
                    setConfirmReset(false);
                  }}
                >
                  {t('settings.resetYes')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>
                  {t('control.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  gazeData.reset();
                  s.set({ gazeModel: null, gazeError: null });
                  setGazeCleared(true);
                }}
              >
                {t('settings.gazeReset')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(true)}>
                {t('settings.reset')}
              </button>
            </div>
          )}
          {gazeCleared && <span className="field-hint">{t('settings.gazeReset.done')}</span>}
          <div className="setting">
            <span className="field-hint">{t('settings.backup.hint')}</span>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" onClick={saveBackup}>
                {t('settings.export')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
                {t('settings.import')}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (f) void loadBackup(f);
                }}
              />
            </div>
            {backupNote && (
              <span className="field-hint" role="status">
                {backupNote}
              </span>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-title">{t('settings.about')}</div>
          <p className="field-hint">{t('settings.about.body', { v: VERSION })}</p>
        </div>
      </div>
    </section>
  );
}
