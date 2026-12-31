import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createScoreDraft } from '../src/drafts.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const root = 'Moire.mleko';
const library = Object.fromEntries(
  [root, 'Ice.mleko', 'Taffeta.mleko', 'Midway.mleko', 'Lacquer.mleko', 'Duet.mleko'].map(
    (path) => [path, read(path).toString()]
  )
);
const main = library[root];
const ice = library['Ice.mleko'];
const silk = library['Taffeta.mleko'];

async function setupDraft(source = main, files = library, filename = root) {
  const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
  const options = { filename, files, images: new Map() };
  const plan = engine.compile(source, options);
  assert.equal(plan.ok, true, plan.message);
  return { engine, options, plan, draft: createScoreDraft(engine, source, options, plan) };
}

test('simultaneous edits remain isolated until the host commits a stable snapshot', async () => {
  const files = new Map(Object.entries(library));
  const { engine, plan, options, draft } = await setupDraft(main, files);
  const taps = engine.pluck(0, 0);
  const frame = [...engine.frame(24000)];
  const signals = () =>
    engine.modulate(0, { sideEnergy: 0.3, midEnergy: 0.7, level: 0.4, correlation: 0.4 });
  const control = signals();
  files.clear();
  draft.edit('Ice.mleko', ice.replace('repeats: 5', 'repeats: 2'));
  draft.edit('Taffeta.mleko', silk.replace('threads: 92', 'threads: 114'));
  draft.edit('Midway.mleko', library['Midway.mleko'].replace('folds: 5', 'folds: 9'));
  draft.edit(root, main.replace('lines: 64', 'lines: 86').replace('lift * 0.85', 'lift * 0.15'));
  assert.deepEqual(draft.changed(), ['Ice.mleko', 'Taffeta.mleko', 'Midway.mleko', root]);
  const preview = draft.check();
  assert.equal(preview.ok, true, preview.message);
  assert.deepEqual(
    [preview.rows, preview.repeats, preview.weave.threads, preview.swarm.timeline.folds],
    [86, 2, 114, 9]
  );
  assert.equal(engine.current, plan);
  assert.deepEqual(engine.pluck(0, 0), taps);
  assert.deepEqual([...engine.frame(24000)], frame);
  assert.deepEqual(signals(), control);
  const next = draft.snapshot();
  assert.equal(next.options.images, options.images);
  assert.equal(next.options.filename, root);
  assert.equal(next.options.files[root], next.source);
  assert.ok(Object.isFrozen(next.options.files));
  draft.reset('Taffeta.mleko');
  assert.equal(draft.check().weave.threads, 92);
  draft.edit('Ice.mleko', ice);
  assert.deepEqual(draft.changed(), ['Midway.mleko', root]);
  draft.reset();
  assert.deepEqual(draft.changed(), []);
  assert.equal(draft.read(root), main);
  const committed = engine.compile(next.source, next.options);
  assert.ok(committed.ok, committed.message);
  assert.deepEqual([committed.rows, committed.repeats, committed.weave.threads], [86, 2, 114]);
  assert.notDeepEqual(signals(), control);
});

test('bad edits report the physical source and prevent project export without changing playback', async () => {
  const { engine, plan, draft } = await setupDraft();
  const bad =
    '\ufeff# ✨\r\n' + silk.replaceAll('\n', '\r\n').replace('bind silk.width', 'bind song.width');
  draft.edit('Taffeta.mleko', bad);
  const result = draft.check();
  assert.equal(result.ok, false);
  assert.equal(result.file, 'Taffeta.mleko');
  assert.equal(result.offset, bad.indexOf('song.width'));
  assert.match(result.message, /Expected Fabric, found Track/);
  assert.throws(() => draft.project(), /Expected Fabric/);
  assert.throws(() => draft.swap('Ice.mleko', 'Lacquer.mleko'), /Expected Fabric/);
  assert.deepEqual(draft.changed(), ['Taffeta.mleko']);
  assert.equal(draft.read(root), main);
  draft.reset();
  draft.edit(root, '');
  assert.equal(draft.read(root), '');
  assert.equal(draft.check().file, root);
  assert.equal(draft.check().ok, false);
  assert.throws(() => draft.edit('missing.mleko', ice), /Unknown score/);
  assert.throws(() => draft.read('missing.mleko'), /Unknown score/);
  assert.throws(() => draft.edit('Ice.mleko', null), /Expected score text/);
  assert.equal(engine.current, plan);
});

