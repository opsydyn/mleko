import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createScoreDraft } from '../src/drafts.mjs';
import { createPatchSource } from '../src/patch-source.mjs';
import { createPatchPorts } from '../src/patch-ports.mjs';
import { createPatchModel } from '../src/patch-model.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const filename = 'Moire.mleko';
const main = read(filename).toString();
const files = Object.fromEntries(
  ['Ice', 'Taffeta', 'Midway', 'Lacquer'].map((n) => [n + '.mleko', read(n + '.mleko').toString()])
);
const inputs = { sideEnergy: 0.25, midEnergy: 0.75, level: 0.125, correlation: 0.5 };

async function studio() {
  const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
  const options = { filename, files };
  const plan = engine.compile(main, options);
  assert.ok(plan.ok, plan.message);
  const base = { engine, plan, source: main, options };
  const draft = createScoreDraft(engine, main, options, plan);
  const graph = () =>
    createPatchModel({ base, draft, result: draft.check() }, createPatchSource, createPatchPorts);
  const edit = (text) => {
    draft.edit(filename, text);
    return graph();
  };
  function apply() {
    const next = draft.snapshot();
    const accepted = engine.compile(next.source, next.options);
    assert.ok(accepted.ok, accepted.message);
    return accepted;
  }
  return { engine, draft, plan, graph, edit, apply };
}

test('the checked Moiré graph has one wire per reference and two distinct Entity sockets', async () => {
  const { graph, edit } = await studio();
  const patch = graph();
  assert.deepEqual(patch.signals, ['width', 'lift', 'strike']);
  assert.equal(patch.rows.size, 11);
  const signals = patch.edges.filter((e) => e.ref);
  assert.equal(
    signals.length,
    [...patch.rows.values()].reduce((sum, row) => sum + row.refs.length, 0)
  );
  for (const edge of signals) {
    assert.ok(patch.numeric.includes(edge.from));
    assert.ok(patch.rows.get(edge.to).refs.includes(edge.ref));
  }
  assert.deepEqual(
    patch.edges.filter((e) => !e.ref),
    [
      { from: 'bloom', to: 'ring.morph:entity' },
      { from: 'shards', to: 'ring.scatter:entity' },
    ]
  );
  assert.equal(patch.inputs('width').includes('strike'), false);
  assert.equal(patch.inputs('lift').includes('width'), true);
  assert.equal(patch.inputs('lift').includes('lift'), false);
  const changed = edit(
    main.replaceAll('strike', 'snap').replace('pearls.manual', 'pearls[4].pulse')
  );
  assert.ok(changed.edges.some((e) => e.from === 'snap' && e.to === 'ring.scatter'));
  assert.ok(changed.edges.some((e) => e.from === 'pearls[4].pulse' && e.to === 'snap'));
  assert.ok(!changed.numeric.includes('strike'));
});

test('named Signals can be added, wired, mixed, disconnected, then removed without disturbing the live score', async () => {
  const { engine, plan, graph, draft, edit, apply } = await studio();
  let patch = graph();
  const named = patch.add('flare', 'pearls[4].pulse * field.level');
  assert.deepEqual(draft.changed(), []);
  patch = edit(named);
  assert.ok(patch.inputs('ring.ripple').includes('flare'));
  patch = edit(patch.connect('flare', 'backdrop.q17'));
  assert.throws(() => patch.remove('flare'), /flare/);
  patch = edit(patch.connect('field.sideEnergy', 'backdrop.q17', true));
  assert.equal(patch.rows.get('backdrop.q17').expression, '(flare) + field.sideEnergy');
  assert.equal(patch.doc.bindings.length, 9);
  assert.equal(engine.current, plan);
  assert.equal(engine.modulate(0, inputs, [], 4, 0).milk.q17, undefined);
  const committed = apply();
  assert.equal(committed.routes.targets.length, 9);
  assert.equal(engine.modulate(0, inputs, [], 4, 0).milk.q17, 0.375);
  patch = edit(patch.remove('backdrop.q17'));
  assert.equal(patch.source, named);
  patch = edit(patch.remove('flare'));
  assert.equal(patch.source, main);
  assert.deepEqual(draft.changed(), []);
  assert.equal(engine.current, committed);
});

