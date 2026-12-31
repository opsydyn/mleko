import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPatchSource } from '../src/patch-source.mjs';
import { createBlendSource } from '../src/blend-source.mjs';
import { createScoreDraft } from '../src/drafts.mjs';
import { makeEngine } from '../src/engine.mjs';
import { createGenreProfile } from '../src/genre-profile.mjs';
import { loadProject } from '../tools/project.mjs';

const file = (name) => new URL('../' + name, import.meta.url);
const wasm = readFileSync(file('dist/mleko.wasm'));
const track = JSON.parse(readFileSync(file('assets/track.json')));
const neutral = Object.freeze({ other: 1, trance: 0, techno: 0, metal: 0 });
const style = (name) => ({ trance: 0, techno: 0, metal: 0, neutral: 0, [name]: 1 });
const key = (time, name, curve = 'linear') => ({
  kind: 'at',
  time,
  ...style(name),
  curve,
  amount: 1,
});
const rule = (kind, name, attack, release, amount = 1) => ({
  kind,
  ...style(name),
  attack,
  release,
  amount,
});
const event = (kind, time, bpm, confidence = 1) => ({ kind, time, bpm, confidence });
const rowsOf = (source) => createBlendSource(source).rows.map(({ start, end, ...row }) => row);

async function studio(rows = [], name = 'Prism.mleko') {
  const engine = await makeEngine(wasm, track);
  const { source: original, ...options } = loadProject(engine, file(name));
  const source = rows.reduce((text, row) => createBlendSource(text).add(row), original);
  const plan = engine.compile(source, options);
  assert.ok(plan.ok, plan.message);
  assert.deepEqual(plan.styles, rowsOf(source));
  assert.ok(Object.isFrozen(plan.styles) && plan.styles.every(Object.isFrozen));
  return { engine, original, source, options, plan };
}

function mix(actual, other, trance, techno, metal) {
  for (const [k, v] of Object.entries({ other, trance, techno, metal })) {
    assert.ok(Math.abs(actual[k] - v) < 1e-10, k + ' expected ' + v + ' but got ' + actual[k]);
  }
}

test('Prism mixes weighted endpoints, interpolates the outgoing curve and seeks deterministically', async () => {
  const { engine } = await studio([
    { ...key(2, 'techno'), trance: 3, amount: 0.5 },
    key(6, 'metal', 'smooth'),
    key(10, 'techno', 'hold'),
    key(14, 'neutral'),
  ]);
  const at = (time) => engine.blendAt(time, neutral);
  mix(at(0), 1, 0, 0, 0);
  mix(at(2), 0.5, 0.375, 0.125, 0);
  mix(at(4), 0.25, 0.1875, 0.0625, 0.5);
  mix(at(7), 0, 0, 0.15625, 0.84375);
  mix(at(13.99), 0, 0, 1, 0);
  mix(at(14), 1, 0, 0, 0);
  mix(at(900), 1, 0, 0, 0);
  mix(at(4), 0.25, 0.1875, 0.0625, 0.5);
  assert.throws(() => at(-1), /clock/);
  assert.throws(() => engine.blendAt(1, { ...neutral, metal: 1 }), /mix/);
});

test('section overlays follow local beats, low confidence filtering and short section fades', async () => {
  const { engine } = await studio([
    key(0, 'techno'),
    rule('buildup', 'trance', 2, 2, 0.8),
    rule('drop', 'metal', 0, 1),
    rule('breakdown', 'neutral', 1, 3),
  ]);
  engine.setStructure({
    duration: 8,
    events: [
      event('buildup', 1, 120),
      event('drop', 2, 120, 0.01),
      event('drop', 5, 60),
      event('breakdown', 7, 120),
    ],
  });
  assert.deepEqual(
    engine.styleSections().map(({ kind, time, end }) => [kind, time, end]),
    [
      ['buildup', 1, 5],
      ['drop', 5, 7],
      ['breakdown', 7, 8],
    ]
  );
  const at = (time) => engine.blendAt(time, neutral);
  mix(at(0), 0, 0, 1, 0);
  mix(at(1.5), 0, 0.4, 0.6, 0);
  mix(at(3), 0, 0.8, 0.2, 0);
  mix(at(4.5), 0, 0.4, 0.6, 0);
  mix(at(5), 0, 0, 0, 1);
  mix(at(6.5), 0, 0, 0.5, 0.5);
  // Four requested beats squeeze into two and keep the 1:3 attack/release ratio.
  mix(at(7.125), 0.5, 0, 0.5, 0);
  mix(at(7.25), 1, 0, 0, 0);
  mix(at(7.625), 0.5, 0, 0.5, 0);
  mix(at(8), 0, 0, 1, 0);
  mix(at(5), 0, 0, 0, 1);
  engine.setStructure({ events: [], duration: 20 });
  mix(at(5), 0, 0, 1, 0);
});

