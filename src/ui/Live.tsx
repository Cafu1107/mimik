import { useRef } from 'react';
import { thresholds } from '../engine/detector';
import { activation } from '../engine/gestures';
import type { GestureId } from '../engine/types';
import { useSettings } from '../state/settings';
import { token } from './draw';
import { useCanvasSize, useFrame } from './hooks';

/** Activation shown at the right end of a meter (the user's peak is 1.0). */
const METER_MAX = 1.5;

/**
 * Live bar for one expression: fill = current level relative to the user's own
 * peak, tick = trigger point. Updated straight from the frame loop, no re-renders.
 */
export function LiveMeter({ gesture, label, detail }: { gesture: GestureId; label?: string; detail?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const tick = useRef<HTMLDivElement>(null);

  useFrame((f) => {
    if (!root.current || !fill.current || !tick.current) return;
    const s = useSettings.getState();
    const level = f.values ? activation(f.values[gesture], s.profiles[gesture]) : 0;
    const state = f.states.find((st) => st.gesture === gesture);
    const on = state?.on ?? thresholds(s.sensitivity).on;
    fill.current.style.transform = `scaleX(${Math.min(level / METER_MAX, 1).toFixed(3)})`;
    tick.current.style.left = `calc(${((on / METER_MAX) * 100).toFixed(1)}% - 1px)`;
    const phase = state?.phase ?? 'idle';
    if (root.current.dataset.phase !== phase) root.current.dataset.phase = phase;
  });

  return (
    <div className="meter" ref={root} data-phase="idle">
      {label && (
        <div className="meter-head">
          <b>{label}</b>
          {detail && <span>{detail}</span>}
        </div>
      )}
      <div className="meter-track">
        <div className="meter-fill" ref={fill} />
        <div className="meter-tick" ref={tick} />
      </div>
    </div>
  );
}

/** Head position inside the comfortable range (box = ±1), with the joystick dead zone. */
export function PointerPad() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useRef({ at: -Infinity, line: '', ink: '', accent: '', dot: '' });
  useCanvasSize(canvas);

  useFrame((f) => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    // Theme colours, refreshed every couple of seconds (cheap and follows theme changes).
    if (f.t - colors.current.at > 2000) {
      colors.current = {
        at: f.t,
        line: token('--line-strong'),
        ink: token('--ink-3'),
        accent: token('--accent'),
        dot: token('--accent-ink'),
      };
    }
    const { line, ink, accent, dot } = colors.current;
    const w = c.width;
    const h = c.height;
    const dpr = window.devicePixelRatio || 1;
    const settings = useSettings.getState();
    if (settings.pointerSource === 'eyes' && settings.gazeModel) {
      // Eye mode: the box is the screen, the dot is where the gaze lands.
      const bw = w * 0.86;
      const bh = bw * (9 / 16);
      const bx = (w - bw) / 2;
      const by = (h - bh) / 2;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeStyle = line;
      ctx.setLineDash([]);
      ctx.strokeRect(bx, by, bw, bh);
      if (!f.gaze) return;
      const gx = bx + Math.max(0, Math.min(1, f.gaze.x)) * bw;
      const gy = by + Math.max(0, Math.min(1, f.gaze.y)) * bh;
      ctx.beginPath();
      ctx.arc(gx, gy, 7 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = dot;
      ctx.stroke();
      return;
    }
    const span = 1.4; // pad edge = 140% of the comfortable range
    const box = (w / 2) * (1 / span);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = line;
    ctx.setLineDash([4 * dpr, 4 * dpr]);
    ctx.strokeRect(w / 2 - box, h / 2 - box, box * 2, box * 2);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2 - 8 * dpr);
    ctx.lineTo(w / 2, h / 2 + 8 * dpr);
    ctx.moveTo(w / 2 - 8 * dpr, h / 2);
    ctx.lineTo(w / 2 + 8 * dpr, h / 2);
    ctx.strokeStyle = ink;
    ctx.stroke();
    if (useSettings.getState().pointerMode === 'joystick') {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, box * 0.18, 0, Math.PI * 2);
      ctx.strokeStyle = line;
      ctx.stroke();
    }
    if (!f.face) return;
    const x = w / 2 + Math.max(-span, Math.min(span, f.offset.x)) * box;
    const y = h / 2 + Math.max(-span, Math.min(span, f.offset.y)) * box;
    ctx.beginPath();
    ctx.arc(x, y, 8 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = dot;
    ctx.stroke();
  });

  return (
    <div className="pad">
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}
