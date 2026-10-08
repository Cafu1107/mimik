import { useEffect } from 'react';
import { GAZE_POINTS } from '../engine/gaze';
import { useT } from '../i18n';

/** Full-screen eye calibration: one dot at a time; the ring shrinks while samples are taken. */
export function GazeLayer({ index, collecting, onCancel }: { index: number; collecting: boolean; onCancel: () => void }) {
  const t = useT();
  const p = GAZE_POINTS[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="gaze-layer" role="dialog" aria-modal="true" aria-label={t('setup.gaze.title')}>
      <div className="gaze-text" aria-live="polite">
        <b>{t('setup.gaze.look')}</b>
        <span className="mono">
          {index + 1} / {GAZE_POINTS.length}
        </span>
        <span>{t('setup.gaze.hint')}</span>
      </div>
      <div className="gaze-dot" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
        <span key={index} className={collecting ? 'gaze-ring shrink' : 'gaze-ring'} />
        <i />
      </div>
    </div>
  );
}
