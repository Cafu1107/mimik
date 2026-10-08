import { useEffect, useRef, useState } from 'react';
import { controller } from '../engine/controller';
import { GAZE_POINTS } from '../engine/gaze';
import type { Vec2 } from '../engine/types';
import { gazeData } from '../state/gazeData';
import { scheduleRetrain, screenAspect } from '../state/gazeTraining';
import { useSettings } from '../state/settings';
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

interface Mark {
  id: number;
  target: Vec2;
  guess: Vec2 | null;
}

/** Clicks between full refits that also re-pick the regularization and update the error estimate. */
const CV_EVERY = 10;
/** Frames used for a click: the user looks at the pointer while aiming, just before pressing. */
const CLICK_WINDOW: [number, number] = [-650, -80];
/** Eyes trail a moving target by roughly this much. */
const PURSUIT_LAG_MS = 120;

/**
 * Eye training (the user's idea, and how WebGazer keeps improving): put the
 * pointer somewhere, look at its tip and click. Holding the button and
 * slowly moving the pointer while following it with the eyes records many
 * samples at once. Every click shows where the model thought you looked.
 */
export function GazeTrainLayer({ onClose }: { onClose: () => void }) {
  const t = useT();
  const dot = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [count, setCount] = useState(() => gazeData.count());
  const [errors, setErrors] = useState<number[]>([]);
  const [hasModel, setHasModel] = useState(() => useSettings.getState().gazeModel !== null);
  const press = useRef<{ t: number; x: number; y: number; moved: number; group: number; lastSample: number; groupAt: number } | null>(null);
  const cursor = useRef<{ t: number; x: number; y: number }[]>([]);
  const clicks = useRef(0);
  const nextMark = useRef(1);
  useEscape(onClose);

  useEffect(() => gazeData.subscribe(() => setCount(gazeData.count())), []);
  useEffect(() => useSettings.subscribe((s) => setHasModel(s.gazeModel !== null)), []);

  const cursorAt = (time: number): Vec2 | null => {
    const h = cursor.current;
    for (let i = h.length - 1; i >= 0; i--) if (h[i].t <= time) return { x: h[i].x, y: h[i].y };
    return null;
  };

  useFrame((f) => {
    const el = dot.current;
    if (el) {
      el.style.opacity = f.gaze ? '1' : '0';
      if (f.gaze) {
        el.style.left = `${Math.min(Math.max(f.gaze.x, 0), 1) * 100}%`;
        el.style.top = `${Math.min(Math.max(f.gaze.y, 0), 1) * 100}%`;
      }
    }
    // Dragging: the eyes follow the moving pointer, every frame is a sample.
    const p = press.current;
    if (!p || p.moved < 0.02 || !f.gazeFeatures) return;
    const last = cursor.current[cursor.current.length - 1];
    if (!last || f.t - last.t > 300 || f.t - p.lastSample < 60) return; // pointer at rest: not pursuing
    const target = cursorAt(f.t - PURSUIT_LAG_MS);
    if (!target) return;
    if (f.t - p.groupAt > 400) {
      p.group = gazeData.newGroup();
      p.groupAt = f.t;
    }
    p.lastSample = f.t;
    gazeData.add([{ f: f.gazeFeatures, x: target.x, y: target.y, group: p.group, w: 0.6 }]);
  });

  const pos = (e: React.PointerEvent) => ({ x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight });

  const onDown = (e: React.PointerEvent) => {
    const p = pos(e);
    const now = performance.now();
    press.current = { t: now, ...p, moved: 0, group: gazeData.newGroup(), lastSample: 0, groupAt: now };
    cursor.current.push({ t: now, ...p });
  };

  const onMove = (e: React.PointerEvent) => {
    const p = pos(e);
    const now = performance.now();
    cursor.current.push({ t: now, ...p });
    while (cursor.current.length && now - cursor.current[0].t > 1500) cursor.current.shift();
    const pr = press.current;
    if (pr) pr.moved = Math.max(pr.moved, Math.hypot(p.x - pr.x, (p.y - pr.y) * screenAspect()));
  };

  const onUp = () => {
    const pr = press.current;
    press.current = null;
    if (!pr) return;
    if (pr.moved >= 0.02) {
      scheduleRetrain(300); // end of a drag
      return;
    }
    const feats = controller.recentFeatures(pr.t + CLICK_WINDOW[0], pr.t + CLICK_WINDOW[1]);
    if (feats.length < 3) return;
    const guess = controller.last?.gaze ?? null;
    gazeData.add(feats.map((f) => ({ f, x: pr.x, y: pr.y, group: pr.group })));
    clicks.current += 1;
    scheduleRetrain(250, clicks.current % CV_EVERY === 0);
    const target = { x: pr.x, y: pr.y };
    setMarks((m) => [...m.slice(-5), { id: nextMark.current++, target, guess }]);
    if (guess) {
      const px = Math.hypot((guess.x - target.x) * window.screen.width, (guess.y - target.y) * window.screen.height);
      setErrors((list) => [...list.slice(-9), px]);
    }
  };

  const avg = errors.length ? Math.round(errors.reduce((a, b) => a + b, 0) / errors.length) : null;

  return (
    <div
      className="gaze-layer training"
      role="dialog"
      aria-modal="true"
      aria-label={t('setup.gaze.train')}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
    >
      <div className="gaze-text train-text" aria-live="polite">
        <b>{t('setup.gaze.trainTitle')}</b>
        <span>{t('setup.gaze.trainHint')}</span>
        <span className="mono">
          {t('setup.gaze.data', { n: count })}
          {avg !== null && `  ${t('setup.gaze.trainError', { k: errors.length, px: avg })}`}
        </span>
        {!hasModel && <span>{t('setup.gaze.trainWarmup')}</span>}
      </div>
      <button
        type="button"
        className="btn btn-primary train-done"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={onClose}
      >
        {t('setup.gaze.trainDone')}
      </button>
      <svg className="train-marks" aria-hidden="true">
        {marks.map((m) =>
          m.guess ? (
            <line
              key={`l${m.id}`}
              x1={`${m.target.x * 100}%`}
              y1={`${m.target.y * 100}%`}
              x2={`${Math.min(Math.max(m.guess.x, 0), 1) * 100}%`}
              y2={`${Math.min(Math.max(m.guess.y, 0), 1) * 100}%`}
            />
          ) : null,
        )}
      </svg>
      {marks.map((m) => (
        <span key={m.id} className="train-target" style={{ left: `${m.target.x * 100}%`, top: `${m.target.y * 100}%` }} />
      ))}
      <div ref={dot} className="gaze-live" />
    </div>
  );
}
