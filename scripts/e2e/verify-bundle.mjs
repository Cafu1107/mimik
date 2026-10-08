// Verifies that every frontend file embedded in a built Mimik.exe decodes to
// exactly what is in dist/. Runs the app's own `--verify-assets` self-check,
// which opens no window, so it also works on headless CI machines.
//
//   node scripts/e2e/verify-bundle.mjs [path/to/mimik.exe]
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..');
const exe = resolve(process.argv[2] ?? join(root, 'src-tauri', 'target', 'release', 'mimik.exe'));
const dist = join(root, 'dist');

const child = spawn(exe, ['--verify-assets', dist], { stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', (d) => process.stdout.write(d));
child.stderr.on('data', (d) => process.stderr.write(d));
const timer = setTimeout(() => {
  console.error('verification timed out');
  child.kill();
  process.exit(1);
}, 120_000);
child.on('error', (e) => {
  console.error(`could not start ${exe}: ${e.message}`);
  process.exit(1);
});
child.on('exit', (code) => {
  clearTimeout(timer);
  process.exit(code ?? 1);
});