test('manual looks, exclusions and metadata permissions survive automation through the real Milk routes', async () => {
  const { engine, plan } = await studio([rule('drop', 'metal', 0, 0)]);
  engine.setStructure({ events: [event('drop', 5, 120)], duration: 10 });
  const metrics = { pulse: 0.8, bass: 0.4, width: 0.15, brightness: 0.2 };
  const observed = Object.freeze({
    ...metrics,
    other: 0.25,
    trance: 0.5,
    techno: 0.25,
    metal: 0,
  });
  let reads = 0;
  const { profile, load, attach, sample } = createGenreProfile(
    {
      read() {
        reads++;
      },
    },
    undefined,
    engine.blendAt
  );
  load({ name: 'Trance.mp3' });
  attach({ styleAt: () => observed });
  mix(sample(1).weights, 0.25, 0.5, 0.25, 0);
  const { weights, audio } = sample(6);
  mix(weights, 0, 0, 0, 1);
  assert.equal(audio, observed);
  const field = { sideEnergy: 0.125, midEnergy: 0.875, level: 0.2, correlation: 0.75 };
  const modulation = engine.modulate(6, field, [], 0, -1, weights, audio);
  assert.deepEqual(modulation.audio, metrics);
  const { values } = plan.milkRuntime.controls(6, { time: 6, modulation });
  assert.deepEqual([values.q10, values.q11, values.q12, values.q13], [0, 0, 1, 0]);
  profile.select('trance');
  mix(sample(6).weights, 0, 1, 0, 0);
  profile.setFollow(0.25);
  mix(profile.weights, 0, 0.75, 0, 0.25);
  profile.exclude('metal', true);
  mix(profile.weights, 0.25, 0.75, 0, 0);
  profile.select('auto');
  mix(profile.weights, 1, 0, 0, 0);
  assert.equal(reads, 0);
  assert.equal(profile.tagsEnabled, false);
});

test('checked and invalid draft edits leave live playback and previously compiled previews intact', async () => {
  const { engine, original, source, options, plan } = await studio([key(0, 'trance')]);
  const draft = createScoreDraft(engine, source, options, plan);
  const { profile, sample } = createGenreProfile({}, undefined, engine.blendAt);
  mix(sample(2).weights, 0, 1, 0, 0);
  const changed = createBlendSource(source).update(0, style('techno'));
  draft.edit(options.filename, changed);
  const preview = draft.check();
  assert.ok(preview.ok, preview.message);
  assert.deepEqual(preview.styles, rowsOf(changed));
  const audition = (time, weights) => engine.blendAt(time, weights, preview);
  mix(profile.previewAt(5, audition), 0, 0, 1, 0);
  assert.equal(profile.position, 2);
  mix(profile.weights, 0, 1, 0, 0);
  mix(sample(5).weights, 0, 1, 0, 0);
  assert.equal(draft.project()[options.filename], changed);

  const invalid = '\uFEFF# 🎛\r\n' + changed.replace('curve: linear', 'curve: snap');
  draft.edit(options.filename, invalid);
  const failure = draft.check();
  assert.equal(failure.ok, false);
  assert.equal(failure.file, options.filename);
  assert.equal(failure.offset, invalid.indexOf('snap'));
  assert.throws(() => draft.project(), /linear/);
  assert.equal(engine.compile(invalid, options).ok, false);
  assert.equal(engine.current, plan);
  mix(profile.previewAt(5, audition), 0, 0, 1, 0);
  mix(sample(5).weights, 0, 1, 0, 0);

  const bare = createBlendSource(changed).remove(0);
  assert.equal(bare, original);
  const clean = engine.compile(bare, options);
  assert.ok(clean.ok, clean.message);
  assert.ok(!('styles' in clean));
  assert.equal(engine.blendAt(2, neutral), neutral);
  mix(profile.previewAt(2, audition), 0, 0, 1, 0);
  mix(sample(2).weights, 1, 0, 0, 0);
});

