import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createScoreDraft } from '../src/drafts.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const wasm = readFileSync(file('dist/mleko.wasm'));
const track = JSON.parse(readFileSync(file('assets/track.json')));
const neutral = Object.freeze({ other: 1, trance: 0, techno: 0, metal: 0 });
const event = (time, kind, confidence = 1) => ({ time, kind, confidence, bpm: 115 });
const map = {
  duration: 45,
  // Instantaneous BPMs on events deliberately disagree with the stable pulse.
  grid: {
    origin: 1,
    bpm: 120,
    confidence: 0.9,
    changes: [
      { time: 10, bpm: 60 },
      { time: 14, bpm: 180 },
      { time: 20, bpm: 120 },
    ],
  },
  events: [
    event(2, 'drop', 0.1),
    event(12, 'drop'),
    event(14, 'drop'),
    event(18, 'drop'),
    event(25, 'breakdown'),
  ],
};
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, x + ' expected ' + y);
const key = (anchor, style) =>
  anchor +
  ' mix(' +
  ['trance', 'techno', 'metal', 'neutral']
    .map((k) => k + ': ' + Number(style === k))
    .join(', ') +
  ', amount: 1, curve: hold)';
async function relay(...lines) {
  const engine = await makeEngine(wasm, track);
  const { source: original, ...options } = loadProject(engine, file('Relay.mleko'));
  const source = lines.length
    ? original.replace(/styles \{[^}]*\}/, 'styles {\n    ' + lines.join('\n    ') + '\n  }')
    : original;
  const plan = engine.compile(source, options);
  assert.ok(plan.ok, plan.message);
  engine.setStructure(map);
  return { engine, plan, options, source };
}
const times = (timeline) => timeline.entries.map((e) => e.time);

test('Relay resolves through tempo-only and simultaneous section boundaries in both directions', async () => {
  const { engine, plan, source, options } = await relay();
  const t = engine.styleTimeline();
  assert.ok(t.adaptive);
  assert.equal(t.confidence, 0.9);
  assert.deepEqual(
    t.entries.map((e) => e.index),
    plan.styles.map((_, i) => i)
  );
  assert.deepEqual(times(t), [1, 4, 7, 9, 9, 12, 21, 28, 25, null, null]);
  assert.equal(t.entries[3].status, 'shadowed');
  assert.equal(t.entries[4].status, 'key');
  assert.equal(t.entries.at(-1).status, 'reaction');
  assert.deepEqual([9.99, 10, 14, 20].map(t.tempoAt), [120, 60, 180, 120]);
  // The first drop is at beat 20. Its lead-in spans the change at 10 s.
  // Eight beats past the final drop crosses the change at 20 s.
  for (const [seconds, beats] of [
    [0, -2],
    [1, 0],
    [9, 16],
    [12, 20],
    [14, 22],
    [18, 34],
    [21, 42],
  ]) {
    near(t.beatAt(seconds), beats);
    near(t.secondsAt(beats), seconds);
  }
  for (const s of [12, 0.125, 22.4, 14.01, 19.999, 11.1, 18, 0, 45])
    near(t.secondsAt(t.beatAt(s)), s);
  assert.throws(() => t.beatAt(NaN), RangeError);
  assert.throws(() => t.secondsAt(Infinity), RangeError);
  const second = engine.check(source.replace('at drop(1)', 'at drop(2)'), options);
  assert.ok(second.ok, second.message);
  assert.equal(engine.styleTimeline(second).entries[5].time, 14);
});

test('the first drop sends the compiled style to the Milk registers and live scatter control', async () => {
  const { engine, plan } = await relay();
  const field = { sideEnergy: 0.1, midEnergy: 0.9, level: 0.5, correlation: 0.7 };
  const frame = (time) =>
    engine.modulate(time, field, [], 0, -1, engine.blendAt(time, neutral));
  const drop = frame(12);
  near(drop.scatter, 0.72);
  assert.equal(drop.genre, 'metal');
  const { values } = plan.milkRuntime.controls(12, { time: 12, modulation: drop });
  [values.q10, values.q11, values.q12, values.q13].forEach((value, i) =>
    near(value, [0, 0.2, 0.8, 0][i])
  );
  const before = frame(11.999);
  near(before.scatter, 0);
  near(before.weights.other, 0.82);
  assert.deepEqual(frame(12), drop);
});

