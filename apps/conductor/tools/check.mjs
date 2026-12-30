// Check multiple scores without a browser. This is the same compiler entry
// point and runtime validation as the player's draft preview.
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from './project.mjs';

function diagnostic(path, problem) {
  const file =
    problem.file && problem.file !== basename(path) ? join(dirname(path), problem.file) : path;
  const location = problem.line ? `:${problem.line}:${problem.column}` : '';
  // The player's diagnostic for an imported module already has a location.
  // Replace it with a clickable path relative to the CLI invocation.
  const prefix = problem.file + location + ' · ';
  const message = problem.message.startsWith(prefix)
    ? problem.message.slice(prefix.length)
    : problem.message;
  return `${file}${location}: ${message}`;
}

export async function checkScores(files, output = console) {
  if (!files.length) {
    output.error('Usage: node tools/check.mjs <score.mleko> [...]');
    return 2;
  }
  const binary = readFileSync(new URL('../dist/mleko.wasm', import.meta.url));
  const engine = await makeEngine(binary, { events: [], kicks: [] });
  let status = 0;
  for (const path of files) {
    try {
      const project = loadProject(engine, path);
      const record = engine.check(project.source, project);
      if (!record.ok) {
        output.error(diagnostic(path, record));
        status = 1;
        continue;
      }
      const routes = record.routes;
      const details = record.kind === 'carbon'
        ? ['·', record.keys.length, 'keys ·', routes.length, 'routes ·', record.reactions.length, 'reactions', ...(record.projections ? ['·',record.projections.length,'visual patches'] : []), ...(record.controls ? ['·',record.controls.length,'external controls'] : []), ...(record.gestures ? ['·',record.gestures.length,'gesture points'] : [])]
        : routes
        ? ['·', routes.operations, 'operations →', routes.targets.join(', ')]
        : [];
      const count = record.imports?.length;
      if (count) details.push('·', count, count === 1 ? 'import' : 'imports');
      output.log(path, '·', record.kind, '·', record.title, ...details);
    } catch (error) {
      output.error(diagnostic(path, error));
      status = 1;
    }
  }
  return status;
}

if (import.meta.main) process.exitCode = await checkScores(process.argv.slice(2));
