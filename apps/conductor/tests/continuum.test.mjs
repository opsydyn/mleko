import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createMotionSource } from '../src/motion-source.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const wasm = readFileSync(file('dist/mleko.wasm'));
const song = JSON.parse(readFileSync(file('assets/track.json')));
const scan = {
  duration: 40,
  grid: {
    origin: 1,
    bpm: 120,
    confidence: 1,
    changes: [
      { time: 6, bpm: 60 },
      { time: 12, bpm: 180 },
    ],
  },
  events: [{ time: 12, kind: 'drop', bpm: 180, confidence: 1 }],
};

async function setup(rows, bindings = []) {
  const engine = await makeEngine(wasm, song);
  const { source: base, ...options } = loadProject(engine, file('Relay.mleko'));
  const source = [
    base.slice(0, base.lastIndexOf('}')),
    ...bindings,
    '  motion(ring) {',
    ...rows.map((row) => '    ' + row),
    '  }',
    '}',
  ].join('\n');
  const plan = engine.compile(source, options);
  assert.ok(plan.ok, plan.message);
  engine.setStructure(scan);
  const seconds = (beat) => engine.motionTimeline().secondsAt(beat);
  const at = (beat, draft = plan) => engine.motionAt(seconds(beat), draft);
  return { engine, plan, options, source, seconds, at };
}

function near(a, b, tol = 1e-9) {
  assert.ok(Math.abs(a - b) < tol, a + ' expected ' + b);
}
function check(layout, expected, tol) {
  assert.ok(Array.isArray(layout.weights));
  assert.equal(layout.weights.length, expected.length);
  for (const [i, weight] of layout.weights.entries()) near(weight, expected[i], tol);
  near(
    layout.weights.reduce((a, b) => a + b),
    1
  );
  const power = expected.reduce((sum, w) => sum + w * w, 0);
  near(layout.cue.arc, Math.sqrt(Math.min(1, 2 * (1 - power))), tol);
}

const first = ['at 0beat show(halo)', 'at 1bar morph(bloom, over: 1phrase, twist: 0.6)'];
test('a third target carries the exact incoming blend before, at and after parity', async () => {
  const { engine, source, options, plan, at, seconds } = await setup(first);
  assert.deepEqual(plan.motionActors, ['halo', 'bloom', 'shards']);
  // The twelve-second drop is beat 16. The three interruptions cross two
  // tempo changes and reach the original morph at 25%, 50% and 75%.
  for (const [beat, bloom] of [
    [8, 0.15625],
    [12, 0.5],
    [16, 0.84375],
  ]) {
    const text = createMotionSource(source).insert({
      unit: 'beat',
      time: beat,
      kind: 'morph',
      target: 'shards',
      over: 1,
      durationUnit: 'bar',
      twist: -1,
    });
    const draft = engine.check(text, options);
    assert.ok(draft.ok, draft.message);
    const onset = at(beat, draft);
    assert.equal(onset.cue.motionIndex, 2);
    assert.equal(onset.target.actor, 2);
    check(onset, [1 - bloom, bloom, 0]);
    near(onset.cue.twist, 0.6);
    assert.deepEqual(onset.tailWeights, at(beat).tailWeights);
    assert.deepEqual(onset.tailWeights, at(beat - 1).weights);
    for (const offset of [-1e-6, 0, 1e-6]) {
      const pose = at(beat + offset, draft);
      check(pose, at(beat).weights, 1e-6);
      near(pose.cue.twist, onset.cue.twist);
    }
    const halfway = at(beat + 2, draft);
    check(halfway, [(1 - bloom) / 2, bloom / 2, 0.5]);
    // A separate beat → seconds → beat round trip can lose a few ulps.
    const previous = at(beat + 1, draft);
    halfway.tailWeights.forEach((value, i) => near(value, previous.weights[i], 1e-12));
    near(halfway.cue.twist, -0.2);
    check(at(beat + 4, draft), [0, 0, 1]);
    // Neither a seek nor a live query may overwrite the draft result.
    engine.wasm.memory.grow(1);
    assert.deepEqual(at(beat + 2, draft), halfway);
    assert.deepEqual(
      engine.swarm(0, 0, -1, { time: seconds(beat) }).weights,
      at(beat).weights
    );
    assert.equal(engine.current, plan);
  }
});

