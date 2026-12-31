import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createScoreArchive } from '../src/archive.mjs';
import { createScoreDraft } from '../src/drafts.mjs';
import { createMotionSource } from '../src/motion-source.mjs';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const wasm = readFileSync(file('dist/mleko.wasm'));
const song = JSON.parse(readFileSync(file('assets/track.json')));
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' expected ' + y);
const event = (time, kind, confidence = 1) => ({ time, kind, bpm: 115, confidence });
// The section detector's instantaneous tempo intentionally differs from
// the sustained pulse. The morph starts at 5 s, has its midpoint at 8 s
// and finishes at the 12 s impact. Sampling halfway in seconds is wrong.
const scan = {
  duration: 40,
  grid: {
    origin: 1,
    bpm: 120,
    confidence: 0.9,
    changes: [
      { time: 6, bpm: 60 },
      { time: 12, bpm: 180 },
    ],
  },
  events: [event(3, 'drop', 0.1), event(12, 'drop'), event(20, 'breakdown')],
};
const keysInRelay = [
  'at 0beat show(halo)',
  'at 2bar morph(bloom, over: 2bar, twist: 0.35)',
  'at drop(1) explode(into: shards, count: 72, spread: 1.24, over: 1.5beat)',
  'after drop(1) by 4beat reassemble(halo, over: 2beat)',
  // The independent lane is deliberately out of time order with geometry.
  'before drop(1) by 4beat abstract(to: 0.92, over: 1bar)',
  'at 1phrase abstract(to: 0.12, over: 2beat)',
  'at breakdown(last) abstract(to: 1, over: 1phrase)',
];
async function setup(keys = keysInRelay) {
  const engine = await makeEngine(wasm, song);
  const { source: base, ...options } = loadProject(engine, file('Relay.mleko'));
  const block = '  motion(ring) {\n    ' + keys.join('\n    ') + '\n  }\n';
  const source = base.slice(0, base.lastIndexOf('}')) + block + '}\n';
  const plan = engine.compile(source, options);
  assert.ok(plan.ok, plan.message);
  engine.setStructure(scan);
  return { engine, plan, options, source, base };
}

test('motion and style anchors share a filtered tempo map, even across a rate change', async () => {
  const { engine, plan } = await setup();
  assert.equal(typeof engine.wasm.mleko_motion_resolve, 'function');
  assert.equal(typeof engine.wasm.mleko_motion_at, 'function');
  assert.equal(plan.motion.length, keysInRelay.length);
  const m = engine.motionTimeline();
  const s = engine.styleTimeline();
  assert.deepEqual(
    m.entries.map((e) => e.index),
    [0, 1, 2, 3, 4, 5, 6]
  );
  assert.ok(m.entries.every((e) => e.status === 'key'));
  [0, 8, 16, 20, 12, 16, 40].forEach((beat, i) => near(m.entries[i].beat, beat));
  assert.deepEqual(
    m.entries.slice(1).map((e) => e.duration),
    [8, 1.5, 2, 4, 2, 16]
  );
  for (const [i, t] of [1, 5, 12, 12 + 4 / 3, 8, 12, 20].entries()) {
    near(m.entries[i].time, t);
    near(m.beatAt(t), s.beatAt(t));
    near(m.secondsAt(m.entries[i].beat), t);
  }
  assert.equal(m.entries[4].time, s.entries[4].time);
  assert.equal(m.entries[2].time, s.entries[5].time);
  const mid = engine.motionAt(8);
  assert.equal(mid.cue.kind, 'morph');
  assert.equal(mid.source.model.name, 'Turbine');
  assert.equal(mid.target.model.name, 'Lotus');
  near(mid.phase, 0.5);
  near(mid.cue.twist, 0.35);
  near(engine.motionAt(12).cue.abstract, 0.92);
  near(engine.motionAt(12 + 1 / 3).cue.abstract, 0.52);
  near(engine.motionAt(13).cue.abstract, 0.12);
  near(engine.motionAt(20 + 8 / 3).cue.abstract, 0.56);
});

