import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../../src/engine.mjs';
import { makeEntityMesh } from '../../src/entity/geometry.mjs';
import { readEntityScore } from '../../src/entity/score.mjs';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url));
const wasm = read('dist/mleko.wasm');
const data = JSON.parse(read('assets/track.json'));
const seed = read('Seed.mleko').toString();
const custom = (body, extra = '') =>
  seed.replace(
    /  # Design[\s\S]*?  let centre/,
    extra + '\n  entity Test { ' + body + ' }\n  let seed : Entity = Test(ink: ice)\n  let centre'
  );
const ink = [0.2, 0.5, 1];

function accepted(engine, text) {
  const result = engine.compile(text);
  assert.ok(result.ok, JSON.stringify(result.ok ? null : result));
  return result.swarm.forms;
}

test('standalone entity scores run unchanged on the unified Blood binary', async () => {
  const engine = await makeEngine(wasm, data);
  for (const name of ['Atlas', 'Seed', 'Iris', 'Swarm', 'examples/Encore', 'examples/Kites']) {
    const score = read(name + '.mleko').toString();
    const forms = accepted(engine, score);
    if (name === 'Swarm') assert.ok(forms.every((f) => !f.model && !f.solo));
    else assert.ok(forms.every((f) => f.model && f.actor === 3));
    if (name === 'Atlas') {
      assert.equal(forms[0].model, forms[2].model);
      assert.equal(forms[0].model.parts, 220);
      assert.equal(forms[0].count, 1);
      assert.equal(forms[2].count, 128);
      assert.equal(forms[2].shape, 3);
      assert.equal(engine.swarm(8).source.model.name, 'Orrery');
      assert.equal(engine.swarm(16).source, forms[2]);
    }
    for (const model of new Set(forms.map((x) => x.model).filter(Boolean))) {
      const m = makeEntityMesh(model);
      assert.equal(m.parts, model.parts);
      assert.ok(m.vertices.every(Number.isFinite));
      assert.ok(m.indices.length > 0 && m.indices.every((i) => i < m.vertices.length / 8));
      const initial = m.pose({}, ink).slice();
      const changed = m.pose(
        { time: 0.6, beat: 1.04, bass: 0.73, kick: 1, air: 0.48, touch: 1, pan: -1, flight: 0.8 },
        ink
      );
      assert.ok(changed.every(Number.isFinite));
      assert.notDeepEqual(initial, changed);
      assert.deepEqual(initial, m.pose({}, ink));
    }
  }
});

test('a fresh mesh, per-instance parameters, scope, degrees, hierarchy and colour', async () => {
  const engine = await makeEngine(wasm, data);
  const scene = custom(
    `
    let x : Number = 0.1
    group(at: [0.2, 0, 0], turn: [0,0,90]) {
      repeat 2 as i {
        use(Shard, d: x + i * 0.5 + touch, at: [i * 0.3,0,0])
      }
    }
    box(color: ink, glow: max(kick, 1 / 0))
  `,
    `entity Shard(d: Number) {
    mesh(vertices: [[0,0,0],[1,0,0],[0,1,0]], faces: [[0,1,2]],
         at: [d,0,0], color: "#ff0000", glow: clamp(d * 10,0,6))
  }`
  );
  const [form] = accepted(engine, scene);
  assert.equal(form.model.name, 'Test');
  const m = makeEntityMesh(form.model),
    p = m.pose({ touch: 0.1, kick: 0.75 }, ink);
  assert.equal(m.indices.length, 2 * 3 + 36);
  assert.equal(m.parts, 3);
  assert.ok(Math.abs(p[3] - 0.2) < 1e-6 && Math.abs(p[7] - 0.2) < 1e-6);
  assert.ok(Math.abs(p[23] - 1) < 1e-6);
  assert.deepEqual([...p.slice(12, 16)], [1, 0, 0, 2]);
  assert.equal(p[31], 6);
  assert.equal(p[46], 1);
  assert.equal(p[47], 0.75);
});

test('one definition can drive different bindings and mix with built-ins', async () => {
  const engine = await makeEngine(wasm, data);
  const score = seed
    .replace(
      '  let centre',
      `
    let second : Entity = Seed(ink: rose, speed: 30 + bass)
    let pair : Composite = assemble(heart, from: second, count: 800)
    let dancer : Entity = robot(ink: gold, move: lock)
    let single : Composite = solo(dancer)
    let centre`
    )
    .replace('[centre]', '[pair, single, centre, pair]');
  const forms = accepted(engine, score);
  assert.equal(forms[0].model, forms[3].model);
  assert.equal(forms[0].shape, 2);
  assert.equal(forms[1].actor, 0);
  assert.ok(forms[1].solo && !forms[1].model);
  assert.notEqual(forms[0].ink, forms[2].ink);
  const pose = (f) => makeEntityMesh(f.model).pose({ beat: 1, bass: 1 }, ink);
  assert.notDeepEqual(pose(forms[0]), pose(forms[2]));
  assert.equal(engine.swarm(0, 0, 0.3).target, forms[1]);
});

