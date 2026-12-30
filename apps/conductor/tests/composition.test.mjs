import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { milkCore } from '../src/milk/core.mjs';
import { readEntityScore } from '../src/entity/score.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const files = Object.fromEntries(
  ['Ice', 'Taffeta', 'Midway'].map((n) => [n + '.mleko', read(n + '.mleko').toString()])
);
const build = () =>
  makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')), {
    filename: 'Moire.mleko',
    files,
  });
const [ice, moire, duet] = ['Ice', 'Moire', 'Duet'].map((n) => read(n + '.mleko').toString());
const add = (code) => ice.replace('on kick as k', code + '\n  on kick as k');
const stereo = 'let stereo : StereoField = analyse(song)\n';
const bank = 'let gems : Memory<Passage> = remember(song, keys: 9, length: 1.25s, fade: 2ms)\n';
const field = { sideEnergy: 0.25, midEnergy: 0.75, level: 0.125, correlation: 0.5 };
const attack = [{ key: 3, time: 2, kind: 'transient' }];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' vs ' + b);
function accept(e, code) {
  const plan = e.compile(code);
  assert.ok(plan.ok, plan.message + ' at ' + plan.line);
  return plan;
}

test('one modulation frame controls the projected mesh, actor transition, flock and Milk VM', async () => {
  const e = await build();
  const plan = accept(e, moire);
  assert.equal(plan.kind, 'hybrid');
  assert.equal(plan.weave.threads, 92);
  assert.equal(plan.rows, 64);
  assert.deepEqual(plan.routes.targets, [
    'bend',
    'twist',
    'ripple',
    'opacity',
    'abstract',
    'morph',
    'scatter',
    'q13',
  ]);
  assert.ok(Object.isFrozen(plan.routes.targets));
  assert.equal(plan.routes.release, 1.15);
  e.setStructure({ duration: 5, events: [], energy: new Float32Array(50) });
  const time = 2;
  const m = e.modulate(time, field, attack);
  assert.equal(m.key, 3);
  assert.equal(m.ripple, 1);
  near(m.scatter, 0.85);
  near(m.morph, 0.264);
  near(m.twist, 0.4);
  near(m.milk.q13, 1.805);
  const snapshot = e.frame(96000).slice();
  assert.equal(snapshot.length, 24);
  const before = e.mesh(48).slice();
  const mesh = e.mesh(48, m, snapshot);
  assert.ok(mesh.every(Number.isFinite));
  assert.ok(mesh.some((v, i) => Math.abs(v - before[i]) > 0.001));
  assert.deepEqual(before, e.mesh(48));
  const signals = { time, modulation: m };
  const layout = e.swarm(4, 0, -1, signals);
  assert.equal(layout.target.model.name, 'Corona');
  assert.equal(layout.cue.member, plan.swarm.forms[plan.routes.scatterTarget]);
  assert.equal(layout.flight, m.scatter);
  assert.equal(layout.phase, m.morph);
  const { values } = plan.milkRuntime.controls(time, signals);
  near(values.q13, m.milk.q13);
  near(values.q25, layout.flight);
  near(values.q26, layout.cue.abstract);
  assert.equal(e.swarm(4, 0, -1, { time }).flight, 0);
});

test('a renamed Stage can analyse stereo alone, reuse earlier signals and saturate the output', async () => {
  const e = await build();
  const code = add(
    stereo +
      'let scale : Signal = stereo.sideEnergy + stereo.level * 2\n' +
      'bind ring.bend <- scale - 0.125 - 0.25\n' +
      'bind ring.twist <- -(scale + stereo.correlation) * 2\n' +
      'bind ring.opacity <- scale * 32\n' +
      'bind ring.ripple <- -1'
  )
    .replaceAll('ring', 'sheet')
    .replaceAll('song', 'input')
    .replace('"Ice"', '"Taffeta"');
  const plan = accept(e, code);
  assert.equal(plan.kind, 'stage');
  assert.equal(plan.analysis, undefined);
  assert.equal(plan.weave, undefined);
  assert.equal(plan.routes.pearls, false);
  const m = e.modulate(0, field, attack, 4, 0);
  assert.deepEqual([m.bend, m.twist, m.opacity, m.ripple, m.key], [0.125, -1, 1, 0, 0]);
  assert.throws(() => e.modulate(0, { ...field, level: Infinity }), /signal input/);
  assert.throws(() => e.modulate(-1, field), /clock/);
});

