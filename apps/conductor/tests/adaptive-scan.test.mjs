import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectStructure } from '../src/choreography/structure.mjs';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from '../tools/project.mjs';

// Listener feature arrays, in 10 ms hops. No PCM or renderer is involved.
function observations(length) {
  const values = Array.from({ length: 4 }, () => new Float32Array(length));
  const [power, low, air, bpm] = values;
  const hits = new Uint8Array(length);
  return {
    power,
    low,
    air,
    bpm,
    hits,
    scan: () => detectStructure(power, low, air, bpm, hits),
    attack(i, body = 0.1) {
      power[i] = 0.12;
      low[i] = body;
      hits[i] = 1;
    },
  };
}

test('empty scans, silence, and attacks without a tempo lock keep a neutral clock', () => {
  const neutral = { origin: 0, bpm: 120, changes: [], confidence: 0 };
  assert.deepEqual(observations(0).scan().grid, neutral);
  const silence = observations(900);
  silence.bpm.fill(140); // A stale BPM memory cannot establish an audible pulse.
  assert.deepEqual(silence.scan().grid, neutral);
  const isolated = observations(220);
  isolated.attack(40);
  assert.deepEqual(isolated.scan().grid, neutral);
});

test('the first reliable pulse can precede the tempo lock, after silence and a stray pickup', () => {
  const t = observations(1400);
  t.attack(28);
  t.bpm.fill(120, 335);
  for (let i = 135; i < t.bpm.length; i += 50) {
    t.attack(i);
    t.attack(i + 25, 0.005);
  }
  const { grid } = t.scan();
  assert.equal(grid.origin, 1.35);
  assert.equal(grid.bpm, 120);
  assert.deepEqual(grid.changes, []);
  assert.ok(grid.confidence > 0.8 && grid.confidence <= 1);
});

test('a steady record can establish a beat with no detected sections', () => {
  const t = observations(1600);
  t.power.fill(0.12);
  t.low.fill(0.1);
  t.air.fill(0.05);
  t.bpm.fill(125, 210);
  for (let i = 18; i < t.bpm.length; i += 48) t.hits[i] = 1;
  const { events, tempo, grid } = t.scan();
  assert.deepEqual(events, []);
  assert.equal(tempo, 125);
  assert.equal(grid.origin, 0.18);
  assert.equal(grid.bpm, 125);
  assert.deepEqual(grid.changes, []);
  assert.ok(grid.confidence > 0.8);
});

test('sustained tempo changes retain their start, disregarding jitter, fills and a break', () => {
  const t = observations(3600);
  t.power.fill(0.12);
  t.low.fill(0.1);
  for (let i = 0; i < 1000; i += 50) t.hits[i] = 1;
  for (let i = 0; i < 1000; i++) t.bpm[i] = [119.9, 120, 120.1][i % 3];
  t.bpm.fill(180, 400, 460);
  t.bpm.fill(150, 1000, 2600);
  t.bpm.fill(0, 1700, 1990);
  t.bpm.fill(100.5, 2600);
  const first = t.scan().grid;
  assert.equal(first.origin, 0);
  assert.equal(first.bpm, 120);
  assert.deepEqual(first.changes, [
    { time: 10, bpm: 150 },
    { time: 26, bpm: 100.5 },
  ]);
  assert.deepEqual(t.scan().grid, first);
});

test('a short tempo observation carries no phase confidence without repeated attacks', () => {
  const t = observations(90);
  t.power.fill(0.12);
  t.bpm.fill(96.3);
  assert.deepEqual(t.scan().grid, { origin: 0, bpm: 96.3, changes: [], confidence: 0 });
});

test('a late lock on a short passage looks behind it, without anchoring to silence', () => {
  const t = observations(1510);
  for (let i = 1200; i < 1510; i += 50) t.attack(i);
  t.bpm.fill(120, 1400);
  const { grid } = t.scan();
  assert.equal(grid.origin, 12);
  assert.ok(grid.confidence > 0.5);
});

test('one WASM score follows a new pickup and tempo shift on a replacement scan', async () => {
  const file = (name) => new URL('../' + name, import.meta.url);
  const engine = await makeEngine(
    readFileSync(file('dist/mleko.wasm')),
    JSON.parse(readFileSync(file('assets/track.json')))
  );
  const { source, ...options } = loadProject(engine, file('Prism.mleko'));
  const score = engine.compile(
    source.replace(
      '  envelope(',
      `  styles {
    at 2beat mix(trance: 1, techno: 0, metal: 0, neutral: 0, amount: 1, curve: hold)
    at 4bar mix(trance: 0, techno: 1, metal: 0, neutral: 0, amount: 1, curve: hold)
    at 1phrase mix(trance: 0, techno: 0, metal: 1, neutral: 0, amount: 1, curve: hold)
  }
  envelope(`
    ),
    options
  );
  assert.ok(score.ok, score.message);
  for (const [origin, secondTempo] of [
    [1, 150],
    [2, 100],
  ]) {
    const t = observations(2400);
    const start = origin * 100;
    t.power.fill(0.12, start);
    t.low.fill(0.1, start);
    t.bpm.fill(120, start + 200, start + 800);
    t.bpm.fill(secondTempo, start + 800);
    for (let i = start; i < start + 800; i += 50) t.hits[i] = 1;
    for (let i = start + 800; i < 2400; i += 6000 / secondTempo) t.hits[i] = 1;
    engine.setStructure(t.scan());
    const times = engine.styleTimeline().entries.map((e) => e.time);
    assert.deepEqual(times, [origin + 1, origin + 8, origin + 8 + (16 * 60) / secondTempo]);
    assert.equal(engine.current, score);
  }
});
