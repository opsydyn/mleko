import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { milkCore } from '../src/milk/core.mjs';
import { readEntityScore } from '../src/entity/score.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const build = () => makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const [ice, lacquer, midway, taffeta, duet] = ['Ice', 'Lacquer', 'Midway', 'Taffeta', 'Duet'].map(
  (n) => read(n + '.mleko').toString()
);
const addFabric = (base) =>
  base.slice(0, base.lastIndexOf('}')) + taffeta.slice(taffeta.indexOf('  let field'));
const insert = (source, marker, text) => source.replace(marker, text + '\n  ' + marker);

function good(record, kind) {
  assert.ok(record.ok, JSON.stringify([record.message, record.line, record.column]));
  assert.equal(record.kind, kind);
  return record;
}

test('capabilities come from the program, independent of title, bank names and Track spelling', async () => {
  const engine = await build(),
    heap = engine.wasm.memory;
  for (const [code, kind] of [
    [taffeta, 'weave'],
    [ice, 'stage'],
    [lacquer, 'stage'],
    [midway, 'stage'],
    [duet, 'hybrid'],
  ]) {
    const src = code
      .replace(/score "[^"]+"/, 'score "Same 🌗"')
      .replace(/local\([^)]*\)/, kind === 'weave' ? 'local("Night Current")' : 'local()')
      .replaceAll('pearls', 'temporary')
      .replace(/(?<![.])\bdots\b/g, 'pearls')
      .replaceAll('temporary', 'dots');
    const record = good(engine.compile(src), kind);
    assert.equal(record.title, 'Same 🌗');
    assert.equal(engine.wasm.memory, heap);
    if (kind !== 'stage') assert.equal(record.weave.memory, 'dots');
  }
});

test('one program checks both pluck overloads, with interleaved declarations and handlers', async () => {
  const e = await build();
  const head = taffeta.slice(taffeta.indexOf('  let field'), taffeta.indexOf('  on pluck'));
  const part = taffeta.slice(taffeta.indexOf('  on pluck'), taffeta.lastIndexOf('}'));
  const interleaved = insert(insert(ice, 'listen(song', head), 'on pluck(dots)', part);
  const a = good(e.compile(ice), 'stage');
  const taps = e.pluck(0, 0);
  const w = good(e.compile(taffeta), 'weave');
  const hybrid = good(e.compile(interleaved), 'hybrid');
  assert.equal(hybrid.rows, a.rows);
  assert.equal(hybrid.length, 0.375);
  assert.equal(hybrid.weave.length, 2);
  assert.deepEqual(hybrid.weave.discovery, w.weave.discovery);
  assert.equal(hybrid.weave.placementStart, interleaved.indexOf('on pluck(pearls)'));
  assert.deepEqual(e.pluck(0, 0), taps);
  assert.ok(e.mesh(12).length);
  assert.ok(Object.isFrozen(hybrid.weave.positions));
});

