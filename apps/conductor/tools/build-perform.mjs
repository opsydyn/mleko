// Keep offline repacking available without accepting a stale shared control.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const hardware = fileURLToPath(new URL('../hardware/', import.meta.url));
if (existsSync(hardware + 'node_modules/.bin/tsc')) {
  execFileSync('npm', ['run', 'build'], { cwd: hardware, stdio: 'inherit' });
}
for (const row of readFileSync(hardware + 'bundle.sha256', 'utf8').trimEnd().split('\n')) {
  const [expected, path] = row.split('  ');
  const actual = createHash('sha256').update(readFileSync(hardware + path)).digest('hex');
  if (actual !== expected) {
    throw new Error('Changed hardware input ' + path + '. Run npm run setup and npm run build.');
  }
}
process.argv.push('--live-only');
await import('./pack-carbon.mjs');
