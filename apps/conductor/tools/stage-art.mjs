// Embed the original visual score and all three relative dependencies.
// The compiler, linker and common analysis helpers are already in Carbon.
import { readFileSync } from 'node:fs';
import { createCarbonStageArt } from '../src/carbon-stage-art.mjs';
import { makeEntityMesh } from '../src/entity/geometry.mjs';
import { sampleSurface } from '../src/choreography/surface.mjs';
import { createWeave } from '../weave/src/weave.mjs';

export function stageArtBundle() {
  const files = {};
  for (const name of ['Moire', 'Ice', 'Midway', 'Taffeta']) {
    const path = name + '.mleko';
    files[path] = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  }
  const quoted = JSON.stringify(files).replaceAll('<', '\\u003c');
  return [makeEntityMesh, sampleSurface, createWeave,
    'const stageVisualScores = ' + quoted + ';', createCarbonStageArt].join('\n');
}
