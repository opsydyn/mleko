import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeEngine } from '../../src/engine.mjs';

export const read = (file, encoding = 'utf8') =>
  readFile(new URL('../../' + file, import.meta.url), encoding);

export const engine = await makeEngine(
  await read('dist/mleko.wasm', null),
  JSON.parse(await read('assets/track.json'))
);
export const { wasm } = engine;
export const score = await read('Taffeta.mleko');

// Exercise the same compiler and active plan as the dashboard.
export function compile(source) {
  const result = engine.compile(source);
  if (!result.ok) return result;
  assert.equal(result.kind, 'weave');
  assert.equal(engine.current, result);
  return result.weave;
}
