import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const wasm = readFileSync(file('dist/mleko.wasm'));
const song = JSON.parse(readFileSync(file('assets/track.json')));
const fixed = { duration: 3000, grid: { origin: 0, bpm: 120, confidence: 1 }, events: [] };

async function setup(rows, scan = fixed) {
  const engine = await makeEngine(wasm, song);
  const { source: base, ...options } = loadProject(engine, file('Relay.mleko'));
  const source = [
    base.slice(0, base.lastIndexOf('}')),
    'motion(ring) {',
    'dynamics(inertia: 0.75, damping: 0.5, spring: 0.4, acceleration: continuous)',
    'at 0s show(halo)',
    ...rows,
    '}',
    '}',
  ].join('\n');
  const plan = engine.compile(source, options);
  assert.ok(plan.ok, plan.message);
  engine.setStructure(scan);
  const at = (seconds, draft = plan) => engine.motionAt(seconds, draft);
  return { engine, plan, options, source, at };
}

const value = (p) => [...p.weights, p.cue.twist, p.flight];
const velocity = (p) => [...p.velocity, p.cue.twistVelocity, p.cue.flightVelocity];
const acceleration = (p) => [...p.acceleration, p.cue.twistAcceleration, p.cue.flightAcceleration];
function near(a, b, tol = 1e-10) {
  assert.ok(Math.abs(a - b) <= tol, a + ' expected ' + b);
}
function bounded(p) {
  near(p.weights.reduce((a, b) => a + b), 1);
  assert.ok(p.weights.every((x) => x >= 0 && x <= 1));
  assert.ok(p.flight >= 0 && p.flight <= 1 && Math.abs(p.cue.twist) <= 2);
  assert.ok(velocity(p).every(Number.isFinite) && acceleration(p).every(Number.isFinite));
}

// Independently check the *positions* on each side. This would catch an
// acceleration buffer with correct values but a different displayed curve.
function derivativeCheck(at, t) {
  const p = at(t);
  bounded(p);
  for (const step of [-1 / 4096, 1 / 4096]) {
    const [a, b, c, d] = [1, 2, 3, 4].map((n) => value(at(t + n * step)));
    value(p).forEach((x, i) => {
      const rate = (18 * (a[i] - x) - 9 * (b[i] - x) + 2 * (c[i] - x)) / (6 * step);
      const accel =
        (-104 * (a[i] - x) + 114 * (b[i] - x) - 56 * (c[i] - x) + 11 * (d[i] - x)) /
        (12 * step * step);
      near(rate, velocity(p)[i], 1e-6);
      near(accel, acceleration(p)[i], 2e-5);
    });
  }
}

test('dynamic morphs carry acceleration across a tempo marker, reversals and fresh seeks', async () => {
  const scan = {
    duration: 40,
    grid: {
      origin: 0, bpm: 120, confidence: 1,
      changes: [{ time: 2, bpm: 60 }, { time: 3, bpm: 180 }],
    },
    events: [{ time: 3, kind: 'drop', bpm: 180, confidence: 1 }],
  };
  const { engine, plan, at } = await setup([
    'at 0beat morph(bloom, over: 2bar, twist: 1.5)',
    'at 1bar morph(shards, over: 2bar, twist: -1)',
    'at drop(1) morph(halo, over: 2bar, twist: 0.5, momentum: carry)',
  ], scan);
  assert.deepEqual(plan.dynamics, { inertia: 0.75, damping: 0.5, spring: 0.4, acceleration: 'continuous' });
  assert.equal(at(2).cue.momentum, 'carry');
  assert.ok(Math.hypot(...at(2).acceleration) > 0.05);
  const first = at(2);
  derivativeCheck(at, 3);
  derivativeCheck(at, 2);
  const end = engine.motionTimeline().entries.at(-1).end;
  assert.equal(at(end).weights[0], 1);
  assert.ok([...velocity(at(end)), ...acceleration(at(end))].every((v) => v === 0));
  engine.wasm.memory.grow(1);
  assert.deepEqual(at(2), first);
});

test('each dynamics control changes the path and explicit reset still stops motion', async () => {
  const { engine, plan, at, source, options } = await setup([
    'at 0beat morph(bloom, over: 2bar, twist: 1)',
    'at 3beat morph(shards, over: 1bar, twist: -1, momentum: reset)',
  ]);
  assert.equal(at(1.5).cue.momentum, 'reset');
  assert.ok(velocity(at(1.5)).every((v) => v === 0));
  near(at(2.5).weights[2], 0.5);
  for (const [field, replacement] of [
    ['inertia: 0.75', 'inertia: 0'],
    ['spring: 0.4', 'spring: 1'],
    ['damping: 0.5', 'damping: 0'],
  ]) {
    const draft = engine.check(source.replace(field, replacement), options);
    assert.ok(draft.ok, draft.message);
    assert.ok(Math.abs(at(1.25, draft).weights[1] - at(1.25).weights[1]) > 0.001);
  }
  for (const bad of ['inertia: 1.001', 'inertia: -1', 'inertia: fast', 'damp: 1']) {
    assert.equal(engine.check(source.replace('inertia: 0.75', bad), options).ok, false);
  }
  assert.equal(engine.current, plan);
});

test('dynamics accepts interrupted flight and extreme duration ratios without leaving bounds', async () => {
  const { at } = await setup([
    'at 0beat explode(into: shards, count: 100, spread: 1.5, over: 4beat)',
    'at 1beat morph(bloom, over: 4beat, twist: 2)',
    'at 4beat morph(shards, over: 0.125beat, twist: -2)',
    'at 4.0625beat morph(halo, over: 256phrase, twist: 2)',
  ]);
  assert.ok(at(0.5).flight > 0);
  assert.ok(at(0.5).cue.flightAcceleration < 0);
  derivativeCheck(at, 0.5);
  for (let i = 0; i < 128; i++) {
    bounded(at(2 + i / 2048));
    bounded(at(2.03125 + i * 8));
  }
});
