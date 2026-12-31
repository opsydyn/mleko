import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../../src/engine.mjs';
import { makeEntityMesh } from '../../src/entity/geometry.mjs';
import { sampleSurface } from '../../src/choreography/surface.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const veil = read('Veil.mleko').toString(),
  flux = read('Flux.mleko').toString();
const start = () => makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const compile = (e, s) => {
  const patch = e.compile(s);
  assert.ok(patch.ok, patch.message + ' on line ' + patch.line);
  return patch.swarm;
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' expected ' + b);

test('the 32-beat score samples morphing, launch, hold and return at exact beats', async () => {
  const e = await start();
  const { timeline, forms } = compile(e, veil);
  assert.equal(timeline.length, 32);
  assert.equal(forms.length, 4);
  assert.deepEqual(
    timeline.cues.map((c) => c.start),
    [0, 2, 6, 8, 9, 10, 12, 14, 18, 20, 24, 26, 28]
  );
  assert.equal(e.swarm(0).source.model.name, 'Luna');
  const mid = e.swarm(4);
  assert.equal(mid.cue.kind, 'morph');
  assert.equal(mid.source.model.name, 'Luna');
  assert.equal(mid.target.model.name, 'Aurelia');
  near(mid.cue.arc, 1);
  near(mid.phase, 0.5);
  near(mid.flight, 0);
  assert.equal(e.swarm(6).source, mid.target);
  const a = e.swarm(8.5),
    b = e.swarm(9.9),
    c = e.swarm(11);
  assert.equal(a.cue.kind, 'explode');
  near(a.flight, 0.875);
  assert.equal(b.cue.kind, 'hold');
  near(b.flight, 1);
  assert.equal(c.cue.kind, 'reassemble');
  near(c.flight, 0.5);
  assert.equal(c.cue.count, 108);
  assert.equal(a.cue.member, b.cue.member);
  assert.equal(b.cue.member, c.cue.member);
  assert.equal(c.cue.member.actor, 1);
  assert.equal(e.swarm(12).source.model.name, 'Iris');
  near(e.swarm(12).flight, 0);
  assert.equal(e.swarm(26).cue.member.model.name, 'Aurelia');
  assert.equal(e.swarm(26).cue.count, 72);
  for (const beat of [0, 2.1, 8.5, 9, 10, 11, 11.75, 16, 19, 22, 24, 26, 28, 30]) {
    const repeated = e.swarm(beat + 32 * 91),
      original = e.swarm(beat);
    assert.equal(repeated.cue.index, original.cue.index);
    near(repeated.flight, original.flight);
    near(repeated.phase, original.phase);
    assert.equal(repeated.source, original.source);
  }
  assert.deepEqual(e.swarm(32), e.swarm(0));
  assert.deepEqual(e.swarm(4), mid);
});

test('abstraction ramps continuously, follows live signals and stays bounded', async () => {
  const e = await start();
  compile(e, veil);
  near(e.swarm(0).cue.abstract, 0.14);
  near(e.swarm(1).cue.abstract, 0.07);
  near(e.swarm(2).cue.abstract, 0);
  near(e.swarm(4).cue.abstract, 0.085);
  near(e.swarm(14, 0, -1, { touch: 1 }).cue.abstract, 0.3);
  near(e.swarm(16, 0, -1, { touch: 1 }).cue.abstract, 0.65);
  near(e.swarm(18).cue.abstract, 1);
  near(e.swarm(19.99).cue.abstract, 1);
  near(e.swarm(24, 0, -1, { bass: 1 }).cue.abstract, 0.25);
  near(e.swarm(24, 0, -1, { bass: 8 }).cue.abstract, 1);
  for (const c of e.current.swarm.timeline.cues) {
    const t = c.start + c.over;
    near(e.swarm(t - 1e-7).cue.abstract, e.swarm(t).cue.abstract);
  }
});

test('non-looping track lands and stays on its last entity, with an explicit solo as a source', async () => {
  const e = await start();
  const seed = read('Seed.mleko').toString();
  const s = seed.replace(
    /swarm\(.*\)/,
    `let end : Entity = prism(ink: rose, spin: 0.3)
    choreograph(ring,start: centre) {
      hold(0.25beat)
      morph(end, over: 1.5beat, abstract: 0.72)
    }`
  );
  const { forms, timeline } = compile(e, s);
  assert.equal(forms[0].model.name, 'Seed');
  assert.equal(timeline.length, 1.75);
  assert.equal(forms[1].actor, 2);
  near(e.swarm(1).phase, 0.5);
  near(e.swarm(55).phase, 1);
  near(e.swarm(55).cue.abstract, 0.72);
  assert.equal(e.swarm(55).target, forms[1]);
  assert.throws(() => e.swarm(-1), /clock/);
});

