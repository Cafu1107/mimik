import { CheckCircleIcon, ScanIcon, ArrowsOutCardinalIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { GESTURE_IDS } from '../../engine/types';
import { useT } from '../../i18n';
import { useRuntime } from '../../state/runtime';
import { useSettings } from '../../state/settings';
import { CameraStage } from '../CameraStage';
import { Notice, QualityBadge } from '../kit';
import { CAL_STEPS, SCAN_STEPS, useCalibrationWizard, useScanWizard } from '../wizards';

export function Setup() {
  const t = useT();
  const cal = useCalibrationWizard();
  const scan = useScanWizard();
  const control = useRuntime((s) => s.control);
  const camera = useRuntime((s) => s.camera);
  const calibrated = useSettings((s) => s.calibrated);
  const scanned = useSettings((s) => s.scanned);
  const set = useSettings((s) => s.set);
  const [applied, setApplied] = useState(false);
  const busy = cal.running || scan.running;
  const blocked = control !== 'off' || camera !== 'ready';

  // A camera failure mid-way cancels the wizard instead of leaving it hanging.
  const { cancel: cancelCal } = cal;
  const { cancel: cancelScan } = scan;
  useEffect(() => {
    if (camera !== 'ready') {
      cancelCal();
      cancelScan();
    }
  }, [camera, cancelCal, cancelScan]);

  useEffect(() => setApplied(false), [scan.result]);

  const highlight = scan.step?.kind === 'gesture' ? scan.step.gesture : null;
  const calIndex = cal.step ? CAL_STEPS.findIndex((s) => s.id === cal.step) : -1;
  const suggestion = scan.suggestion;
  const usable = suggestion ? Object.keys(suggestion).length > 0 : false;

  const apply = () => {
    if (!suggestion) return;
    if (usable) set({ bindings: suggestion });
    else set({ bindings: {}, dwellEnabled: true });
    setApplied(true);
  };

  return (
    <section className="view">
      <header className="view-header">
        <h1>{t('setup.title')}</h1>
        <p>{t('setup.lead')}</p>
      </header>

      {control !== 'off' && <Notice>{t('setup.busyControl')}</Notice>}

      <div className="setup-grid">
        <CameraStage highlight={highlight}>
          {cal.running && cal.step && (
            <div className="prompt" aria-live="polite">
              <span className="prompt-kicker mono">
                {calIndex + 1} / {CAL_STEPS.length}
              </span>
              <span className="prompt-text">{t(`setup.cal.step.${cal.step}`)}</span>
              <div className="prompt-bar">
                <i ref={(el) => void (cal.progress.current = el)} />
              </div>
            </div>
          )}
          {scan.running && scan.step && (
            <div className="prompt" aria-live="polite">
              <span className="prompt-kicker mono">
                {scan.index + 1} / {SCAN_STEPS.length}
                {scan.step.kind === 'gesture' && `  ${scan.preparing ? t('setup.scan.prepare') : t('setup.scan.now')}`}
              </span>
              <span className="prompt-text">
                {scan.step.kind === 'rest' ? t('setup.scan.rest') : t(`do.${scan.step.gesture}`)}
              </span>
              <div className="prompt-bar">
                <i ref={(el) => void (scan.progress.current = el)} />
              </div>
              {scan.step.kind === 'gesture' && (
                <div className="prompt-bar prompt-level">
                  <i ref={(el) => void (scan.level.current = el)} style={{ transform: 'scaleX(0)' }} />
                </div>
              )}
            </div>
          )}
        </CameraStage>

        <div className="side-stack">
          <div className="panel step-card">
            <div className="row-between">
              <h2>{t('setup.cal.title')}</h2>
              {calibrated && !cal.running && (
                <span className="badge" data-tone="ok">
                  {t('setup.cal.done')}
                </span>
              )}
            </div>
            <p className="muted">{t('setup.cal.body')}</p>
            {cal.result && !cal.result.ok && <Notice tone="danger">{t(`setup.cal.issue.${cal.result.issue}`)}</Notice>}
            {cal.result?.ok &&
              cal.result.notes.map((n) => (
                <Notice key={n}>
                  {t(`setup.cal.note.${n}`)}
                  {n === 'smallRange' && (
                    <div style={{ marginTop: 8 }}>
                      <button type="button" className="btn btn-sm" onClick={() => set({ pointerMode: 'joystick' })}>
                        {t('setup.cal.useJoystick')}
                      </button>
                    </div>
                  )}
                </Notice>
              ))}
            <div className="row">
              {cal.running ? (
                <button type="button" className="btn btn-ghost" onClick={cal.cancel}>
                  {t('setup.cancel')}
                </button>
              ) : (
                <button
                  type="button"
                  className={`btn ${calibrated ? '' : 'btn-primary'}`}
                  disabled={blocked || busy}
                  onClick={cal.start}
                >
                  <ArrowsOutCardinalIcon size={18} weight="bold" />
                  {calibrated ? t('setup.cal.redo') : t('setup.cal.start')}
                </button>
              )}
            </div>
          </div>

          <div className="panel step-card">
            <div className="row-between">
              <h2>{t('setup.scan.title')}</h2>
              {scanned && !scan.running && (
                <span className="badge" data-tone="ok">
                  {t('setup.scan.done')}
                </span>
              )}
            </div>
            <p className="muted">{t('setup.scan.body')}</p>
            <div className="row">
              {scan.running ? (
                <>
                  {scan.step?.kind === 'gesture' && (
                    <button type="button" className="btn" onClick={scan.skip}>
                      {t('setup.scan.skip')}
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost" onClick={scan.cancel}>
                    {t('setup.cancel')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={`btn ${scanned || !calibrated ? '' : 'btn-primary'}`}
                  disabled={blocked || busy}
                  onClick={scan.start}
                >
                  <ScanIcon size={18} weight="bold" />
                  {scanned ? t('setup.scan.redo') : t('setup.scan.start')}
                </button>
              )}
            </div>
          </div>

          {scan.result && suggestion && (
            <div className="panel step-card">
              <h2>{t('setup.scan.results')}</h2>
              <div className="results">
                {GESTURE_IDS.filter((g) => scan.result!.profiles[g].quality !== 'untested').map((g) => (
                  <div className="result-row" key={g}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      <b style={{ fontSize: 14 }}>{t(`gesture.${g}`)}</b>
                      <QualityBadge q={scan.result!.profiles[g].quality} />
                    </div>
                    <div
                      className="score"
                      aria-hidden="true"
                      style={{ transform: `scaleX(${Math.min(Math.max((scan.result!.scores[g] ?? 0) / 0.6, 0.02), 1)})` }}
                    />
                    <span className="assigned">{suggestion[g] ? t(`action.${suggestion[g]!.action}`) : ''}</span>
                  </div>
                ))}
              </div>
              {scan.result.sides.swapEyes || scan.result.sides.swapMouth ? <Notice>{t('setup.scan.sides')}</Notice> : null}
              {scan.result.conflicts.slice(0, 3).map((c) => (
                <Notice key={`${c.doing}-${c.alsoMoves}`}>
                  {t('setup.scan.conflict', {
                    a: t(`gesture.${c.doing}`).toLocaleLowerCase(),
                    b: t(`gesture.${c.alsoMoves}`).toLocaleLowerCase(),
                  })}
                </Notice>
              ))}
              {!usable && <Notice tone="danger">{t('setup.scan.noneUsable')}</Notice>}
              <div className="row">
                <button type="button" className="btn btn-primary" disabled={applied} onClick={apply}>
                  <CheckCircleIcon size={18} weight="bold" />
                  {applied ? t('setup.scan.applied') : usable ? t('setup.scan.apply') : t('setup.scan.enableDwell')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
