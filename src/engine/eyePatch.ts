import { EYE_CONTOURS, PATCH_H, PATCH_W } from './gaze';

interface Point {
  x: number;
  y: number;
}

/**
 * Rank-based histogram equalization: each pixel becomes its brightness rank
 * (0 darkest … 1 brightest). Makes eye patches insensitive to lighting and
 * camera exposure while keeping where the dark iris sits.
 */
export function rankNormalize(values: ArrayLike<number>, out = new Float32Array(values.length)): Float32Array {
  const n = values.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => values[a] - values[b]);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && values[idx[j + 1]] === values[idx[i]]) j++;
    const r = n > 1 ? (i + j) / 2 / (n - 1) : 0.5; // ties share their average rank
    for (let k = i; k <= j; k++) out[idx[k]] = r;
    i = j + 1;
  }
  return out;
}

/** Axis-aligned crop around one eye in video pixels, with the patch's 10:6 shape. */
export function eyeBox(lm: ArrayLike<Point>, contour: number[], vw: number, vh: number) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const i of contour) {
    const p = lm[i];
    if (!p) return null;
    minX = Math.min(minX, p.x * vw);
    maxX = Math.max(maxX, p.x * vw);
    minY = Math.min(minY, p.y * vh);
    maxY = Math.max(maxY, p.y * vh);
  }
  const w = Math.max(maxX - minX, 4) * 1.2;
  const h = (w * PATCH_H) / PATCH_W;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return { sx: cx - w / 2, sy: cy - h / 2, sw: w, sh: h };
}

/**
 * Samples both eyes as 10×6 grey patches from the current video frame
 * (WebGazer's eye features). One tiny canvas, one pixel read per frame.
 */
export class EyePatchSampler {
  private ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
  private grey = new Float32Array(PATCH_W * PATCH_H);

  private context() {
    if (this.ctx) return this.ctx;
    const w = PATCH_W;
    const h = PATCH_H * 2;
    if (typeof OffscreenCanvas !== 'undefined') {
      this.ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    } else if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      this.ctx = c.getContext('2d', { willReadFrequently: true });
    }
    return this.ctx;
  }

  sample(video: HTMLVideoElement, lm: ArrayLike<Point>): Float32Array | null {
    const ctx = this.context();
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!ctx || !vw || !vh || lm.length < 478) return null;
    const right = eyeBox(lm, EYE_CONTOURS.right, vw, vh);
    const left = eyeBox(lm, EYE_CONTOURS.left, vw, vh);
    if (!right || !left) return null;
    ctx.imageSmoothingEnabled = true;
    try {
      ctx.drawImage(video, right.sx, right.sy, right.sw, right.sh, 0, 0, PATCH_W, PATCH_H);
      ctx.drawImage(video, left.sx, left.sy, left.sw, left.sh, 0, PATCH_H, PATCH_W, PATCH_H);
      const px = ctx.getImageData(0, 0, PATCH_W, PATCH_H * 2).data;
      const out = new Float32Array(PATCH_W * PATCH_H * 2);
      for (let eye = 0; eye < 2; eye++) {
        const base = eye * PATCH_W * PATCH_H;
        for (let i = 0; i < PATCH_W * PATCH_H; i++) {
          const o = (base + i) * 4;
          this.grey[i] = 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];
        }
        out.set(rankNormalize(this.grey), base);
      }
      return out;
    } catch {
      return null;
    }
  }
}
