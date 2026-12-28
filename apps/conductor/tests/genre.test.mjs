import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createGenreProfile } from '../src/genre-profile.mjs';
import { createGenreTags } from '../src/genre-tags.mjs';
import { loadProject } from '../tools/project.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const build = () => makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const field = { sideEnergy: 0.125, midEnergy: 0.875, level: 0.2, correlation: 0.75 };
const attack = [{ key: 3, kind: 'transient', time: 2 }];

test('Prism changes the actual Milk controls and beat choreography with one immutable plan', async () => {
  const e = await build();
  const project = loadProject(e, new URL('../Prism.mleko', import.meta.url));
  const plan = e.compile(project.source, project);
  assert.ok(plan.ok, plan.message);
  assert.equal(plan.routes.genre, true);
  e.setStructure({ duration: 5, events: [], energy: new Float32Array(50) });
  const sample = (family, points = []) => e.modulate(2, field, points, 0, -1, family);
  const families = ['trance', 'techno', 'metal', 'other'];
  for (const family of families) {
    const m = sample(family);
    assert.equal(m.genre, family);
    const signals = { time: 2, modulation: m };
    const scene = e.swarm(4, 0, -1, signals);
    const { values } = plan.milkRuntime.controls(2, signals);
    for (const [i, name] of families.entries())
      assert.equal(values['q' + (i + 10)], Number(name === family));
    assert.equal(values.q25, scene.flight);
    assert.equal(scene.phase, m.morph);
    if (family === 'trance') {
      assert.equal(scene.target.model.name, 'Lotus');
      assert.equal(m.morph, 1);
      const dry = e.modulate(2, { ...field, sideEnergy: 0, level: 0 }, [], 0, -1, family);
      assert.equal(dry.morph, 0.72);
    }
    if (family === 'techno') {
      assert.equal(m.twist, -0.6);
      assert.equal(m.ripple, field.level);
      assert.equal(sample(family, [{ key: 1, kind: 'beat', time: 2 }]).abstract, 1);
    }
    if (family === 'metal') {
      assert.equal(scene.flight, 0.45);
      assert.equal(sample(family, attack).scatter, 1);
    }
    assert.equal(sample(family, attack).milk.q15, 1);
    assert.equal(e.current, plan);
  }
  assert.deepEqual(e.modulate(2, field), sample('other'));
  assert.throws(() => sample('metalcore'), RangeError);
  const bad = e.compile(
    project.source.replace('song.genre.techno', 'song.genre.house'),
    project
  );
  assert.equal(bad.ok, false);
  assert.equal(e.current, plan);
  assert.equal(sample('techno').milk.q11, 1);
});

test('legacy binding records and snapshots stay unchanged even with a genre available', async () => {
  const e = await build();
  const project = loadProject(e, new URL('../Moire.mleko', import.meta.url));
  const plan = e.compile(
    project.source.replace('field.sideEnergy * 2.4', 'field.sideEnergy * 21'),
    project
  );
  assert.ok(plan.ok, plan.message);
  assert.ok(!('genre' in plan.routes));
  const m = e.modulate(2, field, attack);
  assert.ok(!('genre' in m));
  assert.deepEqual(e.modulate(2, field, attack, 0, -1, 'trance'), m);
});

const acoustic = Object.freeze({
  other: 0.1,
  trance: 0.6,
  techno: 0.25,
  metal: 0.05,
  pulse: 0.6,
  bass: 0.4,
  width: 0.15,
  brightness: 0.05,
});
const provider = { styleAt: () => acoustic };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' ≠ ' + b);
function profileFactory() {
  const { classify } = createGenreTags();
  const calls = [];
  const controls = createGenreProfile({
    classify,
    read(file, authorized) {
      return new Promise((resolve, reject) =>
        calls.push({ file, authorized, resolve, reject })
      );
    },
  });
  return { ...controls, calls };
}

test('no tag inspection until opted in, stale or revoked requests never publish metadata', async () => {
  const { load, profile, attach, calls } = profileFactory();
  const file = {},
    next = {};
  load(file);
  attach(provider);
  assert.equal(calls.length, 0);
  assert.equal(profile.active, 'trance');
  const first = profile.useTags(true);
  assert.equal(calls[0].file, file);
  assert.equal(calls[0].authorized(), true);
  await profile.useTags(false);
  assert.equal(calls[0].authorized(), false);
  calls[0].resolve({ genres: ['Metal'], format: 'ID3' });
  await first;
  assert.equal(profile.tagsEnabled, false);
  assert.deepEqual(profile.raw, []);
  assert.equal(profile.influence, 0);
  const stale = profile.useTags(true);
  load(next);
  attach(provider);
  assert.equal(calls[1].authorized(), false);
  calls[1].resolve({ genres: ['Metal'], format: 'ID3' });
  await stale;
  assert.equal(profile.tagsEnabled, false);
  assert.equal(profile.detected, 'other');
  assert.equal(calls.length, 2);
  const current = profile.useTags(true);
  profile.select('techno');
  calls[2].resolve({ genres: ['Goa Trance'], format: 'FLAC' });
  await current;
  assert.equal(profile.active, 'techno');
  assert.equal(profile.weights.techno, 1);
  assert.equal(profile.influence, 0);
  assert.ok(Object.isFrozen(profile.raw));
  load(next);
  assert.equal(profile.tagsEnabled, true);
  profile.select('auto');
  near(profile.influence, 0.15);
  near(profile.weights.trance, 0.66);
  assert.equal(calls.length, 3);
  load(null);
  await profile.useTags(true);
  assert.equal(profile.tagsEnabled, false);
  assert.equal(calls.length, 3);
});

