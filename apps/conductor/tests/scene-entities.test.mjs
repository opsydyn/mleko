import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { readEntityScore } from '../src/entity/score.mjs';
import { makeEntityMesh } from '../src/entity/geometry.mjs';
import { createSceneEntities } from '../src/scene-entities.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const main = 'Moire.mleko',
  scene = 'Midway.mleko';
const project = Object.fromEntries(
  [main, 'Ice.mleko', 'Taffeta.mleko', scene].map((file) => [file, read(file).toString()])
);
const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const actor = (m, name) => m.actors.find((a) => a.name === name);
const part = (a, kind) => a.definition.parts.find((p) => p.kind === kind);
const field = (owner, key) => owner.fields.find((f) => f.key === key);
function checked(files, filename = main) {
  const result = engine.check(files[filename], { filename, files });
  assert.ok(result.ok, result.message);
  return result;
}

test('scene files and entity parts keep physical ranges across imported and local edits', () => {
  const files = {
    ...project,
    [scene]:
      '\ufeff# ✴️ entity Hidden {}\r\n' +
      project[scene]
        .replaceAll('\n', '\r\n')
        .replace('at: [0,span,0]', 'at: [0, # span stays\r\n      max(0.5,span),0]')
        .replace('0.036 + kick*0.018', '0.036 + kick*0.018 # colour\n      '),
  };
  checked(files);
  const model = createSceneEntities(files);
  assert.deepEqual(
    model.actors.map((a) => a.name),
    ['spindle', 'halo', 'bloom', 'shards']
  );
  assert.deepEqual(
    model.definitions.map((d) => d.name),
    ['Spindle', 'Orrery', 'Corona']
  );
  const sphere = part(actor(model, 'halo'), 'sphere');
  assert.equal(sphere.depth, 3);
  assert.equal(field(sphere, 'at.y').value, 'max(0.5,span)');
  const change = model.set(field(sphere, 'at.y'), 'mix(0.55,span,kick)');
  assert.deepEqual(change, {
    [scene]: files[scene].replace('max(0.5,span)', 'mix(0.55,span,kick)'),
  });
  checked({ ...files, ...change });
  const spin = part(actor(model, 'spindle'), 'group');
  const angle = model.set(field(spin, 'turn.z'), '-beat*12');
  assert.deepEqual(angle, { [main]: project[main].replace('-beat*8', '-beat*12') });
  checked({ ...files, ...angle });
  const prism = actor(model, 'shards');
  assert.equal(prism.definition, null);
  assert.equal(field(prism, 'spin').value, '0.86');
  checked({ ...files, ...model.set(field(prism, 'ink'), 'rose') });
});

test('all kinetic templates preview before casting and compile as working Moiré actors', () => {
  const initial = createSceneEntities(project);
  for (const template of initial.templates) {
    const delta = initial.create('Aurora', template, 'lime');
    const files = { ...project, ...delta };
    assert.deepEqual(Object.keys(delta), [scene]);
    assert.equal(checked(files).swarm.forms.length, 4);
    const model = createSceneEntities(files);
    const a = actor(model, 'aurora');
    assert.equal(field(a, 'ink').value, 'lime');
    const preview = readEntityScore(model.preview(a));
    const geometry = preview.sequence[0].model;
    assert.equal(geometry.name, 'Aurora');
    const plan = checked({
      ...files,
      [scene]: files[scene].replace('start: halo', 'start: aurora'),
    });
    const live = plan.swarm.forms[0].model;
    assert.equal(live.parts, geometry.parts);
    assert.equal(live.name, geometry.name);
    const mesh = makeEntityMesh(live);
    const pose = (beat, kick) => [...mesh.pose({ beat, kick }, [1, 0.8, 0.4])];
    const resting = pose(0, 0),
      playing = pose(1, 1);
    assert.ok(resting.every(Number.isFinite) && playing.every(Number.isFinite));
    assert.notDeepEqual(resting, playing);
    if (template === 'Helix') assert.equal(geometry.parts, 192);
  }
});

test('each primitive can be added inside a repeat and removed without touching the rest of Midway', () => {
  const model = createSceneEntities(project);
  const halo = actor(model, 'halo');
  for (const shape of model.shapes.filter((s) => s !== 'group' && s !== 'repeat')) {
    const delta = model.add(halo.definition, shape, part(halo, 'repeat'));
    const files = { ...project, ...delta };
    assert.equal(checked(files).swarm.forms[0].model.parts, 48);
    const next = createSceneEntities(files);
    const added = actor(next, 'halo').definition.parts.at(-1);
    assert.equal(added.kind, shape);
    assert.equal(added.depth, 2);
    assert.deepEqual(next.remove(added), { [scene]: project[scene] });
  }
});

test('edits insert omitted vec3 and material defaults without resetting expressions', () => {
  const initial = createSceneEntities(project);
  const files = { ...project, ...initial.create('Orb', 'Seed') };
  function update(key, value) {
    const model = createSceneEntities(files);
    const f = field(part(actor(model, 'orb'), 'sphere'), key);
    Object.assign(files, model.set(f, value));
    checked(files);
  }
  update('size.z', 0.24);
  update('size.x', '0.7+0.2*sin(beat*90)');
  update('color', '#ff2233');
  update('finish', 'metal');
  update('glow', 0.2);
  assert.ok(files[scene].includes('size: [0.7+0.2*sin(beat*90),1,0.24]'));
  assert.ok(files[scene].includes('color: "#ff2233", finish: metal, size:'));
  assert.ok(files[scene].includes('scale: 0.67+0.2*kick'));
  update('color', 'rose');
  assert.ok(files[scene].includes('color: rose, finish: metal, size:'));
});

