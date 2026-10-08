import { ArrowsInIcon, CrosshairSimpleIcon } from '@phosphor-icons/react';
import { controller } from '../../engine/controller';
import { GESTURE_IDS } from '../../engine/types';
import { useT } from '../../i18n';
import { setRuntime, useRuntime } from '../../state/runtime';
import { useSettings } from '../../state/settings';
import { CameraStage } from '../CameraStage';
import { LiveMeter, PointerPad } from '../Live';

export function Home() {
  const t = useT();
  const source = useSettings((s) => s.pointerSource);
  const gazeReady = useSettings((s) => s.gazeModel !== null);
  const calibrated = useSettings((s) => s.calibrated);
  const scanned = useSettings((s) => s.scanned);
  const eyes = source === 'eyes' && gazeReady;
  const sourceReady = source === 'eyes' ? gazeReady : calibrated;
  const bindings = useSettings((s) => s.bindings);
  const control = useRuntime((s) => s.control);
  const scroll = useRuntime((s) => s.scroll);
  const drag = useRuntime((s) => s.drag);
  const bound = GESTURE_IDS.filter((g) => bindings[g] && bindings[g]!.action !== 'none');

  return (
    <section className="view">
      <header className="view-header">
        <h1>{t('nav.home')}</h1>
        <p>{t('app.tagline')}</p>
      </header>

      {(!sourceReady || !scanned) && (
        <div className="banner">
          <div className="grow">
            <b>{t('home.setupBanner.title')}</b>
            <p>{t('home.setupBanner.body')}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setRuntime({ view: 'setup' })}>
            {t('home.setupBanner.cta')}
          </button>
        </div>
      )}

      <div className="home-grid">
        <CameraStage>
          {(scroll || drag) && <div className="stage-toast">{scroll ? t('control.scroll') : t('control.drag')}</div>}
        </CameraStage>

        <div className="side-stack">
          <div className="panel">
            <div className="panel-title">
              <span>{eyes ? t('home.gaze') : t('home.head')}</span>
              {!eyes && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => controller.recenter()}>
                  <CrosshairSimpleIcon size={16} weight="bold" />
                  {t('home.recenter')}
                </button>
              )}
            </div>
            <div className="pad-wrap">
              <PointerPad />
              <p className="panel-hint">{eyes ? t('home.gazeHint') : t('home.headHint')}</p>
            </div>
            {source === 'eyes' && !gazeReady && (
              <p className="panel-hint" style={{ marginTop: 12 }}>
                {t('home.needGaze')}
              </p>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>{t('home.meters')}</span>
              {control !== 'off' && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => void controller.setCompact(true)}>
                  <ArrowsInIcon size={16} weight="bold" />
                  {t('control.compact')}
                </button>
              )}
            </div>
            {bound.length === 0 ? (
              <p className="panel-hint">{t('home.metersEmpty')}</p>
            ) : (
              <div className="meter-list">
                {bound.map((g) => (
                  <LiveMeter
                    key={g}
                    gesture={g}
                    label={t(`gesture.${g}`)}
                    detail={t(`action.${bindings[g]!.action}`)}
                  />
                ))}
              </div>
            )}
            {control === 'off' && bound.length > 0 && (
              <p className="panel-hint" style={{ marginTop: 14 }}>
                {t('home.metersHint')}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
