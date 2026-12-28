import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createScoreDraft } from '../src/drafts.mjs';
import { createPatchSource } from '../src/patch-source.mjs';
import { createPatchPorts } from '../src/patch-ports.mjs';
import { createPatchModel } from '../src/patch-model.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const read = (name) => readFileSync(file(name));
const gates = (name) => ['trance', 'techno', 'metal', 'other'].map((g) => name + '.genre.' + g);

async function studio(entry = 'Moire.mleko') {
  const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
  const { source, ...options } = loadProject(engine, file(entry));
  const plan = engine.compile(source, options);
  assert.ok(plan.ok, plan.message);
  const base = { engine, source, options, plan };
  const draft = createScoreDraft(engine, source, options, plan);
  const edit = (text) => {
    draft.edit(options.filename, text);
    return createPatchModel(
      { base, draft, result: draft.check() },
      createPatchSource,
      createPatchPorts
    );
  };
  return { ...base, draft, edit };
}

test('only an active genre expression adds the four Track outputs to the patch', async () => {
  const { source, edit } = await studio();
  const original = edit('# song.genre.techno\n' + source);
  assert.equal(original.ports.inputs.length, 20);
  const patch = edit(original.write('ring.scatter', 'song.genre.metal * strike'));
  assert.deepEqual(patch.ports.inputs, [...gates('song'), ...original.ports.inputs]);
  assert.ok(patch.edges.some((e) => e.from === 'song.genre.metal' && e.to === 'ring.scatter'));
  for (const name of gates('song')) {
    assert.ok(patch.inputs('width').includes(name));
    assert.throws(() => patch.connect(name, 'ring.scatter:entity'), /Entity/);
    const mixed = edit(patch.connect(name, 'backdrop.q13', true));
    assert.equal(
      mixed.rows.get('backdrop.q13').expression,
      '(' + patch.rows.get('backdrop.q13').expression + ') + ' + name
    );
  }
  const restored = edit(patch.write('ring.scatter', 'strike * 0.85'));
  assert.equal(restored.source, original.source);
  assert.deepEqual(restored.ports, original.ports);
});

test('New Signal offers linked genre choices before the first gate is wired', async () => {
  const { source, options, draft, edit } = await studio();
  assert.deepEqual(edit(source).ports.genreChoices, gates('song'));
  draft.edit('Ice.mleko', options.files['Ice.mleko'].replace(/\bsong\b/g, 'deck'));
  const original = edit(source);
  assert.deepEqual(original.ports.genreChoices, gates('deck'));
  const patch = edit(original.add('isTrance', original.ports.genreChoices[0]));
  assert.deepEqual(patch.ports.genreChoices, []);
  assert.equal(patch.rows.get('isTrance').expression, 'deck.genre.trance');
  assert.ok(patch.numeric.includes('deck.genre.trance'));
  assert.ok(patch.inputs('ring.bend').includes('isTrance'));
  const restored = edit(patch.remove('isTrance'));
  assert.equal(restored.source, source);
  assert.deepEqual(restored.ports, original.ports);
});

test('genre references follow the imported stage Track and rewire one source span at a time', async () => {
  const { engine, options, plan, source, draft, edit } = await studio();
  draft.edit('Ice.mleko', options.files['Ice.mleko'].replace(/\bsong\b/g, 'deck'));
  const text = source.replace(
    'field.sideEnergy * 2.4',
    'deck.genre.trance * field.sideEnergy + # deck.genre.metal\n    deck . genre . trance * 0.10'
  );
  const patch = edit(text);
  assert.deepEqual(patch.ports.inputs.slice(0, 4), gates('deck'));
  const row = patch.rows.get('width');
  assert.deepEqual(
    row.refs.map((r) => text.slice(r.start, r.end)),
    ['deck.genre.trance', 'field.sideEnergy', 'deck . genre . trance']
  );
  const changed = edit(patch.change('width', row.refs[2], 'deck.genre.techno'));
  assert.equal(changed.source, text.replace('deck . genre . trance', 'deck.genre.techno'));
  assert.throws(() => changed.write('width', 'deck.genre.metalcore'));
  assert.throws(() => changed.write('width', 'song.genre.trance'));
  assert.equal(engine.current, plan);
});

test('a genre-only Ice patch can rewire a Surface and drive the live WASM frame', async () => {
  const { engine, source, edit } = await studio('Ice.mleko');
  const patch = edit(createPatchSource(source).write('ring.bend', 'song.genre.metal'));
  assert.deepEqual(patch.ports.inputs, gates('song'));
  const next = edit(patch.connect('song.genre.other', 'ring.bend'));
  const plan = engine.compile(next.source, next.options);
  assert.ok(plan.ok, plan.message);
  const field = { sideEnergy: 0, midEnergy: 0, level: 0, correlation: 0 };
  const fallback = engine.modulate(0, field);
  assert.equal(fallback.genre, 'other');
  assert.equal(fallback.bend, 1);
  const tagged = engine.modulate(0, field, [], 0, -1, 'metal');
  assert.equal(tagged.genre, 'metal');
  assert.equal(tagged.bend, 0);
});