test('cross-domain type errors preserve the whole running score and point at source', async () => {
  const e = await build();
  const running = good(e.compile(duet), 'hybrid'),
    taps = e.pluck(0, 0);
  const bad = [
    ['monitor(pearls', 'monitor(dots', /Expected Memory<Passage>, found Memory<Pitch/],
    ['hold(pearls)', 'hold(dots)', /Expected Memory<Passage>, found Memory<Pitch/],
    ['discover(pearls', 'discover(dots', /Expected Memory<Passage>/],
    ['let field', 'let ring', /Duplicate name/],
    ['analyse(song)', 'analyse(arc)', /Expected Track, found Stem/],
    ['analyse(song)', 'analyse(clip)', /Unknown name/],
    ['analyse(song)', 'analyse(t)', /Unknown name/],
    ['bind silk.fold', 'bind ring.fold', /Expected Fabric, found Surface/],
    ['field.sideEnergy', 'song.sideEnergy', /Expected StereoField, found Track/],
    ['fade: 5ms', 'fade: 5beat', /time unit/],
    ['0.5beat', '0.5s', /beat/],
    ['let clip : Clip', 'let clip : Event<Note>', /Expected Clip, found Event<Note>/],
    ['Event<Return>', 'Event<Hit>', /Expected Event<Return>, found Event<Hit>/],
    [
      'let silk',
      'let silk : Fabric = weave(threads: 92, material: ice) let second',
      /Only one Fabric/,
    ],
    ['on hold(pearls)', 'on pluck(pearls)', /Duplicate event/],
    ['on pluck(pearls)', 'place(pearls, key: 1, at: 35ms) on pluck(pearls)', /samples/],
  ];
  for (const [needle, replacement, message] of bad) {
    const src = duet.replace(needle, replacement);
    assert.notEqual(src, duet);
    const r = e.compile(src);
    assert.equal(r.ok, false, replacement);
    assert.match(r.message, message);
    assert.equal(e.current, running);
    assert.deepEqual(e.pluck(0, 0), taps);
  }
  const both = insert(
    duet,
    'on notes as n',
    taffeta.slice(taffeta.indexOf('  let field'), taffeta.indexOf('  on pluck'))
  );
  const wrong = e.compile(both.replace('dots[n.pitch]', 'pearls[n.pitch]'));
  assert.match(wrong.message, /Expected Memory<Pitch, Mark<Clip>>, found Memory<Passage>/);
  assert.equal(wrong.offset, both.indexOf('dots[n.pitch]'));
});

test('neither branch of a hybrid can be ignored to accept an incomplete score', async () => {
  const e = await build();
  for (const code of [
    duet.replace(/show\(ring.*\)/, ''),
    duet.replace(/bind silk.fold.*$/m, ''),
    duet.replace(/on hold\(pearls\)\s*\{[^}]*\}/, ''),
    insert(taffeta, 'let field', 'listen(song, sensitivity: 1, length: 1beat)'),
    insert(ice, 'listen(song', 'let field : StereoField = analyse(song)'),
  ]) {
    assert.equal(e.compile(code).ok, false);
    assert.equal(e.current, undefined);
  }
});

test('Milk, entity templates, handlers and audio use a single binding scope', async () => {
  const e = await build();
  const hybrid = addFabric(midway);
  const r = good(e.compile(hybrid), 'hybrid');
  assert.equal(r.swarm.forms[0].actor, 3);
  assert.equal(r.swarm.forms[0].model.name, 'Orrery');
  assert.equal(r.milk.name, 'backdrop');
  for (const [name, pattern] of [
    ['Orrery', /Duplicate name/],
    ['backdrop', /Duplicate binding/],
    ['halo', /Duplicate name/],
  ]) {
    const bad = hybrid.replace('let field', 'let ' + name);
    assert.match(e.compile(bad).message, pattern);
  }
  assert.match(
    e.check(hybrid.replace('analyse(song)', 'analyse(Orrery)')).message,
    /found entity template/
  );
  assert.match(
    e.check(hybrid.replace('analyse(song)', 'analyse(backdrop)')).message,
    /found Milk.Preset/
  );
  assert.match(
    e.check(insert(taffeta, 'let field', '@template Bad')).message,
    /Reserved compiler token/
  );
  assert.equal(e.current, r);
});

test('hybrid spans survive non-ASCII, CRLF, removed archives, expanded cues and manual placements', async () => {
  const e = await build();
  const source =
    '\ufeff# 漆 🪩\r\n' +
    insert(
      addFabric(midway),
      'on pluck(pearls)',
      'place(pearls, key: 4, at: 98765samples)'
    ).replaceAll('\n', '\r\n');
  const { weave } = good(e.check(source), 'hybrid');
  assert.equal(weave.memory, 'pearls');
  assert.equal(
    source.slice(weave.placementStart, weave.placementEnd),
    'place(pearls, key: 4, at: 98765samples)'
  );
  assert.equal(
    source.slice(weave.discoveryStart, weave.discoveryEnd),
    'discover(pearls, beats: 1, transients: 1, width: 1)'
  );
  const bad = source.replace('monitor(pearls', 'monitor(missing');
  const d = e.check(bad);
  assert.equal(d.offset, bad.indexOf('missing'));
  assert.equal(d.line, bad.slice(0, d.offset).split('\r\n').length);
  assert.equal(d.column, 13);
  assert.equal(e.current, undefined);
});