test('editing one occurrence or coefficient preserves other wires, comments and literal spelling', async () => {
  const { graph, edit, apply, engine } = await studio();
  const changed =
    '\ufeff# ✨ field.level 0.125\r\n' +
    graph()
      .source.replace(
        'strike * 0.85',
        '(field.level * 0.125 + # field.level 0.125\n    field.level * 0.125) - 0.0100'
      )
      .replaceAll('\n', '\r\n');
  let patch = edit(changed);
  const key = 'ring.scatter';
  const original = patch.rows.get(key);
  assert.deepEqual(
    original.refs.map((r) => r.name),
    ['field.level', 'field.level']
  );
  patch = edit(patch.change(key, original.refs[1], 'pearls[4].pulse'));
  const replaced = changed.replace('    field.level * 0.125)', '    pearls[4].pulse * 0.125)');
  assert.equal(patch.source, replaced);
  // A stale token from a prior source map cannot be applied to a new draft.
  assert.throws(() => patch.change(key, original.numbers[0], '0.75'));
  patch = edit(patch.change(key, patch.rows.get(key).numbers[1], '0.750'));
  assert.equal(
    patch.source,
    replaced.replace('pearls[4].pulse * 0.125', 'pearls[4].pulse * 0.750')
  );
  assert.equal(patch.edges.filter((e) => e.to === key).length, 2);
  apply();
  assert.equal(engine.modulate(0, inputs, [], 4, 0).scatter, 0.125 * 0.125 + 0.75 - 0.01);
});

test('Entity and Signal rewiring affect separate portions of a binding and the compiled actor slots', async () => {
  const { graph, edit, apply, engine } = await studio();
  let patch = graph();
  const key = 'ring.scatter';
  patch = edit(patch.connect('spindle', key + ':entity'));
  assert.equal(patch.source, main.replace('ring.scatter(shards)', 'ring.scatter(spindle)'));
  patch = edit(patch.connect('pearls[4].pulse', key));
  assert.equal(patch.rows.get(key).actor, 'spindle');
  patch = edit(patch.write('ring.morph', 'field.level * 0.25', 'halo'));
  const plan = apply();
  assert.equal(plan.swarm.forms[plan.routes.scatterTarget].model.name, 'Spindle');
  assert.equal(plan.swarm.forms[plan.routes.morphTarget].model.name, 'Orrery');
  assert.equal(engine.modulate(0, inputs, [], 4, 0).scatter, 1);
  patch = edit(patch.remove(key));
  assert.equal(
    patch.edges.some((e) => e.to === key || e.to === key + ':entity'),
    false
  );
  assert.throws(() => patch.connect('halo', key + ':entity'), /Signal/);
  patch = edit(patch.write(key, 'strike * 0.85', 'shards'));
  assert.equal(patch.rows.get(key).actor, 'shards');
  apply();
  assert.equal(engine.modulate(0, inputs, [], 4, 0).scatter, 0.85);
});

test('invalid socket pairings, cycles and bad expressions leave a multi-file draft and performance untouched', async () => {
  const { engine, graph, edit, draft, plan } = await studio();
  draft.swap('Ice.mleko', 'Lacquer.mleko', 'stage');
  draft.edit('Taffeta.mleko', files['Taffeta.mleko'].replace('threads: 92', 'threads: 104'));
  const patch = edit(graph().write('width', 'field.sideEnergy * 1.8'));
  const before = draft.snapshot();
  const prior = engine.modulate(0, inputs, [], 4, 0);
  const failures = [
    () => patch.connect('pearls.pulse', 'ring.morph:entity'),
    () => patch.connect('bloom', 'ring.morph'),
    () => patch.connect('halo', 'ring.ripple:entity'),
    () => patch.connect('field.midEnergy', 'backdrop.q31'),
    () => patch.connect('halo', 'strike'),
    () => patch.connect('width', 'width'),
    () => patch.connect('lift', 'width', true),
    () => patch.connect('strike', 'lift'),
    () => patch.write('ring.morph', '1', 'missing'),
    () => patch.write('width', 'lift'),
    () => patch.add('strike', '1'),
    () => patch.add('halo', '1'),
    () => patch.remove('strike'),
    () => patch.change('width', patch.rows.get('width').refs[0], 'strike'),
    () => patch.change('width', patch.rows.get('width').numbers[0], '33'),
    () => patch.change('width', patch.rows.get('width').numbers[0], '2beat'),
    () => patch.write('ring.ripple', 'pearls.pulse * 150ms'),
    () => patch.write('ring.bend', 'pearls.unknown'),
  ];
  for (const fail of failures) {
    assert.throws(fail);
    assert.deepEqual(draft.snapshot(), before);
    assert.equal(engine.current, plan);
    assert.deepEqual(engine.modulate(0, inputs, [], 4, 0), prior);
  }
  // An equivalent error in the text editor must not produce a stale diagram.
  draft.edit(filename, before.source.replace('field.sideEnergy * 1.8', 'field.sideEnergy * 2beat'));
  const error = draft.check();
  assert.equal(error.ok, false);
  assert.match(error.message, /unitless/);
  assert.throws(graph, /unitless/);
  assert.equal(engine.current, plan);
  draft.edit(filename, before.source);
  assert.equal(graph().source, before.source);
  assert.deepEqual(draft.snapshot(), before);
});
