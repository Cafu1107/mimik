// Verifies that every frontend file embedded in a built Mimik.exe is byte-identical
// to dist/. Catches silent corruption during the build (it happened once on a
// machine with an unstable CPU), before an installer is shipped.
//
//   node scripts/e2e/verify-bundle.mjs [path/to/mimik.exe]
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { connect } from './cdp.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const exe = resolve(process.argv[2] ?? join(root, 'src-tauri', 'target', 'release', 'mimik.exe'));
const dist = join(root, 'dist');
const port = 9339;

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(dist, p).split(sep).join('/'));
  }
})(dist);

const app = spawn(exe, [], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
  stdio: 'ignore',
});
let failed = 0;
try {
  const c = await connect(port, (t) => t.type === 'page' && t.title === 'Mimik');
  for (const f of files) {
    // Tauri rewrites HTML (CSP), so HTML files are expected to differ.
    if (f.endsWith('.html')) continue;
    const want = createHash('sha256').update(readFileSync(join(dist, f))).digest('hex');
    const got = await c.evaluate(
      `fetch('/${f}').then(r => r.arrayBuffer()).then(b => crypto.subtle.digest('SHA-256', b)).then(h => [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''))`,
    );
    if (got !== want) {
      failed++;
      console.error(`MISMATCH ${f}`);
    }
  }
  c.close();
  console.log(failed ? `${failed} of ${files.length} files differ` : `OK: ${files.length} files verified`);
} catch (e) {
  failed = 1;
  console.error(e);
} finally {
  app.kill();
}
process.exit(failed ? 1 : 0);
