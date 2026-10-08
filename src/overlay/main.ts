import { listen } from '@tauri-apps/api/event';
import type { Hud } from '../engine/controller';

/**
 * Transparent, click-through window over the whole screen. It draws one ring
 * around the real cursor so the user always sees what Mimik is about to do:
 * the ring fills while a click charges, flashes when it fires, and shows
 * scroll, drag and pause states. Coordinates arrive in physical pixels.
 */

const ACCENT = '#c6f135';
const INK = '#14170a';
const GREY = '#b9bec6';
const FLASH_MS = 320;
/** The main window streams HUD updates at ~30 Hz; silence means control stopped. */
const STALE_MS = 800;

const canvas = document.getElementById('ring') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

let cursor: [number, number] | null = null;
let hud: Hud | null = null;
let hudAt = 0;
let radius = 22;
const flashes: { x: number; y: number; t0: number }[] = [];

function resize(): void {
  canvas.width = Math.round(innerWidth * devicePixelRatio);
  canvas.height = Math.round(innerHeight * devicePixelRatio);
}
addEventListener('resize', resize);
resize();

void listen<[number, number]>('mimik://cursor', (e) => {
  cursor = e.payload;
});
void listen<Hud>('mimik://hud', (e) => {
  hud = e.payload;
  hudAt = performance.now();
  if (e.payload.flash && cursor) flashes.push({ x: cursor[0], y: cursor[1], t0: hudAt });
});

function ring(
  x: number,
  y: number,
  r: number,
  color: string,
  width: number,
  dpr: number,
  dash?: number[],
  alpha = 1,
): void {
  ctx.setLineDash(dash ?? []);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = INK;
  ctx.globalAlpha = 0.55 * alpha;
  ctx.lineWidth = width + 3 * dpr;
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

function arc(x: number, y: number, r: number, progress: number, width: number, dpr: number): void {
  if (progress <= 0) return;
  const start = -Math.PI / 2;
  const end = start + Math.PI * 2 * Math.min(progress, 1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y, r, start, end);
  ctx.strokeStyle = INK;
  ctx.lineWidth = width + 4 * dpr;
  ctx.stroke();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function chevron(x: number, y: number, dir: 1 | -1, dpr: number): void {
  const s = 7 * dpr;
  ctx.beginPath();
  ctx.moveTo(x - s, y + dir * s * 0.5);
  ctx.lineTo(x, y - dir * s * 0.5);
  ctx.lineTo(x + s, y + dir * s * 0.5);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6 * dpr;
  ctx.stroke();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 3 * dpr;
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function draw(now: number): void {
  const dpr = devicePixelRatio || 1;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const h = hud;
  if (!cursor || !h || now - hudAt > STALE_MS) {
    flashes.length = 0;
    requestAnimationFrame(draw);
    return;
  }
  const [x, y] = cursor;
  // The ring tightens while an expression forms: "holding still, about to click".
  const target = (h.frozen ? 18 : 22) * dpr;
  radius += (target - radius) * 0.25;

  if (h.state === 'paused') {
    ring(x, y, radius, GREY, 2.5 * dpr, dpr);
    ctx.fillStyle = GREY;
    const bx = x + radius + 6 * dpr;
    const by = y - radius - 2 * dpr;
    ctx.fillRect(bx, by, 4 * dpr, 12 * dpr);
    ctx.fillRect(bx + 7 * dpr, by, 4 * dpr, 12 * dpr);
  } else if (!h.face) {
    ring(x, y, radius, GREY, 2.5 * dpr, dpr, [5 * dpr, 5 * dpr]);
  } else {
    ring(x, y, radius, ACCENT, (h.drag ? 4 : 2.5) * dpr, dpr);
    arc(x, y, radius, h.progress, 6 * dpr, dpr);
    arc(x, y, radius - 9 * dpr, h.dwell, 4 * dpr, dpr);
    if (h.drag) {
      ctx.beginPath();
      ctx.arc(x, y, 6 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = ACCENT;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
    }
    if (h.scroll) {
      chevron(x, y - radius - 12 * dpr, 1, dpr);
      chevron(x, y + radius + 12 * dpr, -1, dpr);
    }
  }

  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    const p = (now - f.t0) / FLASH_MS;
    if (p >= 1) {
      flashes.splice(i, 1);
      continue;
    }
    const r = reduceMotion.matches ? radius : radius + p * 26 * dpr;
    ring(f.x, f.y, r, ACCENT, 4 * dpr, dpr, undefined, 1 - p);
  }
  requestAnimationFrame(draw);
}

requestAnimationFrame(draw);