test('native flock persists across seeks, the stage and the imported Milk conductor agree', async () => {
  const { engine, plan } = await setup();
  const burst = engine.motionAt(12.25);
  assert.equal(burst.cue.kind, 'explode');
  assert.equal(burst.cue.member.actor, 2);
  assert.equal(burst.cue.count, 72);
  near(burst.cue.spread, 1.24);
  near(burst.cue.progress, 0.5);
  assert.ok(burst.flight > 0 && burst.flight < 1);
  near(engine.motionAt(12).flight, 0);
  near(engine.motionAt(13).flight, 1);
  const landing = engine.motionAt(12 + 5 / 3);
  assert.equal(landing.cue.kind, 'reassemble');
  near(landing.flight, 0.5);
  near(engine.motionAt(14.1).flight, 0);
  for (const time of [14.1, 12.25, 3.5, 13, 8, 12 + 5 / 3, 12, 0, 12.25]) {
    const sampled = engine.motionAt(time);
    const stage = engine.swarm(0, 0, -1, { time });
    const { music } = plan.milkRuntime.controls(time);
    near(stage.phase, sampled.phase);
    near(stage.flight, sampled.flight);
    near(stage.cue.abstract, sampled.cue.abstract);
    near(music.flight, sampled.flight);
    near(music.abstract, sampled.cue.abstract);
  }
  assert.deepEqual(engine.motionAt(12.25), burst);
});

test('inactive cues and a collision resolve again without recompiling or rewriting the score', async () => {
  const { engine, plan } = await setup([
    'at 0s show(halo)',
    'at 1phrase show(bloom)',
    'at drop(1) show(halo)',
    'at drop(1) abstract(to: 0.75, over: 2beat)',
    'before drop(1) by 24beat show(shards)',
    'at buildup(last) show(bloom)',
    'at drop(2) show(shards)',
    'at 86400phrase show(halo)',
  ]);
  const first = engine.motionTimeline();
  assert.deepEqual(
    first.entries.map((e) => e.status),
    ['key', 'shadowed', 'key', 'key', 'early', 'missing', 'missing', 'late']
  );
  assert.ok(first.entries.slice(4).every((e) => e.time === null));
  assert.equal(engine.motionAt(12.5).source.model.name, 'Turbine');
  near(engine.motionAt(13).cue.abstract, 0.75);
  engine.setStructure({
    duration: 40,
    grid: { origin: 0, bpm: 120, changes: [] },
    events: [event(1, 'buildup'), event(15, 'drop'), event(22, 'drop')],
  });
  const shifted = engine.motionTimeline();
  assert.equal(engine.current, plan);
  assert.deepEqual(
    shifted.entries.map((e) => e.time),
    [0, 8, 15, 15, 3, 1, 22, null]
  );
  assert.equal(engine.motionAt(9).source.model.name, 'Lotus');
  assert.equal(engine.motionAt(16).source.model.name, 'Turbine');
  assert.equal(engine.motionAt(23).source.actor, 2);
  engine.setStructure(scan);
  assert.deepEqual(engine.motionTimeline().entries, first.entries);
});

test('a pinned draft, ZIP round trip and legacy compile keep independent 3D clocks', async () => {
  const { engine, plan, options, source, base } = await setup();
  const draft = createScoreDraft(engine, source, options, plan);
  const revised = source.replace(
    'beats: 4, bars: 4, origin: auto',
    'beats: 3, bars: 6, origin: 0s, tempo: 120bpm'
  );
  draft.edit(options.filename, revised);
  const preview = draft.check();
  assert.ok(preview.ok, preview.message);
  const row = engine.motionTimeline(preview).entries;
  near(row[1].time, 3);
  near(row[1].duration, 6);
  near(row[4].time, 10);
  near(row[5].time, 9);
  near(row[6].duration, 18);
  const live = engine.motionAt(8);
  near(live.phase, 0.5);
  near(engine.motionAt(4.5, preview).phase, 0.5);
  engine.wasm.memory.grow(1);
  near(engine.motionAt(4.5, preview).phase, 0.5);
  assert.deepEqual(engine.motionAt(8), live);
  const { pack, unpack } = createScoreArchive();
  const files = await unpack(pack(draft.project()));
  assert.equal(files[options.filename], revised);
  assert.equal(files['Spectrum.mleko'], options.files['Spectrum.mleko']);
  const reopened = engine.check(files[options.filename], {
    filename: options.filename,
    files,
  });
  assert.ok(reopened.ok, reopened.message);
  assert.deepEqual(engine.motionTimeline(reopened).entries, row);
  assert.ok(engine.compile(base, options).ok);
  assert.equal(engine.motionTimeline(), null);
  near(engine.motionAt(4.5, reopened).phase, 0.5);
});