test('bank-only sensors support deterministic releases, indexed pulses and manual priority', async () => {
  const e = await build();
  const plan = accept(
    e,
    add(
      bank +
        'envelope(gems, release: 1000ms)\n' +
        'bind ring.bend <- gems[3].pulse - gems[9].pulse\n' +
        'bind ring.twist <- gems.key\n' +
        'bind ring.opacity <- gems.manual\n' +
        'bind ring.ripple <- gems.transient + gems.beat * 0.25'
    )
  );
  assert.equal(plan.analysis.length, 1.25);
  assert.equal(plan.routes.release, 1);
  assert.equal(plan.weave, undefined);
  const points = [...attack, { key: 9, time: 2.5, kind: 'beat' }];
  const frame = (...args) => e.modulate(args[0], field, points, ...args.slice(1));
  assert.equal(frame(1.99).pulse, 0);
  const f = frame(2.5);
  assert.deepEqual([f.bend, f.twist, f.ripple, f.opacity, f.key], [-0.5, 1, 0.75, 0, 9]);
  const played = frame(2.5, 3, 0);
  assert.deepEqual([played.key, played.bend, played.opacity], [3, 0, 1]);
  near(played.twist, 1 / 3);
  assert.equal(frame(3.5, 3, 1).pulse, 0);
  assert.deepEqual(f, frame(2.5));
  assert.throws(() => frame(0, 10, 0), /clock or key/);
  assert.throws(() => e.modulate(0, field, [{ key: 0, time: 0 }]), /pearl key/);
});

test('cue bindings follow actor identity and resolve regardless of score and variable names', async () => {
  const e = await build();
  const code = e
    .link(moire)
    .source.replaceAll('Moiré', 'New')
    .replaceAll('pearls', 'seeds')
    .replaceAll('shards', 'dust')
    .replaceAll('bloom', 'petals')
    .replaceAll('backdrop', 'canvas');
  const plan = accept(e, code);
  assert.equal(plan.swarm.forms[plan.routes.morphTarget].model.name, 'Corona');
  assert.equal(plan.swarm.forms[plan.routes.scatterTarget].actor, 2);
  assert.equal(plan.weave.memory, 'seeds');
  near(e.modulate(2, field, attack).scatter, 0.85);
  const duplicate = code
    .replace('let petals', 'let copy : Entity = Corona(ink: rose)\n  let petals')
    .replace('ring.morph(petals)', 'ring.morph(copy)');
  assert.match(e.compile(duplicate).message, /morph target in choreograph/);
});

test('preview, failed hot edits, heap growth and unlinked scores cannot corrupt a live program', async () => {
  const e = await build(),
    plan = accept(e, moire);
  const sample = () => e.modulate(2, field, attack);
  const prev = sample();
  const softer = moire.replace('strike * 0.85', 'strike * 0.23');
  assert.ok(e.check(softer).ok);
  assert.deepEqual(sample(), prev);
  for (const [from, to, reason] of [
    ['field.level * 0.75', 'field.level * 0.75beat', /unitless/],
    ['pearls.transient', 'pearls[10].pulse', /9/],
    ['field.correlation', 'field.transient', /StereoField offers/],
    ['pearls.beat', 'pearls.level', /Memory<Passage> offers/],
    ['width + field.level', 'lift + field.level', /Unknown name/],
    ['ring.ripple <-', 'ring.bend <-', /already bound/],
    ['ring.morph(bloom)', 'ring.morph(song)', /Expected Entity/],
    ['ring.scatter(shards)', 'ring.scatter(oops)', /Unknown name/],
    ['backdrop.q13', 'backdrop.q33', /q32/],
    ['backdrop.q13', 'backdrop.q25', /both write q25/],
    ['release: 1.15s', 'release: 1beat', /time unit/],
    ['release: 1.15s', 'release: 49ms', /50/],
    ['pearls.manual', 'song.level', /found Track/],
  ]) {
    const source = moire.replace(from, to);
    assert.notEqual(source, moire);
    const bad = e.compile(source);
    assert.equal(bad.ok, false, to);
    assert.match(bad.message, reason);
    const origin = bad.file === 'Midway.mleko' ? files[bad.file] : source;
    if (to === 'backdrop.q25') {
      assert.equal(bad.file, 'Midway.mleko');
      assert.equal(bad.rootOffset, source.indexOf('import scene'));
    } else assert.equal(bad.file, 'Moire.mleko');
    assert.equal(bad.line, origin.slice(0, bad.offset).split('\n').length);
    assert.equal(e.current, plan);
    assert.deepEqual(sample(), prev);
  }
  e.wasm.memory.grow(1);
  assert.deepEqual(sample(), prev);
  accept(e, softer);
  near(sample().scatter, 0.23);
  for (const code of [ice, duet]) {
    assert.equal(accept(e, code).routes, undefined);
    assert.equal(sample(), null);
  }
  accept(e, moire);
  assert.deepEqual(sample(), prev);
});

