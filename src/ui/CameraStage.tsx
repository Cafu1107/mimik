import { ArrowClockwiseIcon, VideoCameraIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { controller } from '../engine/controller';
import { FrameLight, HintFilter, measureHint, type CameraHint } from '../engine/conditions';
import type { GestureId } from '../engine/types';
import { useT } from '../i18n';
import { useRuntime } from '../state/runtime';
import { useSettings } from '../state/settings';
import { drawStage } from './draw';
import { useCanvasSize, useFrame } from './hooks';

/** How often light and distance are checked; one tiny read-back each time. */
const HINT_EVERY_MS = 500;
/** Debounce before "show your face" appears, so a blink-length dropout stays quiet. */
const NO_FACE_DELAY_MS = 700;

export function CameraStage({
  highlight,
  children,
  compact = false,
}: {
  highlight?: GestureId | null;
  children?: ReactNode;
  compact?: boolean;
}) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const info = useRef<HTMLSpanElement>(null);
  const camera = useRuntime((s) => s.camera);
  const error = useRuntime((s) => s.cameraError);
  const delegate = useRuntime((s) => s.delegate);
  const [noFace, setNoFace] = useState(false);
  const [hint, setHint] = useState<CameraHint | null>(null);
  const light = useRef<FrameLight>(null);
  const hints = useRef<HintFilter>(null);
  const lastHint = useRef(0);
  const lastFace = useRef(performance.now());
  const lastInfo = useRef(0);
  const opts = useRef({ highlight });
  opts.current.highlight = highlight;
  useCanvasSize(canvas);

  // Never leave a stale frame on screen once the camera is gone.
  useEffect(() => {
    if (camera === 'ready') return;
    const c = canvas.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    hints.current = null;
    setHint(null);
  }, [camera]);

  useFrame((f) => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    drawStage(ctx, c.width, c.height, controller.video, f, window.devicePixelRatio || 1, {
      highlight: opts.current.highlight,
      contours: !compact,
      video: useSettings.getState().showVideo,
    });
    if (f.face) lastFace.current = f.t;
    const missing = f.t - lastFace.current > NO_FACE_DELAY_MS;
    if (missing !== noFace) setNoFace(missing);
    if (!compact && f.t - lastHint.current > HINT_EVERY_MS && controller.video) {
      lastHint.current = f.t;
      light.current ??= new FrameLight();
      hints.current ??= new HintFilter();
      const now = hints.current.update(measureHint(light.current.read(controller.video), f.landmarks), f.t);
      if (now !== hint) setHint(now);
    }
    if (info.current && f.t - lastInfo.current > 500) {
      lastInfo.current = f.t;
      info.current.textContent = `${Math.round(f.fps)} fps`;
    }
  });

  return (
    <div className="stage">
      <canvas ref={canvas} aria-hidden="true" />
      {camera === 'loading' && (
        <>
          <div className="stage-skeleton" />
          <div className="stage-center">
            <p>{t('camera.loading')}</p>
          </div>
        </>
      )}
      {camera === 'idle' && (
        <div className="stage-center">
          <VideoCameraIcon size={compact ? 24 : 36} />
          {!compact && <p>{t('camera.off')}</p>}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void controller.startCamera()}>
            {t('camera.start')}
          </button>
        </div>
      )}
      {camera === 'error' && (
        <div className="stage-center" role="alert">
          <WarningCircleIcon size={compact ? 24 : 36} />
          {!compact && <p>{t(`camera.error.${error ?? 'unknown'}`)}</p>}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void controller.startCamera()}>
            <ArrowClockwiseIcon size={16} weight="bold" />
            {t('camera.retry')}
          </button>
        </div>
      )}
      {camera === 'ready' && noFace && !compact && <div className="stage-toast">{t('camera.noFace')}</div>}
      {camera === 'ready' && !compact && (
        <div className="stage-hint" role="status">
          {hint && <span>{t(`camera.hint.${hint}`)}</span>}
        </div>
      )}
      {camera === 'ready' && !compact && (
        <div className="stage-chip mono">
          {delegate && <span>{delegate}</span>}
          <span ref={info} />
        </div>
      )}
      {children}
    </div>
  );
}
