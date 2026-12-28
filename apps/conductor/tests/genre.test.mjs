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

test('only the last accepted recording controls Auto, and a pending read respects manual selection', async () => {
  const { classify } = createGenreTags();
  const a = {},
    b = {},
    invalid = {};
  const calls = new Map(),
    changes = [];
  const { profile, load } = createGenreProfile(
    {
      classify,
      read(file) {
        return new Promise((resolve, reject) => calls.set(file, { resolve, reject }));
      },
    },
    (p) => changes.push(p.active)
  );
  const first = load(a),
    last = load(b);
  profile.select('techno');
  calls.get(b).resolve({ format: 'FLAC', genres: ['Goa Trance'] });
  await last;
  assert.equal(profile.mode, 'techno');
  assert.equal(profile.active, 'techno');
  assert.equal(profile.detected, 'trance');
  await load(b);
  assert.equal(profile.mode, 'techno');
  profile.select('auto');
  assert.equal(profile.active, 'trance');
  calls.get(a).resolve({ format: 'ID3v1', genres: ['Metal'] });
  await first;
  assert.deepEqual(profile.raw, ['Goa Trance']);
  assert.ok(Object.isFrozen(profile.raw));
  assert.deepEqual(changes, ['other', 'other', 'techno', 'techno', 'trance']);
  assert.throws(() => profile.select('dub'), RangeError);
  profile.select('metal');
  const fail = load(invalid);
  calls.get(invalid).reject(new Error('unreadable'));
  await fail;
  assert.equal(profile.active, 'other');
  assert.equal(profile.mode, 'auto');
  assert.equal(profile.pending, false);
  const stale = load(a);
  await load(null);
  calls.get(a).resolve({ format: 'ID3v1', genres: ['Metal'] });
  await stale;
  assert.equal(profile.format, '');
  assert.equal(profile.active, 'other');
});
