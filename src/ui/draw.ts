import { FaceLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Frame } from '../engine/controller';
import type { GestureId } from '../engine/types';

interface Connection {
  start: number;
  end: number;
}

const BROWS = [...FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW, ...FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW];
const LIPS = FaceLandmarker.FACE_LANDMARKS_LIPS;
// MediaPipe's LEFT_EYE is the person's own left eye.
const LEFT_EYE = FaceLandmarker.FACE_LANDMARKS_LEFT_EYE;
const RIGHT_EYE = FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE;

/** Face region that moves for each expression, highlighted during the scan. */
export const REGIONS: Record<GestureId, Connection[]> = {
  browRaise: BROWS,
  browDown: BROWS,
  jawOpen: LIPS,
  smile: LIPS,
  pucker: LIPS,
  mouthLeft: LIPS,
  mouthRight: LIPS,
  winkLeft: LEFT_EYE,
  winkRight: RIGHT_EYE,
  eyesClosed: [...LEFT_EYE, ...RIGHT_EYE],
};

const CONTOURS = FaceLandmarker.FACE_LANDMARKS_CONTOURS;
const MESH = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
const NOSE_TIP = 1;
const ACCENT = '#c6f135';

export interface StageOptions {
  highlight?: GestureId | null;
  /** Thin face outline; off in the compact panel to keep it calm. */
  contours?: boolean;
  /** false = hide the camera image and draw the full face mesh instead. */
  video?: boolean;
}

/** Draws the mirrored camera image ("cover" fit) with the face mesh on top. */
export function drawStage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  video: HTMLVideoElement | null,
  frame: Frame | null,
  dpr: number,
  opts: StageOptions = {},
): void {
  ctx.clearRect(0, 0, w, h);
  if (!video || video.videoWidth === 0) return;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = (w - dw) / 2;
  const dy = (h - dh) / 2;

  ctx.save();
  // Mirror so the image behaves like a mirror: move right, see it move right.
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  const showVideo = opts.video !== false;
  if (showVideo) {
    ctx.globalAlpha = 0.92;
    ctx.drawImage(video, dx, dy, dw, dh);
    ctx.globalAlpha = 1;
  }

  const lm = frame?.landmarks;
  if (lm) {
    const px = (p: NormalizedLandmark) => dx + p.x * dw;
    const py = (p: NormalizedLandmark) => dy + p.y * dh;
    const stroke = (conns: Connection[]) => {
      ctx.beginPath();
      for (const c of conns) {
        const a = lm[c.start];
        const b = lm[c.end];
        if (!a || !b) continue;
        ctx.moveTo(px(a), py(a));
        ctx.lineTo(px(b), py(b));
      }
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    if (!showVideo) {
      ctx.strokeStyle = 'rgba(238, 240, 235, 0.16)';
      ctx.lineWidth = 1 * dpr;
      stroke(MESH);
    }
    if (opts.contours !== false || !showVideo) {
      ctx.strokeStyle = 'rgba(198, 241, 53, 0.45)';
      ctx.lineWidth = 1.25 * dpr;
      stroke(CONTOURS);
    }
    if (opts.highlight) {
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 3.5 * dpr;
      ctx.shadowColor = 'rgba(198, 241, 53, 0.8)';
      ctx.shadowBlur = 14 * dpr;
      stroke(REGIONS[opts.highlight]);
      ctx.shadowBlur = 0;
    }
    const nose = lm[NOSE_TIP];
    if (nose) {
      ctx.fillStyle = ACCENT;
      ctx.strokeStyle = '#14170a';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(px(nose), py(nose), 5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Reads a CSS custom property from the root element. */
export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
