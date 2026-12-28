import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createSceneCues } from '../src/scene-cues.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const entry = 'Moire.mleko',
  scene = 'Midway.mleko';
const originals = Object.freeze(
  Object.fromEntries(
    [entry, scene, 'Ice.mleko', 'Taffeta.mleko'].map((name) => [name, read(name).toString()])
  )
);
const model = (files) => createSceneCues(files ?? originals, entry);
const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
function compile(files, filename = entry) {
  const plan = engine.compile(files[filename], { filename, files });
  assert.ok(plan.ok, plan.message);
  return plan;
}

test('scene cues recover the actual beat grid, override and physical source locations', () => {
  const { path, actors, overrideActors, sections, startOffset, endOffset } = model();
  assert.equal(path, scene);
  assert.deepEqual(actors, ['halo', 'bloom', 'shards']);
  assert.ok(overrideActors.includes('spindle'));
  assert.equal(
    originals[scene].slice(startOffset, endOffset),
    'choreograph(ring, start: halo, sensitivity: 1.32, abstract: 0.055, folds: 5)'
  );
  const { timeline, forms } = compile(originals).swarm;
  for (const [kind, row] of Object.entries(sections)) {
    const actual = timeline.reactions[kind];
    assert.equal(row.length, actual.length);
    assert.deepEqual(
      row.cues.map((c) => [c.kind, c.beat, c.beats]),
      actual.cues.map((c) => [c.kind, c.start, c.over])
    );
  }
  const cue = sections.buildup.cues[0];
  assert.equal(cue.override, true);
  assert.match(originals[path].slice(cue.start, cue.end), /^morph\(bloom,/);
  assert.equal(originals[cue.targetPath].slice(cue.targetStart, cue.targetEnd), 'spindle');
  assert.equal(forms[timeline.reactions.buildup.cues[0].to].model.name, 'Spindle');
});

test('one overridden morph edits two files without rewriting the imported default actor', () => {
  const changed = model().edit('buildup', 0, {
    target: 'halo',
    beats: 4.25,
    twist: -1.25,
    abstract: 'clamp(0.5 + bass,0,1)',
  });
  assert.equal(changed[entry], originals[entry].replace('buildup: spindle', 'buildup: halo'));
  assert.equal(
    changed[scene],
    originals[scene].replace(
      '3beat, twist: 0.24, abstract: 0.15 + 0.25 * tension',
      '4.25beat, twist: -1.25, abstract: clamp(0.5 + bass,0,1)'
    )
  );
  const files = { ...originals, ...changed };
  const { timeline, forms } = compile(files).swarm;
  const cue = timeline.reactions.buildup.cues[0];
  assert.equal(forms[cue.to].model.name, 'Orrery');
  assert.equal(cue.twist, -1.25);
  assert.equal(cue.after({ bass: 0.25 }), 0.75);
  assert.equal(model(files).sections.buildup.cues[1].beat, 4.25);
});

test('a swarm retarget requires explicit cable consent and follows the live beat clock', () => {
  const c = model();
  const changes = { target: 'bloom', beats: 2, count: 211, spread: 1.75, abstract: '' };
  assert.throws(
    () => c.edit('drop', 0, changes),
    (e) => e.retarget && /ring.scatter/.test(e.message)
  );
  const edits = c.edit('drop', 0, changes, true);
  assert.equal(edits[entry], originals[entry].replace('scatter(shards)', 'scatter(bloom)'));
  assert.equal(
    edits[scene],
    originals[scene].replace(
      'explode(into: shards, count: 96, spread: 1.14, over: 1.5beat, abstract: 0.06)',
      'explode(into: bloom, count: 211, spread: 1.75, over: 2beat)'
    )
  );
  let files = { ...originals, ...edits };
  files = {
    ...files,
    ...model(files).edit('drop', 2, { target: 'bloom', beats: 2, abstract: '0.3' }),
  };
  const plan = compile(files);
  engine.setStructure({
    duration: 12,
    tempo: 120,
    events: [{ time: 1, kind: 'drop', bpm: 120, confidence: 1 }],
  });
  const sample = (time) => engine.swarm(time * 2, 0, -1, { time });
  const launch = sample(1.5),
    float = sample(3),
    land = sample(5.5);
  assert.equal(launch.cue.member, plan.swarm.forms[plan.routes.scatterTarget]);
  assert.equal(launch.cue.member.model.name, 'Corona');
  assert.deepEqual([launch.cue.count, float.cue.spread, land.cue.count], [211, 1.75, 211]);
  assert.deepEqual([launch.flight, float.flight, land.flight], [0.875, 1, 0.5]);
  assert.equal(sample(6.5).source.model.name, 'Corona');
  assert.equal(sample(6.5).cue.abstract, 0.3);
});

test('insertions discover a new scene actor and can create, edit, move and remove an entire flight', () => {
  const withActor = {
    ...originals,
    [scene]: originals[scene].replace(
      '  choreograph(',
      '  let frost : Entity = Corona(ink: ice)\n  choreograph('
    ),
  };
  const original = model(withActor);
  assert.ok(original.actors.includes('frost') && original.overrideActors.includes('frost'));
  for (const kind of ['buildup', 'drop', 'breakdown']) {
    const i = original.sections[kind].cues.length;
    const edits = original.insert(kind, i, 'morph', {
      target: 'frost',
      beats: 1.25,
      twist: -0.125,
    });
    const files = { ...withActor, ...edits };
    const plan = compile(files);
    assert.equal(plan.swarm.timeline.reactions[kind].cues[i].over, 1.25);
    assert.equal(model(files).sections[kind].cues[i].target, 'frost');
    assert.equal(model(files).remove(kind, i)[scene], withActor[scene]);
  }
  let files = {
    ...withActor,
    ...original.insert('drop', 3, 'explode', {
      target: 'frost',
      beats: 0.5,
      returnTo: 'bloom',
      returnBeats: 3,
    }),
  };
  files = {
    ...files,
    ...model(files).insert('drop', 4, 'hold', { beats: 1.25, abstract: '0.65' }),
  };
  assert.equal(compile(files).swarm.timeline.reactions.drop.length, 16.25);
  files = { ...files, ...model(files).move('drop', 4, 3) };
  assert.deepEqual(
    model(files)
      .sections.drop.cues.slice(3)
      .map((c) => c.kind),
    ['hold', 'explode', 'reassemble']
  );
  files = { ...files, ...model(files).remove('drop', 5) };
  assert.equal(compile(files).swarm.timeline.reactions.drop.length, 12.75);
  assert.equal(model(files).remove('drop', 3)[scene], withActor[scene]);
});

test('nested Unicode paths, literal comments, Milk and code edits keep physical ranges intact', () => {
  const file = 'root/acts/dance.mleko',
    local = 'root/crew/Été.mleko';
  const main = originals[entry]
    .replace('./Midway.mleko', '../crew/Été.mleko')
    .replace('buildup: spindle', 'buildup: # ⭐️\n      spindle');
  const native = ('\ufeff# ✨ choreograph(ring, start: fake) { }\n' + originals[scene])
    .replace(
      '0.24, abstract: 0.15 + 0.25 * tension',
      '- 0.5, abstract: mix(0, max(0.3,tension), 0.5)'
    )
    .replace('over: 3beat', 'over: 3 # preserve duration comment\n      beat')
    .replaceAll('\n', '\r\n');
  const files = {
    [local]: native,
    [file]: main,
    'root/acts/Ice.mleko': originals['Ice.mleko'],
    'root/acts/Taffeta.mleko': originals['Taffeta.mleko'],
  };
  const m = createSceneCues(files, file);
  assert.equal(m.sections.buildup.cues[0].twist, -0.5);
  assert.equal(m.sections.buildup.cues[0].abstract, 'mix(0, max(0.3,tension), 0.5)');
  const changed = m.edit('buildup', 0, { target: 'shards', beats: 5 });
  assert.equal(changed[local], native.replace('3 # preserve', '5 # preserve'));
  assert.equal(changed[file], main.replace('spindle', 'shards'));
  assert.equal(compile({ ...files, ...changed }, file).swarm.timeline.reactions.buildup.length, 7);
  const decoy = native.replace(
    'hit=0;',
    'choreograph(ghost, start: bad){morph(straw, over: 9beat)}'
  );
  assert.equal(createSceneCues({ ...files, [local]: decoy }, file).start, 'halo');
});

test('scene settings and optional abstraction can be added and cleared', () => {
  let files = {
    ...originals,
    ...model().settings({ start: 'shards', folds: 6, sensitivity: 1.4, abstract: '' }),
  };
  let m = model(files);
  assert.deepEqual([m.start, m.folds, m.sensitivity, m.abstract], ['shards', 6, 1.4, '0']);
  files = { ...files, ...m.settings({ abstract: '0.5 + energy * 0.2' }) };
  files = { ...files, ...model(files).edit('drop', 1, { abstract: '0.2' }) };
  const timeline = compile(files).swarm.timeline;
  assert.equal(timeline.initial({ energy: 0.5 }), 0.6);
  assert.equal(timeline.reactions.drop.cues[1].after({}), 0.2);
  assert.equal(
    compile({
      ...files,
      ...model(files).edit('drop', 1, { abstract: '' }),
    }).swarm.timeline.reactions.drop.cues[1].after({}),
    0.06
  );
});

test('the scene model rejects cross-scope references, broken pairings, injections and numeric overflows', () => {
  const m = model();
  for (const fail of [
    () => m.edit('buildup', 0, { beats: 0 }),
    () => m.edit('breakdown', 0, { target: 'spindle' }),
    () => m.edit('buildup', 0, { twist: -3 }),
    () => m.edit('drop', 0, { count: 2049 }),
    () => m.edit('drop', 0, { count: '42.5' }),
    () => m.edit('drop', 0, { spread: 0 }),
    () => m.edit('drop', 0, { abstract: '0, count: 10' }),
    () => m.edit('drop', 1, { abstract: '0) hold(100beat' }),
    () => m.edit('drop', 1, { target: 'halo' }),
    () => m.insert('drop', 1, 'morph'),
    () => m.insert('drop', 0, 'reassemble'),
    () => m.insert('buildup', 0, 'morph'),
    () => m.remove('buildup', 0),
    () => m.move('drop', 0, 2),
    () => m.settings({ folds: 2.5 }),
    () => m.settings({ sensitivity: 1.5001 }),
  ])
    assert.throws(fail);
  const current = compile(originals);
  const files = { ...originals, ...m.edit('buildup', 0, { abstract: 'unspecified' }) };
  assert.equal(engine.check(files[entry], { filename: entry, files }).ok, false);
  assert.equal(engine.current, current);
});

test('retargeting a shared actor keeps its existing signal cable until the last cue leaves', () => {
  const files = {
    ...originals,
    ...model().insert('drop', 3, 'morph', { target: 'shards', beats: 4 }),
  };
  const patch = model(files).edit('drop', 0, { target: 'bloom' });
  assert.deepEqual(Object.keys(patch), [scene]);
  const plan = compile({ ...files, ...patch });
  const drop = plan.swarm.timeline.reactions.drop.cues;
  assert.equal(plan.routes.scatterTarget, drop[3].to);
  assert.notEqual(plan.routes.scatterTarget, drop[0].flock.member);
});

test('existing fixed beat loops can be inspected without fabricating section handlers', () => {
  const key = 'Flux.mleko';
  const files = { [key]: read(key).toString() };
  const m = createSceneCues(files, key);
  const old = compile(files, key).swarm.timeline;
  assert.equal(m.sections.fixed.length, old.length);
  assert.throws(() => m.settings({ sensitivity: 1.2 }), /sensitivity/);
  const changed = m.edit('fixed', 1, { beats: 3 });
  const next = compile(changed, key).swarm.timeline;
  assert.equal(next.loop, true);
  assert.equal(next.length, old.length + 1);
});

test('deleting a linked swarm can explicitly move its cable to the surviving start actor', () => {
  const m = model();
  for (const i of [0, 2]) {
    assert.throws(
      () => m.remove('drop', i),
      (e) => e.retarget && /scatter\(shards\).*halo/.test(e.message)
    );
    const patch = m.remove('drop', i, true);
    assert.equal(patch[entry], originals[entry].replace('scatter(shards)', 'scatter(halo)'));
    const files = { ...originals, ...patch };
    const plan = compile(files);
    assert.equal(plan.routes.scatterTarget, plan.swarm.timeline.start);
    assert.deepEqual(
      model(files).sections.drop.cues.map((c) => c.kind),
      ['hold']
    );
  }
});