const chain = [
  'at 0beat show(halo)',
  'at 2beat morph(bloom, over: 4beat, twist: 0.6)',
  'at 4beat morph(shards, over: 4beat, twist: -1)',
];
test('reversals and repeats retain every actor, with identical mixes on direct seeks', async () => {
  const { engine, at, seconds } = await setup([
    'at 10beat morph(shards, over: 4beat, twist: 0.8)',
    'at 8beat morph(halo, over: 4beat, twist: 0.2)',
    'at 6beat morph(halo, over: 4beat, twist: 0.6)',
    ...chain.toReversed(),
    'at 13beat show(bloom)',
    'at 13.25beat morph(shards, over: 2beat, twist: 1)',
  ]);
  const last = at(12);
  check(last, [0.40625, 0.03125, 0.5625]);
  check(at(6), [0.25, 0.25, 0.5]);
  check(at(8), [0.625, 0.125, 0.25]);
  check(at(10), [0.8125, 0.0625, 0.125]);
  check(at(13), [0, 1, 0]);
  // The hard cut blocks the older halo from leaking into the new trail.
  assert.deepEqual(at(13.5).tailWeights, [0, 1, 0]);
  for (const beat of [12, 2, 9.5, 0, 13, 11, 6, 12]) {
    const stage = engine.swarm(0, 0, -1, { time: seconds(beat) });
    assert.deepEqual(stage.weights, at(beat).weights);
    assert.deepEqual(stage.tailWeights, at(beat).tailWeights);
  }
  check(last, [0.40625, 0.03125, 0.5625]);
  assert.deepEqual(at(12), last);
});

test('the mixed core survives launch and a partial return under independent abstraction', async () => {
  const { at } = await setup([
    ...chain,
    'at 6beat explode(into: shards, count: 72, spread: 1, over: 2beat)',
    'at 7beat reassemble(halo, over: 2beat)',
    'at 0beat abstract(to: 0, over: 1beat)',
    'at 6beat abstract(to: 1, over: 4beat)',
  ]);
  const launch = at(6);
  check(launch, [0.25, 0.25, 0.5]);
  near(launch.cue.twist, -0.2);
  near(launch.flight, 0);
  check(at(7), launch.weights);
  near(at(7).flight, 0.875);
  const returning = at(8);
  check(returning, [0.625, 0.125, 0.25]);
  near(returning.cue.abstract, 0.5);
  near(returning.flight, 0.4375);
  check(at(9), [1, 0, 0]);
  near(at(9).flight, 0);
});

test('retiming a written redirect through the visual source editor follows a moving drop', async () => {
  const { engine, source, options, at, plan } = await setup([
    ...first,
    'at 6bar morph(shards, over: 1bar, twist: -1)',
  ]);
  const revised = createMotionSource(source).update(2, {
    unit: 'drop',
    occurrence: 1,
    offset: -4,
  });
  assert.match(revised, /before drop\(1\) by 4beat morph\(shards,/);
  const changed = engine.check(revised, options);
  assert.ok(changed.ok, changed.message);
  assert.deepEqual(
    createMotionSource(revised).rows.map(({ start, end, ...row }) => row),
    changed.motion
  );
  check(at(14, changed), [0.25, 0.25, 0.5]);
  const original = at(14);
  near(original.weights[2], 0);
  engine.setStructure({ ...scan, events: [{ ...scan.events[0], time: 8 }] });
  near(engine.motionTimeline(changed).entries[2].beat, 8);
  check(at(10, changed), [0.421875, 0.078125, 0.5]);
  const invalid = createMotionSource(revised).update(2, { target: 'song' });
  assert.equal(engine.check(invalid, options).ok, false);
  assert.equal(engine.current, plan);
  assert.deepEqual(at(14).weights, original.weights);
});

test('all eight cast slots participate even when multiple bindings share the same model', async () => {
  const extras = ['north', 'south', 'west', 'east', 'dawn'];
  const cast = ['halo', 'bloom', 'shards', ...extras];
  const { at, plan } = await setup(
    [
      'at 0beat show(halo)',
      ...cast
        .slice(1)
        .map((id, i) => 'at ' + (i + 1) + 'beat morph(' + id + ', over: 2beat, twist: 1)'),
    ],
    extras.map(
      (id, i) => 'let ' + id + ' : Entity = prism(ink: gold, spin: ' + (i + 1) * 0.25 + ')'
    )
  );
  assert.deepEqual(plan.motionActors, cast);
  check(
    at(8),
    [1, 1, 2, 4, 8, 16, 32, 64].map((n) => n / 128)
  );
  check(at(9), [0, 0, 0, 0, 0, 0, 0, 1]);
});