test('a contradictory tag cannot substitute for audio, override a locked style or disturb silence', async () => {
  const { load, profile, attach, calls } = profileFactory();
  load({});
  attach(provider);
  const current = profile.useTags(true);
  calls[0].resolve({ genres: ['Black Metal'], format: 'Vorbis' });
  await current;
  assert.equal(profile.detected, 'metal');
  assert.equal(profile.active, 'trance');
  near(profile.influence, 0.0225);
  profile.exclude('metal', true);
  assert.equal(profile.influence, 0);
  assert.equal(profile.weights.metal, 0);
  attach(null);
  profile.exclude('metal', false);
  assert.equal(profile.weights.other, 1);
  assert.equal(profile.influence, 0);
  profile.reset();
  attach(provider);
  const broken = profile.useTags(true);
  calls[1].reject(new Error('Damaged tag'));
  await broken;
  assert.equal(profile.pending, false);
  assert.equal(profile.weights.trance, 0.6);
  assert.equal(profile.influence, 0);
});

test('creator controls persist independently of files and can suppress inferred Trance completely', () => {
  const { profile, load, attach, sample } = profileFactory();
  attach(provider);
  profile.exclude('trance', true);
  near(profile.weights.trance, 0);
  near(profile.weights.techno, 0.625);
  profile.setFollow(0.5);
  profile.setBase('metal', 0.35);
  near(profile.weights.techno, 0.5625);
  profile.setFollow(0);
  assert.deepEqual(profile.weights, { other: 0, trance: 0, techno: 0.5, metal: 0.5 });
  profile.select('auto');
  assert.equal(profile.weights.trance, 0);
  profile.select('metal');
  load({});
  attach(provider);
  assert.equal(sample(8).weights.metal, 1);
  assert.equal(profile.audio, acoustic);
  profile.reset();
  assert.equal(profile.active, 'trance');
  assert.throws(() => profile.select('dub'), RangeError);
  assert.throws(() => profile.exclude('other', true), RangeError);
  assert.throws(() => profile.setBase('metal', NaN), RangeError);
  assert.throws(() => profile.setFollow(2), RangeError);
  assert.equal(profile.follow, 1);
  profile.setBase('metal', 0);
  assert.equal(profile.follow, 0.5);
  profile.setBase('trance', 0);
  profile.setBase('techno', 0);
  profile.setFollow(0);
  assert.equal(profile.weights.other, 1);
});

test('Prism compiles fractional style weights alongside physical controls and rejects invalid frames', async () => {
  const e = await build();
  const project = loadProject(e, new URL('../Prism.mleko', import.meta.url));
  const plan = e.compile(project.source, project);
  assert.ok(plan.ok && plan.routes.audio && plan.routes.genre);
  const m = e.modulate(2, field, [], 0, -1, acoustic, acoustic);
  assert.deepEqual(m.weights, { other: 0.1, trance: 0.6, techno: 0.25, metal: 0.05 });
  assert.deepEqual(m.audio, { pulse: 0.6, bass: 0.4, width: 0.15, brightness: 0.05 });
  assert.equal(m.milk.q10, m.weights.trance);
  assert.equal(m.milk.q11, m.weights.techno);
  near(m.milk.q15, 0.4 * 0.36);
  assert.throws(() => e.modulate(2, field, [], 0, -1, { ...acoustic, other: 0.4 }, acoustic));
  assert.throws(() => e.modulate(2, field, [], 0, -1, acoustic, { ...acoustic, pulse: NaN }));
  const bad = e.compile(
    project.source.replace('song.audio.width', 'song.audio.unknown'),
    project
  );
  assert.equal(bad.ok, false);
  assert.equal(e.current, plan);
});

test('Alloy ignores all genre inputs and derives both visual proportions from sound', async () => {
  const e = await build();
  const project = loadProject(e, new URL('../Alloy.mleko', import.meta.url));
  const plan = e.compile(project.source, project);
  assert.ok(plan.ok && plan.routes.audio && !plan.routes.genre);
  const m = e.modulate(2, field, attack, 0, -1, 'trance', acoustic);
  assert.deepEqual(m, e.modulate(2, field, attack, 0, -1, 'metal', acoustic));
  near(m.milk.q10, 0);
  near(m.milk.q11, 0.54);
  near(m.milk.q12, 0.46);
  near(m.milk.q13, 0);
});

test('style exclusions cannot multiply a weak metadata hint', async () => {
  const { load, profile, attach, calls } = profileFactory();
  load({});
  attach(provider);
  profile.exclude('trance', true);
  const old = profile.weights.metal;
  const consent = profile.useTags(true);
  calls[0].resolve({ genres: ['Metal'], format: 'ID3' });
  await consent;
  near(profile.weights.metal, old * (1 - profile.influence) + profile.influence);
  near(profile.weights.trance, 0);
  assert.ok(profile.influence <= 0.15);
});
