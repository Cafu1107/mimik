import { useEffect, useRef } from 'react';
import { controller, type Frame } from '../engine/controller';

/** Runs `fn` on every processed camera frame without re-rendering React. */
export function useFrame(fn: (f: Frame) => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => controller.subscribe((f) => ref.current(f)), []);
}

/** Keeps a canvas' backing store in sync with its CSS size × devicePixelRatio. */
export function useCanvasSize(ref: React.RefObject<HTMLCanvasElement | null>): void {
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(c.clientWidth * dpr));
      const h = Math.max(1, Math.round(c.clientHeight * dpr));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    return () => ro.disconnect();
  }, [ref]);
}
