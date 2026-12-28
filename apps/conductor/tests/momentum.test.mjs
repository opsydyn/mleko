import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const wasm = readFileSync(file('dist/mleko.wasm'));
const song = JSON.parse(readFileSync(file('assets/track.json')));
const fixed = { duration: 3000, grid: { origin: 0, bpm: 120, confidence: 1 }, events: [] };

async function setup(rows, scan = fixed, bindings = []) {
  const engine = await makeEngine(wasm, song);
  const { source: base, ...options } = loadProject(engine, file('Relay.mleko'));
  const source = [
    base.slice(0, base.lastIndexOf('}')),
    ...bindings,
    'motion(ring) {',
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

function near(value, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(value - expected) <= tolerance, value + ' expected ' + expected);
}

function bounded(pose) {
  const { weights, velocity, cue } = pose;
  assert.equal(velocity.length, weights.length);
  assert.ok(weights.every((w) => w >= 0 && w <= 1));
  assert.ok(pose.flight >= 0 && pose.flight <= 1);
  assert.ok(cue.arc >= 0 && cue.arc <= 1);
  assert.ok(cue.twist >= -2 && cue.twist <= 2);
  assert.ok(tangent(pose).every(Number.isFinite));
  near(
    weights.reduce((a, b) => a + b),
    1
  );
  near(
    velocity.reduce((a, b) => a + b),
    0
  );
}

const position = (p) => [...p.weights, p.cue.twist, p.cue.arc, p.flight];
const tangent = (p) => [
  ...p.velocity,
  p.cue.twistVelocity,
  p.cue.arcVelocity,
  p.cue.flightVelocity,
];

// Independent one-sided derivatives from positions in recording seconds.
// Check each component so even a reversal at unchanged speed is detected.
function checkTurn(at, t, h = 1 / 32768, tolerance = 2e-6) {
  const pose = at(t);
  bounded(pose);
  const now = position(pose);
  const rate = tangent(pose);
  assert.ok(
    Math.hypot(...pose.velocity, pose.cue.flightVelocity) > 1e-6,
    'the incoming shape must be moving'
  );
  for (const step of [-h, h]) {
    const a = position(at(t + step));
    const b = position(at(t + step * 2));
    const c = position(at(t + step * 3));
    for (let i = 0; i < rate.length; i++) {
      const measured =
        (18 * (a[i] - now[i]) - 9 * (b[i] - now[i]) + 2 * (c[i] - now[i])) / (6 * step);
      near(measured, rate[i], tolerance);
    }
  }
  return pose;
}

function checkLanding(at, end, actor) {
  const final = at(end);
  bounded(final);
  near(final.weights[actor], 1);
  near(final.cue.arc, 0);
  for (const v of tangent(final)) near(v, 0);
  assert.deepEqual(position(at(end + 1)), position(final));
}

test('carry inherits a moving legacy blend and reset retains the original ease', async () => {
  const { at, plan, engine, source, options } = await setup([
    'at 1bar morph(bloom, over: 2bar, twist: 0.6)',
    'at 6beat morph(shards, over: 1bar, twist: -0.8, momentum: carry)',
  ]);
  assert.equal(plan.motion[2].momentum, 'carry');
  assert.equal(plan.motion[1].momentum, undefined);
  const pose = checkTurn(at, 3);
  near(pose.weights[1], 0.15625);
  near(pose.velocity[1], (6 * 0.25 * 0.75) / 4);
  near(pose.velocity[2], 0);
  assert.ok(at(3.01).weights[1] > pose.weights[1]);
  checkLanding(at, 5, 2);
  const reset = engine.check(source.replace('momentum: carry', 'momentum: reset'), options);
  const legacy = engine.check(source.replace(', momentum: carry', ''), options);
  assert.ok(reset.ok, reset.message);
  assert.ok(legacy.ok, legacy.message);
  assert.equal(reset.motion[2].momentum, 'reset');
  for (const time of [2.4, 3, 3.01, 4, 5, 6]) {
    assert.deepEqual(position(at(time, reset)), position(at(time, legacy)));
  }
  assert.deepEqual(pose.weights, at(3, reset).weights);
  near(Math.hypot(...at(3, reset).velocity), 0);
  near(at(4, reset).weights[2], 0.5);
  assert.equal(engine.current, plan);
});

test('a moving reversal, repeat and third actor preserve signed rates after seeks', async () => {
  // Reverse source order and a shadowed cut exercise ordering and deduplication.
  const { engine, at } = await setup([
    'at 7beat morph(shards, over: 4beat, twist: -1, momentum: carry)',
    'at 6beat morph(halo, over: 3beat, twist: 1.8, momentum: carry)',
    'at 5beat show(shards)',
    'at 5beat morph(halo, over: 4beat, twist: -1.6, momentum: carry)',
    'at 1beat morph(bloom, over: 6beat, twist: 0.45, momentum: carry)',
    'at 5beat abstract(to: 1, over: 2beat)',
  ]);
  const turn = checkTurn(at, 2.5);
  assert.ok(turn.velocity[1] > 0);
  assert.ok(at(2.51).weights[1] > turn.weights[1]);
  assert.ok(at(4.5).weights[1] < turn.weights[1]);
  assert.ok(Math.abs(checkTurn(at, 3).cue.twistVelocity) > 1e-4);
  const last = checkTurn(at, 3.5);
  near(last.cue.abstract, 1);
  checkLanding(at, 5.5, 2);
  engine.wasm.memory.grow(1);
  for (const t of [4, 2.7, 5.5, 1.3, 3.5, 4.7, 2.5]) {
    const sampled = at(t);
    const stage = engine.swarm(0, 0, -1, { time: t });
    assert.deepEqual(position(stage), position(sampled));
    assert.deepEqual(tangent(stage), tangent(sampled));
  }
  assert.deepEqual(at(3.5), last);
  assert.deepEqual(at(2.5), turn);
});

test('section-relative redirects keep velocity in seconds across two tempo jumps', async () => {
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
  const { at, engine } = await setup(
    [
      'at 2beat morph(bloom, over: 1phrase, twist: 0.5)',
      'before drop(1) by 6beat morph(shards, over: 2bar, twist: -1, momentum: carry)',
      'at drop(1) morph(halo, over: 1bar, twist: 1, momentum: carry)',
    ],
    scan
  );
  const { entries } = engine.motionTimeline();
  near(entries[2].time, 6);
  near(entries[3].time, 12);
  near(entries[3].end, 12 + 4 / 3);
  near(checkTurn(at, 6).velocity[1], (1.5 * 2) / 16);
  checkTurn(at, 12);
  checkLanding(at, entries[3].end, 0);
});

test('extreme duration changes stay bounded and settle exactly on the new target', async () => {
  const { at } = await setup([
    'at 1beat morph(bloom, over: 0.125beat, twist: 2, momentum: carry)',
    'at 1.09375beat morph(shards, over: 256phrase, twist: -2, momentum: carry)',
    'at 1025beat morph(bloom, over: 0.125beat, twist: 2, momentum: carry)',
  ]);
  checkTurn(at, 1.09375 / 2, 1 / 1048576);
  checkTurn(at, 1025 / 2, 1 / 1048576);
  for (let i = 0; i < 256; i++) {
    bounded(at(1.09375 / 2 + 2 * i));
    bounded(at(1025 / 2 + i / 4096));
  }
  checkLanding(at, 1025.125 / 2, 1);
});

test('all eight moving actors retain their individual tangents on another redirect', async () => {
  const extra = ['north', 'south', 'east', 'west', 'dawn'];
  const actors = ['bloom', 'shards', ...extra, 'halo'];
  const { at } = await setup(
    actors.map(
      (a, i) =>
        'at ' +
        (i + 1) +
        'beat morph(' +
        a +
        ', over: 2beat, twist: ' +
        (i % 2 ? 1 : -1) +
        ', momentum: carry)'
    ),
    fixed,
    extra.map(
      (a, i) => 'let ' + a + ' : Entity = prism(ink: cream, spin: ' + (i + 1) / 4 + ')'
    )
  );
  for (let i = 2; i <= 8; i++) checkTurn(at, i / 2);
  assert.equal(at(4).weights.filter((w) => w > 0).length, 8);
  checkLanding(at, 5, 0);
});

test('Blood rejects invalid momentum fields without replacing the live score', async () => {
  const key = 'at 1beat morph(bloom, over: 4beat, twist: 1, momentum: carry)';
  const { engine, at, source, options, plan } = await setup([key]);
  const live = at(1.5);
  for (const bad of [
    key.replace('carry', 'true'),
    key.replace('carry', '1'),
    key.replace('carry', 'carry, momentum: reset'),
    'at 1beat reassemble(bloom, over: 4beat, momentum: carry)',
    'at 1beat abstract(to: 1, over: 4beat, momentum: carry)',
  ]) {
    const result = engine.check(source.replace(key, bad), options);
    assert.equal(result.ok, false, bad);
    assert.equal(engine.current, plan);
    assert.deepEqual(at(1.5), live);
  }
});

test('in-flight redirection carries the outgoing ascent before bringing the swarm home', async () => {
  const { at } = await setup([
    'at 1beat morph(bloom, over: 4beat, twist: 1, momentum: carry)',
    'at 2beat explode(into: shards, count: 72, spread: 1, over: 4beat)',
    'at 3beat morph(halo, over: 4beat, twist: 0.25, momentum: carry)',
    'at 5beat morph(bloom, over: 2beat, twist: -0.5, momentum: carry)',
  ]);
  const rising = checkTurn(at, 1.5);
  near(rising.cue.flightVelocity, (3 * 0.75 ** 2) / 2);
  assert.ok(at(1.51).flight > rising.flight);
  assert.ok(checkTurn(at, 2.5).cue.flightVelocity < 0);
  for (let i = 0; i < 256; i++) bounded(at(1.5 + i / 128));
  checkLanding(at, 3.5, 1);
  assert.equal(at(3.5).flight, 0);
  assert.equal(at(3.5).cue.member, null);
});

test('a tempo change inside one carry key changes the landing time without a velocity kink', async () => {
  const { at, engine } = await setup(
    ['at 2beat morph(bloom, over: 1phrase, twist: 0.6, momentum: carry)'],
    { ...fixed, grid: { ...fixed.grid, changes: [{ time: 5, bpm: 60 }] } }
  );
  const end = engine.motionTimeline().entries[1].end;
  near(end, 13);
  checkTurn(at, 5);
  near(at(7).weights[1], 0.5);
  near(at(7).velocity[1], 2.1875 / 12);
  checkLanding(at, end, 1);
});

test('a fractional duration leaves no ghost contributors on the exact landing', async () => {
  // 6.125 * (1 / 6.125) rounds below 1. A tiny nonzero share would also
  // cause a new key at the same instant to inherit the old twist.
  const { at, engine, source, options } = await setup([
    'at 1s morph(bloom, over: 12.25beat, twist: 1.2, momentum: carry)',
  ]);
  const end = engine.motionTimeline().entries[1].end;
  assert.equal(end, 7.125);
  assert.deepEqual(at(end).weights, [0, 1, 0]);
  assert.equal(at(end).cue.progress, 1);
  checkLanding(at, end, 1);
  const next = engine.check(
    source.replace(
      'momentum: carry)',
      'momentum: carry)\nat 7.125s morph(shards, over: 2beat, twist: -1, momentum: carry)'
    ),
    options
  );
  assert.ok(next.ok, next.message);
  assert.deepEqual(at(end, next).weights, [0, 1, 0]);
  near(at(end + 0.5, next).cue.twist, -1);
});