test('drafts validate shaders without replacing live performance or mutating its controls', async () => {
  const e = await build();
  const init = good(e.compile(ice), 'stage');
  const pluck = e.pluck(5, 0);
  const draft = good(e.check(addFabric(midway)), 'hybrid');
  assert.equal(draft.milkRuntime, undefined);
  const bad = midway.replace('float ax = abs(x);', 'float ax = missing(x);');
  for (const fn of [e.check, e.compile])
    assert.match(fn(bad).message, /Unsupported shader function missing/);
  assert.equal(e.current, init);
  assert.deepEqual(e.pluck(5, 0), pluck);
  const concert = good(e.compile(midway), 'stage');
  const before = concert.milkRuntime.controls(0);
  good(e.check(taffeta), 'weave');
  assert.equal(e.current, concert);
  assert.deepEqual(concert.milkRuntime.controls(0), before);
});

test('no stale stage after Weave commit, even across heap growth and repeated swaps', async () => {
  const e = await build();
  let first;
  for (let n = 0; n < 40; n++) {
    good(e.compile(ice), 'stage');
    if (!n) first = e.pluck(0, 0);
    if (n === 3) e.wasm.memory.grow(1);
    assert.deepEqual(e.pluck(0, 0), first);
    assert.equal(e.frame(0).length, 24);
    good(e.compile(taffeta), 'weave');
    assert.deepEqual(e.pluck(0, 0, 0.7), []);
    assert.throws(() => e.frame(0), /No active stage/);
    assert.throws(() => e.mesh(12), /No active stage/);
  }
});

test('raw ABI v3 checks all four programs and a hybrid without JS dispatch and commits atomically', async () => {
  const { wasm } = await build();
  const source = wasm.blood_alloc(16384, 16),
    record = wasm.blood_alloc(96 * 8, 16),
    text = wasm.blood_alloc(512, 16);
  const slots = () => new Float64Array(wasm.memory.buffer, record, 96);
  const call = (code, n = 96, t = 512) => {
    const bytes = typeof code === 'string' ? new TextEncoder().encode(code) : code;
    new Uint8Array(wasm.memory.buffer, source, bytes.length).set(bytes);
    return wasm.mleko_compile(source, bytes.length, record, n, text, t);
  };
  const doc = milkCore.readScore(midway);
  const lowered = readEntityScore(doc.code, doc.preset, milkCore.catalogue, doc.start).code;
  for (const [score, flags] of [
    [lowered, 1],
    [duet, 3],
    [taffeta, 2],
    [ice, 1],
    [lacquer, 1],
  ]) {
    assert.equal(call(score), 0);
    assert.deepEqual([...slots().slice(0, 4)], [3, flags, 4, 67]);
    assert.equal(slots()[4], flags & 1 ? 1 : 0);
    assert.equal(slots()[67], flags & 2 ? 2 : 0);
    if (flags === 1)
      assert.ok(
        slots()
          .slice(67)
          .every((v) => v === 0)
      );
    if (flags === 2)
      assert.ok(
        slots()
          .slice(4, 67)
          .every((v) => v === 0)
      );
  }
  const prev = [...slots()];
  const bad = duet.replace('monitor(pearls', 'monitor(dots');
  const off = new TextEncoder().encode(bad.slice(0, bad.indexOf('monitor(dots') + 8)).length;
  assert.equal(call(bad), off + 1);
  assert.deepEqual([...slots()], prev);
  for (const args of [
    [ice, 95],
    [duet, 96, 80],
    [Uint8Array.of(255, 255)],
    [lowered.replace('@actor(Orrery', '@actor(song')],
  ]) {
    assert.ok(call(...args) > 0);
    assert.deepEqual([...slots()], prev);
  }
});