test('a pinned grid overrides measured phase, meter and tempo while preserving section positions', async () => {
  const { engine, plan } = await relay(
    'grid(beats: 3, bars: 2, origin: 1.75s, tempo: 90bpm)',
    key('at 1.5beat', 'techno'),
    key('at 1bar', 'metal'),
    key('at 1phrase', 'neutral'),
    key('before drop(2) by 3beat', 'trance'),
    key('after breakdown(last) by 0.75beat', 'techno')
  );
  assert.deepEqual(plan.grid, { beats: 3, bars: 2, origin: 1.75, tempo: 90 });
  const t = engine.styleTimeline();
  assert.deepEqual(times(t), [2.75, 3.75, 5.75, 12, 25.5]);
  near(t.beatAt(0), -2.625);
  assert.equal(t.tempoAt(14), 90);
  assert.equal(engine.blendAt(12, neutral).trance, 1);
});

test('the final written key wins coincident anchors until a new recording separates them', async () => {
  const { engine, plan } = await relay(
    key('at 4beat', 'trance'),
    key('at 1bar', 'techno'),
    key('at 3s', 'metal'),
    key('at drop(last)', 'neutral')
  );
  const first = engine.styleTimeline();
  assert.deepEqual(
    first.entries.map((e) => e.status),
    ['shadowed', 'shadowed', 'key', 'key']
  );
  assert.equal(engine.blendAt(3, neutral).metal, 1);
  engine.setStructure({ duration: 12, tempo: 60, events: [] });
  const second = engine.styleTimeline();
  assert.equal(engine.current, plan);
  assert.deepEqual(times(second), [4, 4, 3, null]);
  assert.deepEqual(
    second.entries.map((e) => e.status),
    ['shadowed', 'key', 'key', 'missing']
  );
  assert.equal(engine.blendAt(3.9, neutral).metal, 1);
  assert.equal(engine.blendAt(4, neutral).techno, 1);
});

test('a missing or pre-roll section and an out-of-range phrase remain dormant without creating a zero key', async () => {
  const { engine } = await relay(
    key('before drop(1) by 32beat', 'trance'),
    key('at buildup(last)', 'metal'),
    key('at drop(4)', 'techno'),
    key('at 86400phrase', 'neutral')
  );
  const t = engine.styleTimeline();
  assert.deepEqual(
    t.entries.map((e) => e.status),
    ['early', 'missing', 'missing', 'late']
  );
  assert.deepEqual(times(t), [null, null, null, null]);
  const input = { other: 0.1, trance: 0.2, techno: 0.3, metal: 0.4 };
  for (const s of [0, 12, 25, 42]) assert.deepEqual(engine.blendAt(s, input), input);
  engine.setStructure({ duration: 26, tempo: 120, events: [event(16, 'drop')] });
  assert.equal(engine.styleTimeline().entries[0].time, 0);
  assert.equal(engine.blendAt(0, input).trance, 1);
});

test('an adaptive reaction integrates the intervening tempo changes during both ramps', async () => {
  const { engine } = await relay(
    key('at 0beat', 'techno'),
    'on buildup mix(trance: 1, techno: 0, metal: 0, neutral: 0, amount: 1, attack: 4beat, release: 8beat)'
  );
  engine.setStructure({ ...map, events: [event(9, 'buildup'), event(21, 'drop')] });
  near(engine.blendAt(9, neutral).trance, 0);
  near(engine.blendAt(10, neutral).trance, 0.5);
  near(engine.blendAt(12, neutral).trance, 1);
  // From 19⅓ s to 20 s there are two beats, then two more to 21 s.
  near(engine.blendAt(19 + 1 / 3, neutral).trance, 0.5);
  near(engine.blendAt(21, neutral).trance, 0);
});

