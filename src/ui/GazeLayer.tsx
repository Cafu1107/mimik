import { useEffect, useRef } from 'react';
import { GAZE_POINTS } from '../engine/gaze';
import { useT } from '../i18n';
import { useFrame } from './hooks';

function useEscape(onCancel: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
}

/** Full-screen eye calibration: one dot at a time; the ring shrinks while samples are taken. */
export function GazeLayer({ index, collecting, onCancel }: { index: number; collecting: boolean; onCancel: () => void }) {
  const t = useT();
  const p = GAZE_POINTS[index];
  useEscape(onCancel);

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

/**
 * Full-screen live view of the stabilized gaze point, so the user can see how
 * well eye tracking works before handing it the mouse. Reference marks help
 * judge the offset.
 */
export function GazeTestLayer({ onClose }: { onClose: () => void }) {
  const t = useT();
  const dot = useRef<HTMLDivElement>(null);
  useEscape(onClose);

  useFrame((f) => {
    const el = dot.current;
    if (!el) return;
    if (!f.gaze) {
      el.style.opacity = '0.25';
      return;
    }
    el.style.opacity = '1';
    el.style.left = `${Math.min(Math.max(f.gaze.x, 0), 1) * 100}%`;
    el.style.top = `${Math.min(Math.max(f.gaze.y, 0), 1) * 100}%`;
  });

  return (
    <div className="gaze-layer" role="dialog" aria-modal="true" aria-label={t('setup.gaze.test')} onClick={onClose}>
      <div className="gaze-text" aria-live="polite">
        <b>{t('setup.gaze.testTitle')}</b>
        <span>{t('setup.gaze.testHint')}</span>
      </div>
      {GAZE_POINTS.map((p, i) => (
        <span key={i} className="gaze-mark" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} />
      ))}
      <div ref={dot} className="gaze-live" />
    </div>
  );
}