test('unroutable and oversized programs fail in Blood before installation', async () => {
  const e = await build();
  for (const [source, reason] of [
    ['bind ring.opacity <- 1', /needs a StereoField/],
    [stereo + 'let meter : Signal = stereo.level', /Add a bind/],
    [bank + 'bind ring.abstract <- gems.pulse', /choreograph/],
    [
      stereo + 'bind ring.ripple <- ' + '('.repeat(20) + 'stereo.level' + ')'.repeat(20),
      /too deeply/,
    ],
    [stereo + 'bind ring.ripple <- stereo.level' + ' + 1'.repeat(96), /192 operations/],
    [
      bank +
        'envelope(gems, release: 5s) envelope(gems, release: 50ms) bind ring.ripple <- gems.beat',
      /Duplicate envelope/,
    ],
  ])
    assert.match(e.check(add(source)).message, reason);
});

test('raw ABI v4 writes a bounded program and refuses malformed data without partial outputs', async () => {
  const engine = await build();
  const { wasm: w } = engine;
  const doc = milkCore.readScore(engine.link(moire).source);
  const code = readEntityScore(doc.code, doc.preset, milkCore.catalogue, doc.start).code;
  const bytes = new TextEncoder().encode(code);
  const alloc = (n) => w.blood_alloc(n, 16);
  const src = alloc(bytes.length),
    text = alloc(512),
    record = alloc(720 * 8),
    obs = alloc(24 * 8),
    dst = alloc(41 * 8);
  new Uint8Array(w.memory.buffer, src, bytes.length).set(bytes);
  const slots = () => new Float64Array(w.memory.buffer, record, 720);
  const compile = (n) => w.mleko_compile(src, bytes.length, record, n, text, 512);
  slots().fill(42);
  assert.ok(compile(96) > 0);
  assert.ok(slots().every((x) => x === 42));
  assert.equal(compile(720), 0);
  assert.deepEqual(Array.from(slots().slice(0, 4)), [4, 7, 4, 67]);
  assert.deepEqual(Array.from(slots().slice(96, 98)), [1, 58]);
  const run = () => w.mleko_modulate(record + 96 * 8, 624, obs, 24, dst, 41);
  const output = new Float64Array(w.memory.buffer, dst, 41);
  const live = new Float64Array(w.memory.buffer, obs, 24);
  live.fill(0);
  for (let i = 0; i < 9; i++) live[4 + i * 2] = -1;
  live[4] = 0;
  live[5] = 2;
  assert.equal(run(), 41);
  near(output[6], 0.85);
  assert.deepEqual(Array.from(output.slice(39)), [1, 1]);
  for (const [array, index, value] of [
    [live, 0, NaN],
    [live, 5, 7],
    [slots(), 102, 200],
    [slots(), 144, 19],
    [slots(), 97, 193],
  ]) {
    const old = array[index];
    output.fill(-99);
    array[index] = value;
    assert.equal(run(), 0);
    assert.ok(output.every((x) => x === -99));
    array[index] = old;
  }
});

test('108,000 control snapshots across simulated loops stay bounded without growing the Wasm heap', async () => {
  const e = await build();
  accept(e, moire);
  const kinds = [
    'beat',
    'transient',
    'manual',
    'widen',
    'narrow',
    'fallback',
    'widen',
    'beat',
    'transient',
  ];
  const points = kinds.map((kind, i) => ({ key: i + 1, time: i * 2.7, kind }));
  const signal = { ...field };
  const heap = e.wasm.memory.buffer;
  const seen = new Set();
  for (let i = 0; i < 108000; i++) {
    const t = (i / 60) % 29;
    signal.sideEnergy = (i % 183) / 182;
    signal.midEnergy = 1 - signal.sideEnergy;
    signal.correlation = 1 - 2 * signal.sideEnergy;
    const m = e.modulate(t, signal, points, 4, (i % 275) / 60);
    seen.add(m.key);
    if (
      !(
        m.bend >= -1 &&
        m.bend <= 1 &&
        m.twist >= -1 &&
        m.twist <= 1 &&
        m.ripple >= 0 &&
        m.ripple <= 1 &&
        m.opacity >= 0 &&
        m.opacity <= 1 &&
        m.abstract >= 0 &&
        m.abstract <= 1 &&
        m.morph >= 0 &&
        m.morph <= 1 &&
        m.scatter >= 0 &&
        m.scatter <= 1 &&
        Math.abs(m.milk.q13) <= 32
      )
    )
      assert.fail('Out of bounds at ' + i);
  }
  assert.equal(seen.size, 10);
  assert.equal(e.wasm.memory.buffer, heap);
});