test('invalid motion edits report entry file lines without changing the last accepted pose', async () => {
  const { engine, source, plan, options } = await setup();
  const pose = engine.motionAt(12.25);
  for (const invalid of [
    'at 1beat show(song)',
    'at 1bar morph(bloom, over: 0beat, twist: 0.35)',
    'before drop(0) by 4beat show(halo)',
    'after buildup(last) by 1beat abstract(to: 1.1, over: 1beat)',
    'at 1phrase explode(into: shards, count: 8.5, spread: 1.1, over: 1beat)',
    'at 1beat reassemble(halo, over: 4bpm)',
  ]) {
    const changed = source.replace(keysInRelay[0], invalid);
    const fault = engine.check(changed, options);
    assert.equal(fault.ok, false, invalid);
    assert.equal(fault.file, options.filename);
    assert.equal(fault.line, changed.slice(0, changed.indexOf(invalid)).split('\n').length);
    assert.equal(engine.current, plan);
    assert.deepEqual(engine.motionAt(12.25), pose);
  }
});

test('a scene without Signal routes can cast an actor used only by an adaptive key', async () => {
  const engine = await makeEngine(wasm, song);
  const scene = readFileSync(file('Spectrum.mleko'), 'utf8')
    .replace('  choreograph(', '  let comet : Entity = Lotus(ink: gold)\n  choreograph(')
    .replace('  conduct(', '  motion(ring) { at 0beat show(comet) }\n  conduct(');
  const plan = engine.compile(scene);
  assert.ok(plan.ok, plan.message);
  assert.equal(plan.routes, undefined);
  assert.equal(plan.swarm.forms.length, 4);
  engine.setStructure(scan);
  const actor = engine.motionAt(1).source;
  assert.equal(actor.model.name, 'Lotus');
  assert.equal(actor.ink, plan.swarm.forms[2].ink);
  assert.notEqual(actor.ink, plan.swarm.forms[1].ink);
  assert.equal(engine.motionTimeline().entries[0].time, 1);
});

test('both interpolations restart at the interrupted value in reverse source order', async () => {
  const { engine } = await setup([
    'after drop(1) by 1beat abstract(to: 0.1, over: 2beat)',
    'after drop(1) by 1beat reassemble(halo, over: 2beat)',
    'at drop(1) explode(into: shards, count: 40, spread: 0.9, over: 2beat)',
    'at drop(1) abstract(to: 1, over: 2beat)',
    'at 0beat abstract(to: 0, over: 1beat)',
    'at 0beat show(halo)',
  ]);
  const start = engine.motionAt(12 + 1 / 3);
  assert.ok(start.flight > 0 && start.flight < 1);
  near(start.cue.abstract, 0.5);
  const mid = engine.motionAt(12 + 2 / 3);
  near(mid.cue.abstract, 0.3);
  near(mid.flight, 0.5 * start.flight);
  near(engine.motionAt(13).flight, 0);
  near(engine.motionAt(13).cue.abstract, 0.1);
  assert.deepEqual(engine.motionAt(12 + 1 / 3), start);
});

