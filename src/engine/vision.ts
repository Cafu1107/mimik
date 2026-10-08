import { FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';

export type CameraError = 'denied' | 'notFound' | 'inUse' | 'model' | 'lost' | 'unknown';

export interface VisionFrame {
  result: FaceLandmarkerResult;
  /** performance.now() of the frame, ms. */
  t: number;
  video: HTMLVideoElement;
}

const BASE = import.meta.env.BASE_URL;
const WASM = `${BASE}mediapipe`;
const MODEL = `${BASE}models/face_landmarker.task`;

export function classifyCameraError(e: unknown): CameraError {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'notFound';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'inUse';
  return 'unknown';
}

/**
 * Camera + MediaPipe Face Landmarker, entirely on-device. Frames are pulled
 * with requestVideoFrameCallback, so detection runs exactly once per new
 * camera frame and never piles up.
 */
export class Vision {
  readonly video: HTMLVideoElement;
  private landmarker: FaceLandmarker | null = null;
  private loading: Promise<FaceLandmarker> | null = null;
  private stream: MediaStream | null = null;
  private running = false;
  private lastTs = 0;
  private gpuFailures = 0;
  private frameHandle = 0;
  delegate: 'GPU' | 'CPU' | null = null;
  onFrame: ((f: VisionFrame) => void) | null = null;
  onLost: (() => void) | null = null;

  constructor() {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.autoplay = true;
    v.setAttribute('aria-hidden', 'true');
    // Kept in the document (some engines pause detached videos) but invisible.
    Object.assign(v.style, {
      position: 'fixed',
      width: '2px',
      height: '2px',
      opacity: '0',
      pointerEvents: 'none',
      left: '0',
      top: '0',
    });
    document.body.appendChild(v);
    this.video = v;
  }

  /** Loads the model once. GPU first, CPU if the GPU path is unavailable. */
  load(): Promise<FaceLandmarker> {
    if (this.landmarker) return Promise.resolve(this.landmarker);
    if (!this.loading) {
      this.loading = (async () => {
        const fileset = await FilesetResolver.forVisionTasks(WASM);
        const make = (delegate: 'GPU' | 'CPU') =>
          FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL, delegate },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        try {
          this.landmarker = await make('GPU');
          this.delegate = 'GPU';
        } catch (e) {
          console.warn('[mimik] GPU delegate unavailable, using CPU', e);
          this.landmarker = await make('CPU');
          this.delegate = 'CPU';
        }
        return this.landmarker;
      })();
      this.loading.catch(() => {
        this.loading = null;
      });
    }
    return this.loading;
  }

  async devices(): Promise<MediaDeviceInfo[]> {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === 'videoinput');
    } catch {
      return [];
    }
  }

  /** Starts (or restarts) the camera. Throws a CameraError string on failure. */
  async start(deviceId: string | null): Promise<void> {
    this.stop();
    try {
      await this.load();
    } catch (e) {
      console.error('[mimik] model failed to load', e);
      throw 'model' satisfies CameraError;
    }
    if (!navigator.mediaDevices?.getUserMedia) throw 'unknown' satisfies CameraError;
    const base: MediaTrackConstraints = {
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30 },
    };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { ...base, deviceId: { exact: deviceId } } : { ...base, facingMode: 'user' },
        audio: false,
      });
    } catch (e) {
      // A remembered camera may have been unplugged: fall back to any camera.
      if (deviceId && classifyCameraError(e) === 'notFound') return this.start(null);
      throw classifyCameraError(e);
    }
    const track = this.stream.getVideoTracks()[0];
    track?.addEventListener('ended', () => {
      if (this.running) {
        this.stop();
        this.onLost?.();
      }
    });
    this.video.srcObject = this.stream;
    try {
      await this.video.play();
    } catch (e) {
      this.stop();
      throw classifyCameraError(e);
    }
    this.running = true;
    this.schedule();
  }

  get deviceId(): string | null {
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId ?? null;
  }

  get active(): boolean {
    return this.running;
  }

  stop(): void {
    this.running = false;
    if (this.frameHandle && 'cancelVideoFrameCallback' in this.video) {
      this.video.cancelVideoFrameCallback(this.frameHandle);
    }
    this.frameHandle = 0;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private schedule(): void {
    if (!this.running) return;
    this.frameHandle = this.video.requestVideoFrameCallback(() => this.process());
  }

  private process(): void {
    if (!this.running) return;
    const lm = this.landmarker;
    const v = this.video;
    if (lm && v.readyState >= 2 && v.videoWidth > 0) {
      // MediaPipe requires strictly increasing timestamps.
      const t = performance.now();
      const ts = Math.max(Math.round(t), this.lastTs + 1);
      this.lastTs = ts;
      try {
        const result = lm.detectForVideo(v, ts);
        this.gpuFailures = 0;
        this.onFrame?.({ result, t, video: v });
      } catch (e) {
        console.error('[mimik] detection failed', e);
        // A lost GPU context makes every call fail: rebuild on the CPU.
        if (++this.gpuFailures >= 3 && this.delegate === 'GPU') this.rebuildOnCpu();
      }
    }
    this.schedule();
  }

  private rebuildOnCpu(): void {
    const old = this.landmarker;
    this.landmarker = null;
    this.gpuFailures = 0;
    (async () => {
      try {
        const fileset = await FilesetResolver.forVisionTasks(WASM);
        this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
        this.delegate = 'CPU';
        this.lastTs = 0;
      } catch (e) {
        console.error('[mimik] CPU fallback failed', e);
      }
      try {
        old?.close();
      } catch {
        /* already gone */
      }
    })();
  }
}