test('Cascade compiles from its score, reacts past the last key and supports code and visual edits', async () => {
  const { engine, source, options } = await studio([], 'Cascade.mleko');
  const parsed = createBlendSource(source);
  assert.deepEqual(
    parsed.rows.filter((r) => r.kind !== 'at').map((r) => r.kind),
    ['buildup', 'drop', 'breakdown']
  );
  engine.setStructure({ duration: 50, events: [event('drop', 40, 120)] });
  mix(engine.blendAt(39, neutral), 0.811, 0.108, 0.081, 0);
  mix(engine.blendAt(40, neutral), 0.0811, 0.0108, 0.2601, 0.648);

  const moved = parsed.update(0, { time: 8, curve: 'hold' });
  const typed = moved.replace('attack: 0beat', 'attack: 2beat');
  const checked = engine.check(typed, options);
  assert.ok(checked.ok, checked.message);
  assert.deepEqual(checked.styles, rowsOf(typed));
  assert.equal(checked.styles.find((row) => row.kind === 'drop').attack, 2);
  assert.equal(checked.styles[1].time, 8);
  mix(engine.blendAt(40, neutral, checked), 0.811, 0.108, 0.081, 0);
  mix(engine.blendAt(40, neutral), 0.0811, 0.0108, 0.2601, 0.648);
});

test('all 67 rows survive linking, and Blood rejects invalid hand edits at the entry source', async () => {
  const keys = Array.from({ length: 64 }, (_, i) => key(i, i === 63 ? 'trance' : 'techno'));
  const { engine, plan, source, options } = await studio([
    ...keys,
    rule('buildup', 'trance', 2, 1),
    rule('drop', 'metal', 0, 1),
    rule('breakdown', 'neutral', 0, 0),
  ]);
  assert.equal(plan.styles.length, 67);
  mix(engine.blendAt(63, neutral), 0, 1, 0, 0);
  engine.setStructure({ events: [event('breakdown', 64, 120)], duration: 66 });
  mix(engine.blendAt(64, neutral), 1, 0, 0, 0);
  const last = createBlendSource(source).rows[63];
  const extra = source.slice(last.start, last.end).replace('at 63s', 'at 64s');
  const malformed = [
    [
      source.slice(0, last.end) + '\n    ' + extra + source.slice(last.end),
      /64 style keys/,
      '64s',
    ],
    [source.replace('at 1s', 'at 0s'), /increasing/, '0s'],
    [source.replace('on drop', 'on buildup'), /Duplicate/, 'buildup'],
    [source.replace('attack: 2beat', 'attack: 2s'), /beat/, 's,'],
    [source.replaceAll(/song\.genre\.\w+/g, 'field.level'), /Track\.genre/, 'styles'],
  ];
  for (const [invalid, message, token] of malformed) {
    const result = engine.check(invalid, options);
    assert.equal(result.ok, false);
    assert.match(result.message, message);
    assert.equal(result.file, options.filename);
    assert.ok(invalid.startsWith(token, result.offset), result.message);
  }
  assert.equal(engine.current, plan);
  mix(engine.blendAt(63, neutral), 0, 1, 0, 0);
});

test('graph and timeline source maps keep adjacent statements independent', async () => {
  const { source, engine, options } = await studio([key(0, 'techno')]);
  const rows = createPatchSource(source);
  assert.equal(rows.bindings.length, 13);
  assert.equal(rows.signals.at(-1).name, 'surge');
  const moved = source.replace(/  styles \{[^}]+\}\n/, '');
  const trailing =
    moved.slice(0, moved.lastIndexOf('}')) + source.match(/  styles \{[^}]+\}\n/)[0] + '}\n';
  assert.ok(engine.check(trailing, options).ok);
  assert.equal(createPatchSource(trailing).bindings.length, 13);
  assert.equal(createBlendSource(trailing).rows[0].techno, 1);
});