test('invalid anchor edits keep the applied program, the checked preview and its source locations', async () => {
  const { engine, plan, source, options } = await relay();
  const draft = createScoreDraft(engine, source, options, plan);
  const revised = source.replace('at drop(1)', 'at drop(2)');
  draft.edit(options.filename, revised);
  const preview = draft.check();
  assert.ok(preview.ok, preview.message);
  const live = engine.styleTimeline();
  const checked = engine.styleTimeline(preview);
  assert.equal(checked.entries[5].time, 14);
  const previous = engine.blendAt(12, neutral);
  near(previous.metal, 0.8);
  near(engine.blendAt(12, neutral, preview).metal, 0);
  for (const [from, to] of [
    ['beats: 4', 'beats: 0'],
    ['bars: 4', 'bars: 3.5'],
    ['origin: auto', 'origin: 2beat'],
    ['origin: auto', 'origin: auto, tempo: 401bpm'],
    ['at 6beat', 'at 6beats'],
    ['at drop(2)', 'at drop(1.5)'],
    ['before drop(1) by 4beat', 'before drop(1) by 0beat'],
  ]) {
    const bad = revised.replace(from, to);
    draft.edit(options.filename, bad);
    const result = draft.check();
    assert.equal(result.ok, false, to);
    assert.equal(result.file, options.filename);
    assert.equal(result.line, bad.slice(0, bad.indexOf(to)).split('\n').length);
    assert.equal(engine.current, plan);
    assert.equal(engine.styleTimeline(), live);
    assert.equal(engine.styleTimeline(preview), checked);
    assert.deepEqual(engine.blendAt(12, neutral), previous);
    near(engine.blendAt(12, neutral, preview).metal, 0);
  }
});

test('clock scratch growth, checked drafts and legacy compiles cannot leak into each other', async () => {
  const { engine, plan, source, options } = await relay();
  const pinned = engine.check(
    source.replace('origin: auto', 'origin: 0s, tempo: 60bpm'),
    options
  );
  assert.ok(pinned.ok, pinned.message);
  const first = engine.styleTimeline();
  const pin = engine.styleTimeline(pinned);
  near(pin.secondsAt(6), 6);
  near(first.secondsAt(6), 4);
  const changes = Array.from({ length: 200 }, (_, i) => ({
    time: i + 1,
    bpm: i % 2 ? 60 : 180,
  }));
  engine.setStructure({
    duration: 225,
    grid: { origin: 0, bpm: 120, changes },
    events: [event(21, 'drop')],
  });
  const next = engine.styleTimeline();
  const audition = engine.styleTimeline(pinned);
  assert.notEqual(first, next);
  assert.notEqual(pin, audition);
  engine.wasm.memory.grow(1);
  for (const t of [221, 11, 190, 20.5, 0.25]) {
    near(next.secondsAt(next.beatAt(t)), t);
    near(audition.beatAt(t), t);
    near(pin.beatAt(t), t);
    near(first.secondsAt(6), 4);
  }
  assert.equal(next.entries[5].time, 21);
  const metal = engine.blendAt(21, neutral, plan);
  near(metal.metal, 0.8);
  for (const name of ['Cascade.mleko', 'Prism.mleko']) {
    const { source: legacy, ...opts } = loadProject(engine, file(name));
    const accepted = engine.compile(legacy, opts);
    assert.ok(accepted.ok, accepted.message);
    assert.equal(accepted.grid, undefined);
    assert.equal(engine.styleTimeline().adaptive, false);
    if (name === 'Prism.mleko') assert.deepEqual(engine.blendAt(21, neutral), neutral);
    else assert.notDeepEqual(engine.blendAt(21, neutral), metal);
    assert.deepEqual(engine.blendAt(21, neutral, plan), metal);
    assert.equal(engine.styleTimeline(pinned).entries[5].time, 21);
  }
  const restored = engine.compile(source, options);
  assert.ok(restored.ok, restored.message);
  assert.deepEqual(engine.blendAt(21, neutral), metal);
});
