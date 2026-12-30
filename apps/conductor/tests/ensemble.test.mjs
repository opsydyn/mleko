import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { readEnsemble } from '../src/ensemble.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const wasm = readFileSync(file('dist/mleko.wasm'));
const song = JSON.parse(readFileSync(file('assets/track.json')));
const fixed = { duration: 120, grid: { origin: 0, bpm: 120, confidence: 1 }, events: [] };

async function setup() {
  const engine = await makeEngine(wasm, song);
  const { source, ...options } = loadProject(engine, file('Ensemble.mleko'));
  const plan = engine.compile(source, options);
  assert.ok(plan.ok, plan.message);
  engine.setStructure(fixed);
  return { engine, plan, options, source };
}

function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-10, a + ' expected ' + b);
}

test('ensemble header ranges and projections address UTF-16 source, including signed controls', () => {
  const source = [
    '# 🌘 voice(ignore) {',
    'score "voice(other)" {',
    '  """',
    '  voice(ignore) { }',
    '  """',
    '  motion(ring) { at 0s show(halo) }',
    '  voice(luna, x: -0.75, y: 1, size: 0.1, coupling: -1) {',
    '    # 🌞 }',
    '    at 0s show(unknown)',
    '  }',
    '  voice(sol, x: 0.7, y: -0.2, size: 1) { at 0s show(bloom) }',
    '  bind ring.bend <- 0.23',
    '}',
  ].join('\r\n');
  const { primary, voices, project } = readEnsemble(source);
  assert.equal(primary.name, 'ring');
  assert.deepEqual(voices.map((v) => v.name), ['luna', 'sol']);
  assert.equal(voices[1].coupling, 0);
  assert.equal(voices[1].slots.coupling, undefined);
  for (const [k, v] of Object.entries(voices[0].slots)) {
    assert.equal(source.slice(v.start, v.end), String(voices[0][k]));
  }
  const main = project(primary);
  assert.equal(main.code.length, source.length);
  assert.ok(!main.code.includes('show(unknown)'));
  assert.ok(main.code.includes('show(halo)'));
  const projected = project(voices[0]);
  assert.match(projected.code, /motion\(ring\)\s*\{/);
  assert.ok(!projected.code.includes('show(bloom)'));
  for (const marker of ['unknown', 'bind ring.bend']) {
    assert.equal(projected.address(projected.code.indexOf(marker)), source.indexOf(marker));
  }
});

test('ensemble rejects ambiguous names, invalid headers, misplaced or incomplete tracks', () => {
  const main = 'motion(ring) { at 0s show(halo) }';
  const extra = 'voice(sun, x: -1, y: 0, size: 1, coupling: 1) { at 0s show(bloom) }';
  const header = (name) => extra.replace('sun', name);
  for (const [body, problem] of [
    [extra + main, /after/],
    [main + main, /one lead/],
    [main + extra + extra, /Duplicate voice/],
    [main + header('ring'), /Duplicate voice/],
    [main + header('lead'), /Duplicate voice/],
    [main + header('123'), /track name/],
    [main + extra + header('a') + header('b') + header('c'), /three/],
    [main + extra.replace('x: -1', 'x: -1.01'), /x must/],
    [main + extra.replace('y: 0', 'y: unknown'), /y must/],
    [main + extra.replace('size: 1', 'size: 0.099'), /size must/],
    [main + extra.replace('coupling: 1', 'coupling: 1.01'), /coupling must/],
    [main + extra.replace('x:', 'y:'), /Expected x/],
  ]) {
    assert.throws(() => readEnsemble('score "x" {' + body + '}'), problem);
  }
  assert.throws(() => readEnsemble('score "x" {' + main + extra.slice(0, -1)), /Unclosed/);
});

test('one engine can inspect each independent track without swapping the live lead', async () => {
  const { engine, plan } = await setup();
  const tracks = [plan, ...plan.voices];
  const initial = engine.motionAt(0).ensemble;
  assert.deepEqual(initial.map((l) => l.voice), ['lead', 'luna', 'sol']);
  assert.deepEqual(initial.map((l) => plan.motionActors[l.weights.indexOf(1)]), ['halo', 'iris', 'bloom']);
  assert.equal(new Set(tracks.map((r) => r.dynamics.inertia)).size, 3);
  assert.ok(tracks.every((r) => Object.isFrozen(r) && Object.isFrozen(r.motion)));
  const snapshot = engine.motionAt(5.25);
  for (const t of [5.25, 16, 0, 3, 5.25]) {
    const lead = engine.motionAt(t);
    const stage = engine.swarm(0, 0, -1, { time: t });
    assert.deepEqual(stage.ensemble, lead.ensemble);
    for (const i of [1, 0, 2, 1]) {
      const { ensemble, ...selected } = engine.motionAt(t, tracks[i]);
      assert.deepEqual(ensemble, lead.ensemble);
      assert.deepEqual(selected, ensemble[i]);
      const solo = engine.voiceAt(t, tracks[i], {});
      assert.deepEqual(solo.weights, selected.weights);
      assert.deepEqual(solo.acceleration, selected.acceleration);
    }
    assert.equal(engine.current, plan);
  }
  engine.wasm.memory.grow(1);
  assert.deepEqual(engine.motionAt(5.25), snapshot);
});

test('all voices follow a replacement tempo map and trigger independent swarms on the same drop', async () => {
  const { engine, plan } = await setup();
  const tracks = [plan, ...plan.voices];
  const before = engine.motionAt(12.5);
  engine.setStructure({
    duration: 120,
    grid: { origin: 0, bpm: 120, confidence: 1, changes: [{ time: 4, bpm: 60 }] },
    events: [{ kind: 'drop', time: 12, confidence: 1, bpm: 60 }],
  });
  for (const track of tracks) {
    const clock = engine.motionTimeline(track);
    near(clock.beatAt(12), 16);
    near(clock.secondsAt(12), 8);
    const idx = track.motion.findIndex((r) => r.kind === 'explode');
    near(clock.entries[idx].time, 12);
    assert.equal(engine.motionAt(12, track).cue.kind, 'explode');
  }
  const flight = engine.motionAt(12.5).ensemble;
  assert.equal(new Set(flight.map((l) => l.cue.count)).size, 3);
  assert.ok(flight.every((l) => l.flight > 0 && l.flight < 1));
  assert.ok(flight[1].flight < flight[0].flight);
  engine.setStructure(fixed);
  assert.deepEqual(engine.motionAt(12.5), before);
});

test('signed coupling attracts or repels, conserves the weighted centre and stays deterministic', async () => {
  const { engine, plan, options, source } = await setup();
  const { voices } = readEnsemble(source);
  const solo = source.slice(0, voices[1].start) + source.slice(voices[1].end);
  const { start, end } = voices[0].slots.coupling;
  const baseline = engine.motionAt(4);
  for (const sign of [-1, 0, 1]) {
    const draft = engine.check(solo.slice(0, start) + sign + solo.slice(end), options);
    assert.ok(draft.ok, draft.message);
    const home = engine.motionAt(0, draft).ensemble.map((l) => l.placement);
    assert.equal(home.length, 2);
    const pair = engine.motionAt(4, draft).ensemble.map((l) => l.placement);
    const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
    assert.equal(Math.sign(distance(home) - distance(pair)), sign);
    for (const axis of ['x', 'y']) {
      const moment = (pts) => pts.reduce((sum, p) => sum + p[axis] * p.size ** 2, 0);
      near(moment(pair), moment(home));
    }
    assert.equal(engine.current, plan);
    assert.deepEqual(engine.motionAt(4), baseline);
  }
});

test('a fourth track can introduce an actor used nowhere else without inheriting dynamics', async () => {
  const { engine, options, source } = await setup();
  const edited = source.replace('motion(ring)', [
    'let beta : Entity = prism(ink: cream, spin: 0.7)',
    'motion(ring)',
  ].join('\n')).replace('styles {', [
    'voice(fresh, x: -0.5, y: 1, size: 0.35) {',
    '  at 0s show(beta)',
    '  at 1bar morph(halo, over: 2bar, twist: 1)',
    '}',
    'styles {',
  ].join('\n'));
  const draft = engine.check(edited, options);
  assert.ok(draft.ok, draft.message);
  const fourth = draft.voices[2];
  assert.equal(fourth.dynamics, undefined);
  assert.ok(draft.voices.every((v) => v.motionActors.join() === draft.motionActors.join()));
  const pose = engine.motionAt(0, fourth);
  assert.equal(pose.ensemble.length, 4);
  assert.equal(pose.weights[draft.motionActors.indexOf('beta')], 1);
  for (const t of [1, 4, 6, 12]) {
    const at = engine.motionAt(t, fourth);
    assert.deepEqual(at.placement, { x: -0.5, y: 1, size: 0.35 });
    near(at.weights[draft.motionActors.indexOf('halo')], t < 2 ? 0 : t === 4 ? 0.5 : 1);
  }
});

test('invalid voice diagnostics map to the physical score and preserve active playback', async () => {
  const { engine, plan, source, options } = await setup();
  const frame = engine.motionAt(5.5);
  const comments = engine.check(source.replaceAll('voice(', 'voice # 🌙 extra\n('), options);
  assert.ok(comments.ok, comments.message);
  assert.deepEqual(engine.motionAt(5.5, comments).ensemble.map((l) => l.placement),
    frame.ensemble.map((l) => l.placement));
  const sol = readEnsemble(source).voices[1];
  for (const [from, to, target] of [
    ['voice(sol', 'voice(luna', 'voice(luna'],
    ['voice(sol', 'voice(lead', 'voice(lead'],
    [/size: [\d.]+/, 'size: 0.001', '0.001'],
    ['show(bloom)', 'show(unknown)', 'unknown'],
    [/twist: -?[\d.]+/, 'twist: 88.888', '88.888'],
  ]) {
    const changed = source.slice(0, sol.start) + source.slice(sol.start).replace(from, to);
    assert.notEqual(changed, source);
    const bad = engine.compile(changed, options);
    assert.equal(bad.ok, false, bad.message);
    assert.equal(bad.offset, changed.indexOf(target, sol.start), bad.message);
    assert.equal(engine.current, plan);
    assert.deepEqual(engine.motionAt(5.5), frame);
  }
});