test('bad edits leave the running choreography and audio plan unchanged', async () => {
  const e = await start();
  const { timeline } = compile(e, flux),
    previous = e.current;
  const state = e.swarm(6.6);
  for (const [a, b, re] of [
    ['start: dancer', 'start: song', /Entity/],
    ['morph(wings', 'morph(missing', /Entity/],
    ['hold(2beat)', 'hold(2ms)', /beat/],
    ['hold(2beat)', 'hold(0beat)', /between/],
    ['hold(2beat)', 'hold(2beat, abstract: 1.01)', /0 to 1/],
    ['hold(2beat)', 'hold(2beat, abstract: -1)', /0 to 1/],
    ['hold(2beat)', 'hold(2beat, abstract: webgl())', /Unknown Number/],
    ['hold(2beat)', 'reassemble(wings, over: 1beat)', /explode/],
    ['hold(1beat)', 'morph(wings, over: 1beat)', /Reassemble/],
    ['hold(1beat)', 'explode(into: crystal, over: 1beat)', /Reassemble/],
    ['morph(wings, over: 2beat', 'morph(wings', /duration/],
    ['count: 160', 'count: 160.5', /whole/],
    ['count: 160', 'count: 2049', /2048/],
    ['count: 160', 'count: 20, count: 40', /Duplicate/],
    ['spread: 0.95', 'spread: 4', /between/],
    ['folds: 3', 'folds: 13', /between/],
    ['morph(dancer', 'morph(wings', /return/],
    ['hold(2beat)', 'hold(2beat) '.repeat(64), /64 cues/],
    [
      '  on kick',
      '  swarm(ring, forms: [x], every: 2beat, scatter: 1beat)\n  on kick',
      /one choreograph/,
    ],
  ]) {
    const err = e.compile(flux.replace(a, b));
    assert.equal(err.ok, false, b);
    assert.match(err.message, re, b);
    assert.equal(e.current, previous);
    assert.equal(e.current.swarm.timeline, timeline);
    assert.deepEqual(e.swarm(6.6), state);
  }
  const bad = '# 🦋\n' + flux.replace('0.75beat', '0.75ms');
  const fault = e.compile(bad);
  assert.equal(fault.offset, bad.indexOf('0.75ms') + 4);
  assert.equal(e.current, previous);
});

test('8 unique roles fit alongside audio handlers, repeated cues reuse a slot', async () => {
  const e = await start();
  const example = (n) => {
    const ids = Array.from({ length: n }, (_, i) => 'item' + i);
    return (
      flux.slice(0, flux.indexOf('  let dancer')) +
      ids.map((id) => 'let ' + id + ' : Entity = prism(ink: ice, spin: 0.1)').join('\n') +
      '\nchoreograph(ring,start: item0){' +
      ids.map((id) => 'morph(' + id + ',over:1beat)').join('\n') +
      ' morph(item0,over:1beat)}\n' +
      flux.slice(flux.indexOf('  on kick'))
    );
  };
  assert.equal(compile(e, example(8)).forms.length, 8);
  assert.equal(e.swarm(8).target, e.swarm(0).source);
  assert.match(e.compile(example(9)).message, /8 actors/);
});

test('samples stay attached to their own joints and distribute by area', async () => {
  const e = await start();
  const { forms } = compile(e, veil);
  const mesh = makeEntityMesh(forms[0].model);
  const pose = mesh.pose({}, [1, 1, 1]);
  const points = sampleSurface(mesh, pose, 3, 1024);
  assert.deepEqual(points, sampleSurface(mesh, pose, 3, 1024));
  for (let i = 0; i < points.length; i += 4) {
    const id = points[i + 3];
    assert.ok(Number.isInteger(id) && id >= 0 && id < mesh.parts);
    assert.ok(Number.isFinite(points[i] + points[i + 1] + points[i + 2]));
  }
  const tri = { vertices: [], indices: [0, 1, 2, 3, 4, 5] };
  for (const j of [0, 1])
    for (const p of [
      [0, 0],
      [1, 0],
      [0, 1],
    ])
      tri.vertices.push(...p, 0, 0, 0, 1, 1, j);
  const rows = [
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 2, 0, 0, 3, 0, 2, 0, 0, 0, 0, 2, 0, 1, 1, 1, 0,
  ];
  const seeds = sampleSurface(tri, rows, 3, 1000);
  assert.equal(seeds.filter((v, i) => i % 4 === 3 && v === 1).length, 800);
  assert.ok(
    sampleSurface(
      tri,
      rows.map(() => 0),
      3,
      64
    ).every(Number.isFinite)
  );
});
