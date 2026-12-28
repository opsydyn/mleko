import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createPatchPorts } from '../src/patch-ports.mjs';
import { loadProject } from '../tools/project.mjs';

const path = (name) => new URL('../' + name, import.meta.url);
const read = (name) => readFileSync(path(name), 'utf8');
async function example() {
  const engine = await makeEngine(
    readFileSync(path('dist/mleko.wasm')),
    JSON.parse(read('assets/track.json'))
  );
  const project = loadProject(engine, path('Moire.mleko').pathname);
  const plan = engine.compile(project.source, project);
  assert.ok(plan.ok, plan.message);
  return { engine, project, plan };
}

test('Moiré reports the exact linked cast, typed inputs and writable destination set', async () => {
  const { engine, project, plan } = await example();
  const { source } = project;
  const { inputs, outputs, entities, imports } = createPatchPorts(engine, source, project, plan);
  assert.deepEqual(imports, [
    { role: 'stage', path: 'Ice.mleko' },
    { role: 'weave', path: 'Taffeta.mleko' },
    { role: 'scene', path: 'Midway.mleko' },
  ]);
  assert.deepEqual(inputs, [
    'field.sideEnergy',
    'field.midEnergy',
    'field.level',
    'field.correlation',
    'pearls.pulse',
    'pearls.beat',
    'pearls.transient',
    'pearls.widen',
    'pearls.narrow',
    'pearls.manual',
    'pearls.key',
    ...Array.from({ length: 9 }, (_, i) => 'pearls[' + (i + 1) + '].pulse'),
  ]);
  assert.deepEqual(outputs, [
    'ring.bend',
    'ring.twist',
    'ring.ripple',
    'ring.opacity',
    'ring.abstract',
    'ring.morph',
    'ring.scatter',
    ...Array.from({ length: 24 }, (_, i) => 'backdrop.q' + (i + 1)),
  ]);
  assert.deepEqual(entities, [
    { name: 'halo', type: 'Orrery' },
    { name: 'spindle', type: 'Spindle' },
    { name: 'bloom', type: 'Corona' },
    { name: 'shards', type: 'prism' },
  ]);
  // Compile a real write for every listed input, free Milk slot and actor.
  const preview = (code) => {
    const next = engine.check(code, project);
    assert.ok(next.ok, next.message);
    return next;
  };
  for (const input of inputs)
    preview(source.replace('ripple <- pearls.pulse', 'ripple <- ' + input));
  for (const output of outputs.filter((k) => k.startsWith('backdrop.')))
    preview(source.replace('backdrop.q13', output));
  for (const [index, { name }] of entities.entries()) {
    const next = preview(
      source
        .replace('morph(bloom)', 'morph(' + name + ')')
        .replace('scatter(shards)', 'scatter(' + name + ')')
    );
    assert.equal(next.routes.morphTarget, index);
    assert.equal(next.routes.scatterTarget, index);
  }
  assert.equal(engine.current, plan);
});

test('direct stages may point to nested sources, with all bindings and constructors renamed', async () => {
  const { engine, project, plan } = await example();
  const stage = read('Lacquer.mleko').replace(/\bring\b/g, 'sheet');
  const silk = read('Duet.mleko')
    .replace(/\bfield\b/g, 'wide')
    .replace(/\bpearls\b/g, 'cuts')
    .replace('wide : StereoField', 'wide # let dummy : Surface = fake()\n    : StereoField')
    .replace('Memory<Passage>', 'Memory <\n    Passage\n  >');
  const scene = project.files['Midway.mleko']
    .replaceAll('backdrop', 'lights')
    .replaceAll('bloom', 'flower')
    .replaceAll('Corona', 'Sunrise');
  const source =
    '\ufeff' +
    project.source
      .replace('./Ice.mleko', './parts/Éclat.mleko')
      .replace(/\bring\b/g, 'sheet')
      .replace(/\bfield\b/g, 'wide')
      .replace(/\bpearls\b/g, 'cuts')
      .replaceAll('backdrop', 'lights')
      .replaceAll('bloom', 'flower')
      .replaceAll('spindle', 'arcform')
      // A template named after the command does not add a cue.
      .replaceAll('Spindle', 'choreograph')
      .replaceAll('\n', '\r\n');
  const options = {
    filename: project.filename,
    files: new Map([
      ['parts/Éclat.mleko', 'score "Nested" { import stage from "../Lacquer.mleko" }'],
      ['Lacquer.mleko', stage],
      ['Taffeta.mleko', silk],
      ['Midway.mleko', scene],
    ]),
  };
  const { inputs, outputs, entities, imports } = createPatchPorts(engine, source, options);
  assert.equal(imports.length, 3);
  assert.deepEqual(imports[0], { role: 'stage', path: 'parts/Éclat.mleko' });
  assert.equal(inputs.length, 20);
  assert.ok(inputs.includes('wide.correlation') && inputs.includes('cuts[8].pulse'));
  assert.ok(outputs.includes('sheet.scatter') && outputs.includes('lights.q13'));
  assert.ok(!outputs.includes('ring.scatter') && !outputs.includes('backdrop.q13'));
  assert.deepEqual(entities.slice(1, 3), [
    { name: 'arcform', type: 'choreograph' },
    { name: 'flower', type: 'Sunrise' },
  ]);
  assert.equal(engine.current, plan);
});

test('the linked cast resolves solos, ignores unused actors, Milk programs and comments, and respects conductor ownership', async () => {
  const { engine, project, plan } = await example();
  const scene = project.files['Midway.mleko']
    .replace(
      'choreograph(ring, start: halo,',
      'let unused : Entity = prism(ink: ice, spin: 0.1)\n  let alone : Composite = solo(halo)\n  choreograph(ring, start: alone,'
    )
    .replace(
      'init : Milk.Init = """',
      'init : Milk.Init = """\n      // } let ghost : Surface = fake() choreograph(ring,start: nope) {'
    )
    .replace('q25 : Number', 'q7 : Number')
    .replace(
      'morph(bloom, over: 4beat',
      'morph( # reassemble(unused, over: 4beat)\n        bloom, over: 4beat'
    );
  const options = { ...project, files: { ...project.files, 'Midway.mleko': scene } };
  const { inputs, outputs, entities } = createPatchPorts(engine, project.source, options);
  assert.equal(inputs.length, 20);
  assert.ok(outputs.includes('ring.morph') && outputs.includes('backdrop.q25'));
  assert.ok(!outputs.includes('backdrop.q7'));
  assert.deepEqual(
    entities.map((e) => e.name),
    ['halo', 'spindle', 'bloom', 'shards']
  );
  const rejected = project.source.replace('morph(bloom)', 'morph(unused)');
  assert.throws(
    () => createPatchPorts(engine, rejected, options),
    /Use the morph target in choreograph first/
  );
  assert.equal(engine.current, plan);
});

test('a surface with passages but no conductor or choreography only lists mesh controls', async () => {
  const { engine, plan } = await example();
  const { inputs, outputs, entities, imports } = createPatchPorts(
    engine,
    read('examples/Thread.mleko')
  );
  assert.deepEqual(imports, []);
  assert.deepEqual(entities, []);
  assert.ok(inputs.includes('stereo.level') && inputs.includes('gems[9].pulse'));
  assert.deepEqual(outputs, ['ring.bend', 'ring.twist', 'ring.ripple', 'ring.opacity']);
  const standalone = createPatchPorts(engine, read('Ice.mleko'));
  assert.deepEqual(standalone.inputs, []);
  assert.deepEqual(standalone.outputs, outputs);
  assert.equal(engine.current, plan);
});
