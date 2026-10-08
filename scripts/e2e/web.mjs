// End-to-end test of the full vision pipeline in headless Chrome with a fake camera:
// camera → MediaPipe → head pose → UI, plus the calibration wizard's failure path.
//
//   npm run e2e                        (Chrome's built-in synthetic camera, no face)
//   FACE_VIDEO=face.mjpeg npm run e2e  (a .mjpeg/.y4m clip of a still face)
//
// CHROME can point at a Chrome/Edge binary; defaults to the usual Windows paths.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { connect, sleep } from './cdp.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const video = process.env.FACE_VIDEO ? resolve(process.env.FACE_VIDEO) : null;
const chromePath =
  process.env.CHROME ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find(existsSync);
if (!chromePath) throw new Error('Set CHROME to a Chrome or Edge binary');

const port = 1420;
const debugPort = 9341;
const profile = mkdtempSync(join(tmpdir(), 'mimik-e2e-'));
const failures = [];
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures.push(label);
};

const vite = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(port), '--strictPort'], {
  cwd: root,
  stdio: 'ignore',
});
const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    ...(video ? [`--use-file-for-fake-video-capture=${video}`] : []),
    '--window-size=1280,860',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const errors = [];
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://localhost:${port}/`)).ok) break;
    } catch {
      /* starting */
    }
    await sleep(500);
  }
  const c = await connect(debugPort);
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  c.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      const text = m.params.args.map((a) => a.value ?? a.description).join(' ');
      // MediaPipe prints this informational line through console.error.
      if (!text.includes('XNNPACK')) errors.push(text);
    }
  });
  await c.send('Page.navigate', { url: `http://localhost:${port}/` });
  await sleep(3000);
  await c.evaluate(`localStorage.setItem('mimik.settings.v1', JSON.stringify({ lang: 'tr' }))`);
  await c.send('Page.reload');
  await sleep(3000);

  check(await c.evaluate(`!!document.querySelector('.welcome')`), 'welcome screen on first run');
  await c.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Kamerayı aç')).click()`);

  let st = {};
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    st = await c.evaluate(`(() => { const m = window.__mimik; const r = m.runtime.getState(); const f = m.controller.last; return { camera: r.camera, error: r.cameraError, delegate: r.delegate, view: r.view, frames: !!f, face: !!f?.face, blend: Object.keys(f?.blendshapes ?? {}).length }; })()`);
    if (st.camera === 'error' || (st.camera === 'ready' && st.frames && (!video || st.face))) break;
  }
  check(st.camera === 'ready', 'camera and model ready', `delegate ${st.delegate}, error ${st.error}`);
  check(st.frames, 'frames are processed');
  check(st.view === 'setup', 'onboarding opens setup');
  if (video) {
    check(st.face, 'face detected');
    check(st.blend === 52, '52 blendshapes per frame', String(st.blend));
  }
  if (video) {
    // Eye features: 42 head-aligned landmarks, angles, pose, look scores and two 10×6 eye images.
    const feats = await c.evaluate(`(() => { const f = window.__mimik.controller.last?.gazeFeatures; if (!f) return null; const p = f.slice(140); return { n: f.length, finite: f.every(Number.isFinite), patchMin: Math.min(...p), patchMax: Math.max(...p) }; })()`);
    check(feats?.n === 260 && feats.finite, 'eye features computed (260)', JSON.stringify(feats));
    check(feats && feats.patchMin === 0 && feats.patchMax === 1, 'eye images sampled and equalized');
  }

  // Eye calibration (default source): a still face must be rejected, not "calibrated".
  await c.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Göz kalibrasyonunu başlat')).click()`);
  await sleep(1500);
  check(await c.evaluate(`!!document.querySelector('.gaze-layer .gaze-dot')`), 'eye calibration shows full-screen targets');
  await sleep(23_500);
  check(await c.evaluate(`!document.querySelector('.gaze-layer')`), 'eye calibration finishes and closes');
  const gazeNotice = await c.evaluate(`[...document.querySelectorAll('.notice')].map((n) => n.textContent).join(' ')`);
  check(/takip etmedi|görülemedi/i.test(gazeNotice), 'still eyes are rejected with a clear message', gazeNotice.slice(0, 80));
  check(await c.evaluate(`window.__mimik.settings.getState().gazeModel === null`), 'no eye model saved from a failed calibration');

  // Eye training: real mouse clicks become labelled samples.
  await c.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Göz eğitimi')).click()`);
  await sleep(800);
  check(await c.evaluate(`!!document.querySelector('.gaze-layer.training')`), 'eye training opens');
  const sampleText = () => c.evaluate(`document.querySelector('.train-text .mono')?.textContent ?? ''`);
  const before = await sampleText();
  for (const [x, y] of [[200, 150], [900, 160], [500, 500], [1100, 700], [150, 650]]) {
    await sleep(900);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
  }
  await sleep(600);
  const after = await sampleText();
  const num = (s) => Number((s.match(/\d+/) ?? ['0'])[0]);
  check(num(after) > num(before), 'training clicks add samples', `${before} -> ${after}`);
  check(await c.evaluate(`document.querySelectorAll('.train-target').length`) >= 1, 'training shows click feedback');
  await c.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(400);
  check(await c.evaluate(`!document.querySelector('.gaze-layer') && window.__mimik.runtime.getState().busy === null`), 'eye training closes cleanly');

  // Head range calibration.
  await c.evaluate(`[...document.querySelectorAll('.segmented button')].find((b) => b.textContent.trim() === 'Baş').click()`);
  await sleep(300);
  await c.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Aralığı ölç')).click()`);
  await sleep(500);
  check(await c.evaluate(`window.__mimik.runtime.getState().busy === 'calibration'`), 'calibration wizard runs');
  await sleep(15_000);
  const notice = await c.evaluate(`[...document.querySelectorAll('.notice')].map((n) => n.textContent).join(' ')`);
  check(/kameraya bak|çok küçük/i.test(notice), 'still input is rejected with a clear message', notice.slice(0, 80));
  check(await c.evaluate(`window.__mimik.runtime.getState().busy === null`), 'wizard releases the camera');

  for (const view of ['home', 'gestures', 'speak', 'practice', 'settings']) {
    await c.evaluate(`window.__mimik.runtime.setState({ view: '${view}' })`);
    await sleep(700);
    check(await c.evaluate(`!!document.querySelector('.view h1')`), `view renders: ${view}`);
  }
  c.close();
} catch (e) {
  failures.push(String(e));
  console.error(e);
} finally {
  chrome.kill();
  vite.kill();
  await sleep(500);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* Chrome may still hold files briefly */
  }
}
check(errors.length === 0, 'no uncaught errors', errors.slice(0, 3).join(' | '));
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll checks passed');
process.exit(failures.length ? 1 : 0);