test('all 64 keys play in musical order and a 65th cannot overwrite the running program', async () => {
  const rows = Array.from(
    { length: 64 },
    (_, i) => 'at ' + i + 'beat show(' + (i % 2 ? 'bloom' : 'halo') + ')'
  );
  const { engine, options, source, plan } = await setup(rows.reverse());
  const clock = engine.motionTimeline();
  assert.equal(clock.entries.length, 64);
  for (let i = 0; i < 64; ++i) {
    // Multiplication by an odd number visits every key, without linear playback.
    const beat = (i * 19) % 64;
    const frame = engine.motionAt(clock.secondsAt(beat + 0.5));
    assert.equal(frame.source.model.name, beat % 2 ? 'Lotus' : 'Turbine');
  }
  const bad = source.replace('motion(ring) {', 'motion(ring) { at 0.5beat show(shards)');
  assert.equal(engine.check(bad, options).ok, false);
  assert.equal(engine.current, plan);
  assert.equal(engine.motionAt(1.25).source.model.name, 'Turbine');
});

test('visual source spans, typed records and the sampled pose agree after changing anchors and targets', async () => {
  const { engine, options, source, plan } = await setup();
  const rowsFromSource = (text) =>
    createMotionSource(text).rows.map(({ start, end, ...row }) => row);
  assert.deepEqual(rowsFromSource(source), plan.motion);
  const codes = createMotionSource(source);
  const text = codes.update(2, {
    unit: 'breakdown',
    occurrence: 'last',
    offset: -2.5,
    target: 'halo',
    count: 56,
    over: 0.5,
    durationUnit: 'bar',
  });
  const changed = engine.check(text, options);
  assert.ok(changed.ok, changed.message);
  assert.deepEqual(rowsFromSource(text), changed.motion);
  const timeline = engine.motionTimeline(changed);
  const start = timeline.entries[2];
  near(start.beat, 37.5);
  near(start.duration, 2);
  near(start.time, 20 - 2.5 / 3);
  near(start.end, 20 - 0.5 / 3);
  const pose = engine.motionAt(timeline.secondsAt(38.5), changed);
  assert.equal(pose.cue.member.model.name, 'Turbine');
  assert.equal(pose.cue.count, 56);
  near(pose.cue.progress, 0.5);
  assert.equal(engine.motionAt(12.25).cue.count, 72);
  assert.equal(engine.current, plan);
});

test('a standalone section scene may define a shared grid with no style signal or genre tag', async () => {
  const { createBlendSource } = await import('../src/blend-source.mjs');
  const engine = await makeEngine(wasm, song);
  const scene = readFileSync(file('Spectrum.mleko'), 'utf8');
  const move = createMotionSource(scene).insert({
    unit: 'phrase',
    time: 0.5,
    kind: 'show',
    target: 'bloom',
  });
  const grid = { beats: 3, bars: 6, origin: 0.2, tempo: 120 };
  const source = createBlendSource(move).setGrid(grid);
  const plan = engine.compile(source);
  assert.ok(plan.ok, plan.message);
  assert.equal(plan.routes, undefined);
  assert.equal(plan.styles, undefined);
  assert.deepEqual(plan.grid, grid);
  engine.setStructure(scan);
  near(engine.motionTimeline().entries[0].time, 4.7);
  assert.equal(createBlendSource(source).setGrid(null), move);
  assert.equal(
    engine.check(
      source.replace(
        'motion(ring)',
        'styles { grid(beats: 4, bars: 4, origin: auto) } motion(ring)'
      )
    ).ok,
    false
  );
  assert.equal(engine.check(createMotionSource(source).remove(0)).ok, false);
  assert.equal(engine.current, plan);
});

test('the last style rule can be removed while preserving the motion grid', async () => {
  const { createBlendSource } = await import('../src/blend-source.mjs');
  const engine = await makeEngine(wasm, song);
  const project = loadProject(engine, 'Orbit.mleko');
  let s = project.source;
  while (createBlendSource(s).rows.length) s = createBlendSource(s).remove(0);
  assert.equal(createBlendSource(s).rows.length, 0);
  assert.equal(createBlendSource(s).grid.bars, 4);
  const plan = engine.compile(s, project);
  assert.ok(plan.ok, plan.message);
  assert.equal(engine.motionTimeline().bars, 4);
  const restored = createBlendSource(s).add(createBlendSource(project.source).rows[0]);
  assert.ok(engine.check(restored, project).ok);
});
