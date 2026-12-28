import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { arrangeSections } from '../src/choreography/structure.mjs';
import { readEntityScore } from '../src/entity/score.mjs';
import { createScenePreview } from '../src/scene-preview.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const start = () => makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const filename = 'Moire.mleko';
const source = read(filename).toString();
const files = Object.fromEntries(
  ['Ice', 'Taffeta', 'Midway'].map((n) => [n + '.mleko', read(n + '.mleko').toString()])
);
const names = ['halo', 'spindle', 'bloom', 'shards'];
const createPreview = (engine) =>
  createScenePreview(null, { engine, arrangeSections, readEntityScore });
const events = [
  { time: 0, bpm: 120, kind: 'buildup', confidence: 1, end: 4 },
  { time: 4, bpm: 120, kind: 'drop', confidence: 1 },
  { time: 10, bpm: 120, kind: 'breakdown', confidence: 1 },
];
const structure = { duration: 16, events };

test('scrubbing a checked draft uses Blood timing and never replaces an applied performance', async () => {
  const engine = await start();
  const live = engine.compile(read('Veil.mleko').toString());
  const before = engine.swarm(4);
  const updated = {
    ...files,
    'Midway.mleko': files['Midway.mleko'].replace('count: 96,', 'count: 73,'),
  };
  const draft = engine.check(source, { filename, files: updated });
  assert.ok(draft.ok, draft.message);
  const preview = createPreview(engine);
  const frame = (section, beat) => preview.sample({ plan: draft, section, beat, names });
  const a = frame('buildup', 1.5);
  assert.equal(a.kind, 'morph');
  assert.equal(a.phase, 0.5);
  assert.equal(a.from, 'halo');
  assert.equal(a.to, 'spindle');
  const b = frame('drop', 0.75);
  assert.equal(b.kind, 'explode');
  assert.equal(b.count, 73);
  assert.equal(b.member, 'shards');
  assert.equal(b.flight, 0.875);
  assert.equal(frame('drop', 4).flight, 1);
  assert.equal(frame('drop', 9.5).flight, 0.5);
  assert.equal(frame('drop', 11.5).flight, 0);
  assert.equal(frame('breakdown', 5).abstract, 0.96);
  assert.equal(frame('drop', 0.75).flight, b.flight);
  assert.equal(engine.current, live);
  assert.deepEqual(engine.swarm(4), before);
  assert.throws(() => engine.previewCue(draft, live.swarm.timeline, NaN), /clock/);
});

test('preview follows contextual event order and matches Stage at the same playback clock', async () => {
  const engine = await start();
  const plan = engine.compile(source, { filename, files });
  assert.ok(plan.ok, plan.message);
  engine.setStructure(structure);
  const preview = createPreview(engine);
  const track = arrangeSections(plan.swarm.timeline, structure);
  for (const time of [0, 0.75, 4.375, 4.75, 5, 9.2, 10.1, 15, 5]) {
    const beat = time * 2;
    const active = engine.swarm(beat, 0, -1, { time });
    const check = preview.sample({ plan, track, time, beat, names });
    assert.equal(check.flight, active.flight);
    assert.equal(check.phase, active.phase);
    assert.equal(check.kind, active.cue.kind);
    assert.equal(check.abstract, active.cue.abstract);
    if (time === 4.375) assert.equal(check.from, 'spindle');
  }
  const fixed = engine.check(read('Veil.mleko').toString());
  const other = engine.previewCue(fixed, fixed.swarm.timeline, 4, { time: 21 });
  assert.equal(other.phase, 0.5);
  assert.equal(engine.current, plan);
  assert.equal(engine.sections.length, 3);
});

test('solo includes new, uncast geometry and fresh source changes, with no live scene required', async () => {
  const engine = await start();
  const preview = createPreview(engine);
  const solo =
    'score "Test" { entity Bud { repeat 12 as i { sphere(scale: 0.1) } } ' +
    'let bud : Entity = Bud(ink: rose) choreograph(ring, start: bud) { hold(1beat) } }';
  const entity = { name: 'bud', type: 'Bud', fields: [{ key: 'ink', value: 'rose' }] };
  const input = { actor: 'bud', solo, entity, beat: 1.5, names };
  assert.equal(preview.sample(input).parts, 12);
  assert.equal(preview.sample({ ...input, solo: solo.replace('12', '18') }).parts, 18);
  assert.equal(engine.current, undefined);
});

test('draft rewires can preview more actors than the live score without growing the WASM heap', async () => {
  const engine = await start();
  const live = engine.compile(read('Seed.mleko').toString());
  const before = engine.swarm(0);
  assert.equal(live.swarm.forms.length, 1);
  const draft = engine.check(source, { filename, files });
  const preview = createPreview(engine);
  const track = arrangeSections(draft.swarm.timeline, structure);
  const size = engine.wasm.memory.buffer.byteLength;
  for (let n = 0; n < 2000; n++) {
    const beat = 8 + (n % 120) / 20;
    const frame = preview.sample({ plan: draft, track, names, beat });
    assert.equal(frame.from, 'spindle');
    assert.equal(frame.member, 'shards');
  }
  assert.equal(engine.wasm.memory.buffer.byteLength, size);
  assert.equal(engine.current, live);
  assert.deepEqual(engine.swarm(0), before);
});

test('solo built-ins keep their own ink and animation parameters outside the cast', async () => {
  const preview = createPreview(await start());
  for (const [type, key, value, id, expected] of [
    ['robot', 'move', 'reach', 0, 3],
    ['butterfly', 'flutter', '1.67', 1, 1.67],
    ['prism', 'spin', '2.1', 2, 2.1],
  ]) {
    const entity = {
      name: 'extra',
      type,
      fields: [
        { key: 'ink', value: 'lime' },
        { key, value },
      ],
    };
    const solo =
      'score "Solo" { let extra : Entity = ' +
      type +
      '(ink: lime, ' +
      key +
      ': ' +
      value +
      ') choreograph(ring,start:extra) { hold(1beat) } }';
    const { layout } = preview.sample({ actor: 'extra', entity, solo });
    assert.equal(layout.source.actor, id);
    assert.equal(layout.source.motion, expected);
    assert.equal(layout.source.ink, '#c3ee69');
  }
});
