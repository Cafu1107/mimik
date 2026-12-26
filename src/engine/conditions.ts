export type CameraHint = 'dark' | 'backlight' | 'far' | 'near';

interface Point {
  x: number;
  y: number;
}

/** A frame shrunk to a few grey pixels: enough to tell how the light falls. */
export interface GreyFrame {
  w: number;
  h: number;
  /** Brightness 0-255, row by row. */
  px: ArrayLike<number>;
}

/** Outer eye corners in the 478-point face mesh. */
const EYE_CORNERS = [33, 263] as const;
/** Eye corners this close together (share of the frame width) mean the user sits about a metre away or more. */
const FAR = 0.06;
const NEAR = 0.27;
/** Average brightness of the face below which expressions and irises drown in camera noise. */
const DARK_FACE = 45;
/** Without a face the whole frame decides; a dark wall alone must not count as a dark room. */
const DARK_ROOM = 30;
const BACKLIGHT_FACE = 90;
const BACKLIGHT_GAP = 70;

/** The one thing most worth fixing in this frame, light before distance, or null when all is well. */
export function measureHint(frame: GreyFrame | null, landmarks: ArrayLike<Point> | null): CameraHint | null {
  const a = landmarks?.[EYE_CORNERS[0]];
  const b = landmarks?.[EYE_CORNERS[1]];
  if (frame) {
    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    for (let i = 0; landmarks && i < landmarks.length; i++) {
      const p = landmarks[i];
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    let face = 0;
    let faceN = 0;
    let rest = 0;
    let restN = 0;
    for (let y = 0; y < frame.h; y++) {
      for (let x = 0; x < frame.w; x++) {
        const u = (x + 0.5) / frame.w;
        const v = (y + 0.5) / frame.h;
        const value = frame.px[y * frame.w + x];
        if (u >= minX && u <= maxX && v >= minY && v <= maxY) {
          face += value;
          faceN++;
        } else {
          rest += value;
          restN++;
        }
      }
    }
    if (faceN) {
      const f = face / faceN;
      const r = restN ? rest / restN : f;
      if (f < BACKLIGHT_FACE && r - f > BACKLIGHT_GAP) return 'backlight';
      if (f < DARK_FACE) return 'dark';
    } else if (!landmarks && restN && rest / restN < DARK_ROOM) return 'dark';
  }
  if (!a || !b) return null;
  const eyes = Math.abs(a.x - b.x);
  if (eyes > NEAR) return 'near';
  // A turned head brings the corners together too, so the height difference of a tilt is not enough: only small values count.
  if (eyes < FAR && Math.hypot(a.x - b.x, a.y - b.y) < FAR) return 'far';
  return null;
}

/** Shows a hint only once it has lasted, and drops it only once it is really gone. */
export class HintFilter {
  private shown: CameraHint | null = null;
  private candidate: CameraHint | null = null;
  private since = 0;

  constructor(
    private readonly showMs = 2500,
    private readonly hideMs = 1200,
  ) {}

  update(hint: CameraHint | null, t: number): CameraHint | null {
    if (hint !== this.candidate) {
      this.candidate = hint;
      this.since = t;
    }
    if (this.candidate !== this.shown && t - this.since >= (this.candidate ? this.showMs : this.hideMs)) {
      this.shown = this.candidate;
    }
    return this.shown;
  }
}

/** Shrinks the video to 32×24 grey pixels on one small canvas. Nothing is stored. */
export class FrameLight {
  private static readonly W = 32;
  private static readonly H = 24;
  private ctx: CanvasRenderingContext2D | null = null;
  private grey = new Float32Array(FrameLight.W * FrameLight.H);

  read(video: HTMLVideoElement): GreyFrame | null {
    if (!video.videoWidth) return null;
    if (!this.ctx) {
      const c = document.createElement('canvas');
      c.width = FrameLight.W;
      c.height = FrameLight.H;
      this.ctx = c.getContext('2d', { willReadFrequently: true });
    }
    if (!this.ctx) return null;
    try {
      this.ctx.drawImage(video, 0, 0, FrameLight.W, FrameLight.H);
      const px = this.ctx.getImageData(0, 0, FrameLight.W, FrameLight.H).data;
      for (let i = 0; i < this.grey.length; i++) {
        this.grey[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
      }
      return { w: FrameLight.W, h: FrameLight.H, px: this.grey };
    } catch {
      return null;
    }
  }
}
