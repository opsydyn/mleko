import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createSceneClock } from '../src/scene-clock.mjs';
import { arrangeSections } from '../src/choreography/structure.mjs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const files = Object.fromEntries(
  ['Moire', 'Midway', 'Ice', 'Taffeta'].map((k) => [k + '.mleko', read(k + '.mleko').toString()])
);
const plan = engine.compile(files['Moire.mleko'], { filename: 'Moire.mleko', files });
const clock = createSceneClock(arrangeSections);
const timeline = plan.swarm.timeline;
function sample(track, beat) {
  const x = track.sample(beat);
  return engine.previewCue(plan, x.track, x.beat, { time: x.time });
}
test('example trace inherits the previous shape across event boundaries at different tempi', () => {
  for (const tempo of [30, 110, 134, 300]) {
    const track = clock.schedule(timeline, tempo, clock.example);
    assert.equal(track.length, 23);
    assert.equal(sample(track, 0).target.model.name, 'Spindle');
    const swarm = sample(track, 5.75);
    assert.equal(swarm.source.model.name, 'Spindle');
    assert.equal(swarm.cue.count, 96);
    assert.ok(Math.abs(swarm.flight - 0.875) < 1e-8);
    assert.equal(sample(track, 14).cue.kind, 'reassemble');
    const end = sample(track, 21.5);
    assert.equal(end.source.model.name, 'Corona');
    assert.ok(Math.abs(end.cue.abstract - 0.96) < 1e-8);
    assert.equal(sample(track, 4.9).source.model.name, 'Spindle');
  }
});
test('tightly spaced agent events use the same compression rules as music sections', () => {
  const track = clock.schedule(timeline, 120, [
    { at: 0, agent: 'Étoile', event: 'tool' },
    { at: 1, agent: 'Test', event: 'finish' },
  ]);
  const x = track.sample(0.5);
  assert.equal(x.local, 5.75);
  assert.equal(sample(track, 0.5).flight, 1);
  assert.equal(sample(track, 0.95).cue.kind, 'reassemble');
  assert.equal(sample(track, 1).source.model.name, 'Orrery');
  assert.equal(sample(track, 1).flight, 0);
  assert.equal(engine.current, plan);
});
test('event traces are bounded plain values and reject ambiguous times and names', () => {
  const [first, second] = clock.example;
  for (const bad of [
    null,
    [],
    [second],
    [first, first],
    [first, { ...second, at: Infinity }],
    [{ ...first, event: 'constructor' }],
    [{ ...first, event: [] }],
    [{ ...first, agent: null }],
    [{ ...first, agent: 'a'.repeat(65) }],
    Array(257).fill(first),
  ]) {
    assert.throws(() => clock.trace(bad));
  }
  const input = [{ ...first, agent: '  Scout  ', ignored: 1 }];
  const events = clock.trace(input);
  input[0].agent = 'Changed';
  assert.deepEqual(events[0], { at: 0, agent: 'Scout', event: 'start', section: 'buildup' });
  assert.ok(Object.isFrozen(events[0]));
  assert.throws(() => clock.schedule(timeline, 0, 'drop'));
  assert.throws(() => clock.schedule(timeline, 125, 'rain'));
});
test('tempo conversion is beat based and the rehearsal clock cannot advance the performance', () => {
  const clock1 = clock.schedule(timeline, 120, 'drop'),
    clock2 = clock.schedule(timeline, 60, 'drop');
  assert.equal(clock1.sample(2).time, 1);
  assert.equal(clock2.sample(2).time, 2);
  assert.equal(sample(clock1, 2).flight, sample(clock2, 2).flight);
  assert.equal(clock1.sample(40).beat, 11.5);
  assert.equal(sample(clock1, 11.5).flight, 0);
  assert.equal(engine.current, plan);
});