test('preview sorts dependencies and duplicated custom geometry can diverge from its original', () => {
  const path = 'Iris.mleko';
  const original = read(path).toString();
  const model = createSceneEntities({ [path]: original });
  const copy = model.duplicate(actor(model, 'flower'), 'Dahlia');
  checked(copy, path);
  const next = createSceneEntities(copy);
  const a = actor(next, 'dahlia');
  const preview = readEntityScore(next.preview(a));
  assert.equal(preview.sequence[0].model.parts, 184);
  const changed = next.set(field(part(a, 'repeat'), 'count'), 12);
  checked(changed, path);
  const updated = createSceneEntities(changed);
  assert.equal(field(part(actor(updated, 'flower'), 'repeat'), 'count').value, '36');
  assert.equal(field(part(actor(updated, 'dahlia'), 'repeat'), 'count').value, '12');
  const mainModel = createSceneEntities(project);
  const builtIn = mainModel.duplicate(actor(mainModel, 'shards'), 'Crystals');
  checked({ ...project, ...builtIn });
  assert.ok(builtIn[scene].includes('let crystals : Entity = prism('));
});

test('invalid input cannot escape a selected field and oversized repeats fail the engine preview', () => {
  const model = createSceneEntities(project);
  const halo = actor(model, 'halo'),
    sphere = part(halo, 'sphere');
  for (const code of [
    '0.1, glow: 2',
    '1 # remove close',
    '1) box(',
    '0.1) sphere(scale: 0.7',
    '1 2',
    '1 + ',
  ])
    assert.throws(() => model.set(field(sphere, 'scale'), code));
  assert.throws(() => model.set(field(sphere, 'color'), 'red'));
  assert.throws(() => model.set(field(part(halo, 'repeat'), 'count'), 65));
  assert.throws(() => model.set(field(halo, 'ink'), '#0044ff'));
  assert.throws(() => model.create('halo'));
  assert.throws(() => model.create('A {})'));
  assert.throws(() => model.add(halo.definition, 'unknown'));
  assert.throws(() => model.set({ ...field(sphere, 'scale') }, '1'));
  const files = { ...project, ...model.create('Murex') };
  const next = createSceneEntities(files);
  const repeat = part(actor(next, 'murex'), 'repeat');
  const tooBig = { ...files, ...next.set(field(repeat, 'count'), 33) };
  const result = engine.check(tooBig[main], { filename: main, files: tooBig });
  assert.equal(result.ok, false);
  assert.match(result.message, /256 visible parts/);
});

test('quoted titles, comments and embedded programs can contain whole fake entities and braces', () => {
  const text = [
    'score "entity Fake { sphere() }" {',
    '  # let bogus : Entity = prism(ink: ice, spin: 0)',
    '  source m : Milk.Preset = milk("x") {',
    '    frame : Milk.Frame = """',
    '      << }) ] " ',
    '      entity Phantom { box() }',
    '      let ghost : Entity = Phantom(ink: rose)',
    '    """',
    '  }',
    '  entity Moon { sphere() } let moon : Entity = Moon(ink: ice)',
    '}',
  ].join('\r\n');
  const model = createSceneEntities({ text });
  assert.deepEqual(
    model.actors.map((a) => a.name),
    ['moon']
  );
  const f = field(part(model.actors[0], 'sphere'), 'turn.y');
  assert.ok(f.missing);
  assert.deepEqual(model.set(f, 'beat*10'), {
    text: text.replace('Moon { sphere()', 'Moon { sphere(turn: [0,beat*10,0])'),
  });
});

test('group and nested repeats introduce fresh part names and keep the original transforms', () => {
  const base = createSceneEntities(project);
  const files = { ...project, ...base.create('Pearl', 'Seed') };
  function insert(shape, parentKind) {
    const m = createSceneEntities(files);
    const a = actor(m, 'pearl');
    Object.assign(files, m.add(a.definition, shape, part(a, parentKind)));
    checked(files);
  }
  insert('group');
  insert('repeat', 'group');
  insert('repeat', 'repeat');
  const next = createSceneEntities(files);
  const a = actor(next, 'pearl');
  const preview = readEntityScore(next.preview(a));
  assert.equal(preview.sequence[0].model.parts, 74);
  const repeats = a.definition.parts.filter((p) => p.kind === 'repeat');
  assert.equal(new Set(repeats.map((p) => p.label)).size, 2);
  const gem = part(a, 'gem');
  for (const kind of next.convertible) {
    const delta = next.changeShape(gem, kind);
    const before = files[scene];
    assert.equal(delta[scene], before.slice(0, gem.start) + kind + before.slice(gem.start + 3));
    checked({ ...files, ...delta });
  }
  assert.throws(() => next.changeShape(gem, 'link'));
  assert.throws(() => next.changeShape(repeats[0], 'gem'));
});
