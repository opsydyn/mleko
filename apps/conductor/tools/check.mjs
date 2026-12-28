// Check multiple scores without a browser. This is the same compiler entry
// point and runtime validation as the player's draft preview.
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
const binary = readFileSync(new URL('../dist/mleko.wasm', import.meta.url));
const engine = await makeEngine(binary, { events: [], kicks: [] });
const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: node tools/check.mjs <score.mleko> [...]');
  process.exitCode = 2;
}
for (const path of files) {
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
    const record = engine.check(source);
    if (!record.ok) {
      console.error(`${path}:${record.line}:${record.column}: ${record.message}`);
      process.exitCode = 1;
    } else {
      const routes = record.routes;
      const details = routes
        ? ['·', routes.operations, 'operations →', routes.targets.join(', ')]
        : [];
      console.log(path, '·', record.kind, '·', record.title, ...details);
    }
  } catch (error) {
    console.error(path, error.message);
    process.exitCode = 1;
  }
}