test('a typed stage swap changes just the direct import string, preserving comments, BOM, CRLF and overrides', async () => {
  const marker = '# 🎛️ import stage from "./Ice.mleko"';
  const src =
    '\ufeff' +
    marker +
    '\r\n' +
    main
      .replace('import stage from', 'import stage from ' + marker + '\n   ')
      .replace('lines: 64', 'lines: 69')
      .replaceAll('\n', '\r\n');
  const { draft, engine, plan } = await setupDraft(src);
  const [{ start, stop }] = engine.imports(src, root, true);
  assert.equal(src.slice(start, stop), './Ice.mleko');
  assert.equal(start, src.lastIndexOf('./Ice.mleko'));
  const all = draft.choices('Ice.mleko');
  assert.equal(
    all.some((c) => c.path === root || c.path === 'Ice.mleko'),
    false
  );
  assert.equal(all.find((c) => c.path === 'Lacquer.mleko').ok, true);
  assert.match(all.find((c) => c.path === 'Taffeta.mleko').message, /does not provide stage/);
  assert.throws(() => draft.swap('Ice.mleko', 'Taffeta.mleko'), /does not provide stage/);
  assert.equal(draft.read(root), src);
  assert.deepEqual(draft.changed(), []);
  const updated = draft.swap('Ice.mleko', 'Lacquer.mleko');
  assert.equal(updated, src.replace('"./Ice.mleko" with', '"./Lacquer.mleko" with'));
  assert.deepEqual(draft.changed(), [root]);
  const preview = draft.check();
  assert.deepEqual([preview.rows, preview.repeats, preview.decay], [69, 3, 0.62]);
  assert.equal(engine.current, plan);
  assert.deepEqual(Object.keys(draft.project()), [
    root,
    'Lacquer.mleko',
    'Taffeta.mleko',
    'Midway.mleko',
  ]);
  assert.equal(draft.swap('Lacquer.mleko', 'Ice.mleko'), src);
  assert.deepEqual(draft.changed(), []);
});

test('nested projects retain shared dependencies once and omit detached edits and library files', async () => {
  const parent = 'score "Glass" { import stage from "../Ice.mleko" }';
  const next = 'parts/Glass.mleko';
  const filename = 'sets/Entry.mleko';
  const src = 'score "Nested" { import stage from "../parts/Glass.mleko" }';
  const other = 'sets/Écho.mleko';
  const cyclic = 'sets/Cycle.mleko';
  const malformed = 'bad"\n} #.mleko';
  const { engine, draft, plan } = await setupDraft(
    src,
    {
      ...library,
      [next]: parent,
      [other]: library['Lacquer.mleko'],
      [cyclic]: 'score "Cycle" { import stage from "./Entry.mleko" }',
      [malformed]: ice,
    },
    filename
  );
  const edited = '\ufeff# Départ\r\n' + ice.replace('repeats: 5', 'repeats: 6');
  draft.edit('Ice.mleko', edited);
  assert.equal(draft.check().repeats, 6);
  assert.deepEqual(draft.choices('Ice.mleko'), []);
  assert.throws(() => draft.swap('Ice.mleko', other), /single direct import/);
  assert.throws(() => draft.swap(next, malformed), /local .mleko path/);
  assert.throws(() => draft.swap(next, cyclic), /cycle/);
  assert.deepEqual(draft.project(), { [filename]: src, [next]: parent, 'Ice.mleko': edited });
  assert.equal(draft.swap(next, other), src.replace('../parts/Glass.mleko', 'Écho.mleko'));
  assert.deepEqual(Object.keys(draft.project()), [filename, other]);
  assert.equal(draft.read('Ice.mleko'), edited);
  assert.equal(draft.swap(other, next), src);
  assert.equal(draft.check().repeats, 6);
  assert.equal(engine.current, plan);
});

test('two roles using the same dependency require an explicit role to swap a single reference', async () => {
  const { draft, engine, plan } = await setupDraft();
  draft.swap('Taffeta.mleko', 'Duet.mleko');
  assert.throws(() => draft.swap('Ice.mleko', 'Duet.mleko'), /Choose a role/);
  draft.swap('Ice.mleko', 'Duet.mleko', 'stage');
  assert.equal(draft.check().imports.filter((edge) => edge.path === 'Duet.mleko').length, 2);
  assert.deepEqual(Object.keys(draft.project()), [root, 'Duet.mleko', 'Midway.mleko']);
  assert.deepEqual(draft.choices('Duet.mleko'), []);
  assert.throws(() => draft.swap('Duet.mleko', 'Ice.mleko'), /single direct import/);
  const next = draft.swap('Duet.mleko', 'Ice.mleko', 'stage');
  assert.equal(next, main.replace('Taffeta.mleko', 'Duet.mleko'));
  assert.equal(engine.current, plan);
});

test('candidate checks honor the parent override and unsaved content of proposed replacements', async () => {
  const alt = 'Other.mleko';
  const fx = 'Flux.mleko';
  const { engine, plan, draft } = await setupDraft(main, {
    ...library,
    [alt]: ice.replaceAll('ring', 'pool'),
    [fx]: read(fx).toString(),
  });
  assert.equal(engine.check(draft.read(alt)).ok, true);
  assert.equal(engine.check(draft.read(fx)).ok, true);
  const scene = draft.choices('Midway.mleko', 'scene').find((c) => c.path === fx);
  assert.equal(scene.ok, false);
  assert.match(scene.message, /no morph in buildup/);
  assert.throws(() => draft.swap('Ice.mleko', alt), /ring/);
  draft.edit(alt, ice.replace('repeats: 5', 'repeats: 1'));
  const ready = draft.choices('Ice.mleko', 'stage').find((c) => c.path === alt);
  assert.equal(ready.ok, true, ready.message);
  draft.swap('Ice.mleko', alt);
  assert.equal(draft.check().repeats, 1);
  assert.equal(draft.project()[alt], draft.read(alt));
  assert.equal(engine.current, plan);
});