test('expressions read all live signals and links meet at animated endpoints', async () => {
  const engine = await makeEngine(wasm, data);
  const [form] = accepted(
    engine,
    custom(`
    let x : Number = mix(time,beat,0.5) + cos(60)
    link(from: [0,0,0],to: [x,kick + bass,air + touch], radius: 0.01)
    sphere(at: [x,kick+bass,air+touch],glow: abs(pan) + flight)
    link(from: [1,1,1],to: [1,1,1], radius: 0)
  `)
  );
  const rows = makeEntityMesh(form.model).pose(
    { time: 1, beat: 2, bass: 0.25, kick: 0.5, air: 0.5, touch: 1, pan: -0.75, flight: 0.5 },
    ink
  );
  assert.ok(rows.every(Number.isFinite));
  for (let k = 0; k < 3; k++) {
    const c = 3 + 4 * k;
    assert.equal(rows[c] - rows[4 + k] * 0.5, 0);
    assert.equal(rows[c] + rows[4 + k] * 0.5, rows[16 + c]);
  }
  assert.equal(rows[31], 1.25);
});

test('reject invalid or excessive input before publishing anything', async () => {
  const engine = await makeEngine(wasm, data);
  const original = accepted(engine, seed)[0];
  const cases = [
    ['cloud()', /Unknown shape/],
    ['box(at: 0)', /Vec3/],
    ['tube(scale: gold)', /Unknown Number/],
    ['sphere(finish: rubber)', /Choose/],
    ['box(color: "#axcfff")', /Color/],
    ['cone(scale: 1, scale: 2)', /Duplicate/],
    ['let x : Color = 1 sphere()', /Number/],
    ['let beat : Number = 1 sphere()', /reserved/],
    ['repeat 65 as i { box() }', /between/],
    ['repeat 64 as i { repeat 5 as j { sphere() } }', /256/],
    ['repeat 64 as i { repeat 64 as j { repeat 64 as k {} } } sphere()', /budget/],
    ['group(){'.repeat(14) + 'box()' + '}'.repeat(14), /12/],
    ['sphere(scale: ' + '('.repeat(28) + '1' + ')'.repeat(28) + ')', /24/],
    ['sphere(scale: window.alert(1))', /Unknown Number/],
    ['mesh(vertices:[[1,0,0],[0,1,0],[0,0,1]],faces:[[0,1,3]])', /indices/],
    ['lathe(profile:[[-1,0],[1,1]])', /radii/],
    ['link(from: [0,0,0])', /radius/],
    ['use(Test)', /earlier/],
    ['group() {}', /visible/],
  ];
  for (const [body, expected] of cases) {
    const err = engine.compile(custom(body));
    assert.equal(err.ok, false, body);
    assert.match(err.message, expected, body);
    assert.equal(engine.swarm(0).source, original);
  }
  for (const [text, pattern] of [
    [seed.replace(', speed: 15', ''), /Missing Number/],
    [seed.replace('speed: 15', 'oops: 15'), /Unknown Seed parameter/],
    [seed.replace('speed: 15', 'speed: 15, speed: 20'), /Duplicate argument/],
    [seed.replace('speed: 15', 'speed: "blue"'), /Expected a Number/],
    [seed.replace('Seed(ink:', 'NoSuch(ink:'), /Unknown entity/],
    [seed.replace('entity Seed', 'entity prism'), /reserved entity/],
    [seed.replace('entity Seed', 'entity Seed { gem() } entity Seed'), /Duplicate/],
    [seed + '#' + 'é'.repeat(8400), /16 KiB/],
  ]) {
    const err = engine.compile(text);
    assert.equal(err.ok, false);
    assert.match(err.message, pattern);
    assert.equal(engine.swarm(0).source, original);
  }
});

test('report errors in the original UTF-8 score across removed and rewritten spans', async () => {
  const engine = await makeEngine(wasm, data);
  const text = '# 🎵 entity Bad { nope() }\n' + seed.replace('"Seed"', '"🪐 # { Orbit }"');
  assert.equal(accepted(engine, text).length, 1);
  assert.ok(readEntityScore(text).code.includes('entity Bad'));
  for (const [source, word] of [
    [text.replace('0.75beat', '0.75miss'), 'miss'],
    [text.replace('45 * i', 'missing * i'), 'missing'],
    [text.replace('solo(seed)', 'solo(wrong)'), 'wrong'],
    [text.replace('forms: [centre]', 'forms: [absent]'), 'absent'],
  ]) {
    const r = engine.compile(source);
    assert.equal(r.ok, false);
    assert.equal(r.offset, source.indexOf(word), r.message);
    const lines = source.slice(0, r.offset).split('\n');
    assert.equal(r.line, lines.length);
    assert.equal(r.column, [...lines.at(-1)].length + 1);
  }
});
