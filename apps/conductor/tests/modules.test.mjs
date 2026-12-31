import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createBank } from '../weave/src/bank.mjs';
import { milkCore } from '../src/milk/core.mjs';
const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const [main, ice, taffeta, midway, lacquer] = ['Moire', 'Ice', 'Taffeta', 'Midway', 'Lacquer'].map(
  (name) => read(name + '.mleko').toString()
);
const files = Object.freeze({ 'Ice.mleko': ice, 'Taffeta.mleko': taffeta, 'Midway.mleko': midway });
const build = () =>
  makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')), {
    files,
    filename: 'Moire.mleko',
  });
const ok = (record) => {
  assert.equal(record.ok, true, record.message + ' on ' + record.line);
  return record;
};
const title = (imports, body = '') => 'score "Set" {\n' + imports + '\n' + body + '\n}';
const patch = (file, source) => ({ files: { ...files, [file]: source } });

test('entry contains only its local entity and routing, with byte-identical Midway program', async () => {
  const e = await build();
  const deps = ['stage', 'weave', 'scene'].map((role, i) => ({
    role,
    path: Object.keys(files)[i],
  }));
  assert.deepEqual(e.imports(main), deps);
  assert.doesNotMatch(
    main,
    /Milk\.Preset|= grooves\(|= remember\(|= analyse\(|choreograph\(|entity Corona|entity Orrery|conduct\(/
  );
  const old = ok(e.compile(ice));
  const taps = e.pluck(0, 0);
  const bank = ok(e.compile(taffeta)).weave;
  const p = ok(e.compile(main));
  assert.deepEqual(p.imports, deps);
  assert.ok(Object.isFrozen(p.imports) && p.imports.every(Object.isFrozen));
  assert.equal(p.rows, 64);
  assert.equal(p.decay, old.decay);
  assert.equal(p.weave.threads, bank.threads);
  assert.deepEqual(p.weave.discovery, bank.discovery);
  assert.deepEqual(e.pluck(0, 0), taps);
  assert.deepEqual(
    milkCore.exportMilk(p.milk),
    milkCore.exportMilk(milkCore.readScore(midway).preset)
  );
  const flat = ok(e.link(main)).source;
  assert.equal(e.current, p);
  for (const name of ['Track', 'Milk.Preset', 'Surface', 'Fabric'])
    assert.equal(flat.split(': ' + name + ' =').length, 2);
  assert.equal(flat.match(/\bchoreograph\(/g).length, 1);
  assert.equal(flat.match(/\bentity Spindle/g).length, 1);
  assert.doesNotMatch(flat, /\bimport\s+(stage|weave|scene)\s+from/);
  const standalone = ok(e.compile(flat));
  assert.deepEqual(standalone.routes, p.routes);
  assert.equal(standalone.imports, undefined);
});

test('three independent file edits propagate without changing Moiré or reinstantiating Wasm', async () => {
  const e = await build(),
    heap = e.wasm;
  const before = ok(e.compile(main));
  const alternate = {
    'Ice.mleko': ice.replace('decay: 0.74', 'decay: 0.32').replace('lines: 52', 'lines: 79'),
    'Taffeta.mleko': taffeta.replace('threads: 92', 'threads: 113').replace('width: 1', 'width: 3'),
    'Midway.mleko': midway
      .replace('folds: 5', 'folds: 9')
      .replace('opacity: 0.72', 'opacity: 0.42'),
  };
  const next = ok(e.compile(main, { files: alternate }));
  assert.deepEqual(
    [
      next.rows,
      next.decay,
      next.weave.threads,
      next.weave.discovery.width,
      next.swarm.timeline.folds,
      next.milkLayerOpacity,
    ],
    [64, 0.32, 113, 3, 9, 0.42]
  );
  const unmasked = ok(e.compile(main.replace(' with (lines: 64)', ''), { files: alternate }));
  assert.equal(unmasked.rows, 79);
  assert.equal(e.wasm, heap);
  assert.deepEqual(
    [before.decay, before.weave.threads, before.swarm.timeline.folds, before.milkLayerOpacity],
    [0.74, 92, 5, 0.72]
  );
  const restored = ok(e.compile(main));
  assert.deepEqual(restored.routes, before.routes);
  assert.equal(restored.decay, 0.74);
});

test('renamed projects, distinct tracks and different surface names share typed connections', async () => {
  const e = await build();
  const code = main
    .replace('Ice.mleko', 'other/Surface.mleko')
    .replace('Midway.mleko', 'Dawn.mleko')
    .replace('Taffeta.mleko', 'Tissu.mleko')
    .replaceAll('ring.', 'pool.')
    .replaceAll('pearls', 'gems');
  const alt = new Map([
    ['other/Surface.mleko', lacquer.replaceAll('song', 'mix').replaceAll('ring', 'pool')],
    ['Tissu.mleko', taffeta.replaceAll('song', 'audio').replaceAll('pearls', 'gems')],
    ['Dawn.mleko', midway.replace(/\bring\b/g, 'wheel')],
  ]);
  const next = ok(e.compile(code, { files: alt }));
  assert.equal(next.weave.memory, 'gems');
  assert.equal(next.repeats, 3);
  assert.equal(next.swarm.forms[next.routes.morphTarget].model.name, 'Corona');
  const simple = title(
    'import weave from "./Taffeta.mleko" with (threads: 111)\nimport stage from "./Ice.mleko"'
  );
  assert.equal(ok(e.compile(simple)).weave.threads, 111);
  assert.equal(ok(e.compile(simple)).rows, 52);
});

test('failed and partial projects preserve the live plan and identify the physical file', async () => {
  const e = await build();
  const plan = ok(e.compile(main));
  for (const [source, options, match] of [
    [main, { files: {} }, /Missing import/],
    [main, patch('Ice.mleko', taffeta), /does not provide stage/],
    [main, patch('Midway.mleko', ice), /does not provide scene/],
    [main, patch('Taffeta.mleko', ice), /does not provide weave/],
    [main.replace('import weave', 'import stage'), {}, /Duplicate import role/],
    [main.replace('lines: 64', 'threads: 64'), {}, /lines/],
    [main.replace('lines: 64', 'lines: 145'), {}, /144/],
    [main.replace('buildup: spindle', 'buildup: ghost'), {}, /ghost/],
    [main.replace('buildup: spindle', 'drop: spindle'), {}, /no morph in drop/],
    [main.replace('import scene', 'import synth'), {}, /role/],
    [main.replace('./Ice.mleko', 'https://invalid/Ice.mleko'), {}, /local relative/],
    [main.replace('./Ice.mleko', '../Ice.mleko'), {}, /project directory/],
    [main.replace('./Ice.mleko', './Ice.js'), {}, /\.mleko/],
    [main, patch('Ice.mleko', title('import stage from "./Moire.mleko"')), /cycle/],
    [main, patch('Taffeta.mleko', taffeta.replaceAll('pearls', 'dots')), /Duplicate name/],
    [main, patch('Midway.mleko', midway.replace('ring.press', 'song.press')), /Expected Surface/],
  ]) {
    const bad = e.compile(source, options);
    assert.equal(bad.ok, false, match.source);
    assert.match(bad.message, match);
    assert.equal(e.current, plan);
  }
  const bad =
    '\ufeff# ✨\r\n' +
    taffeta.replaceAll('\n', '\r\n').replace('analyse(song)', 'analyse(unknown)');
  const err = e.compile(main, patch('Taffeta.mleko', bad));
  assert.equal(err.file, 'Taffeta.mleko');
  assert.equal(err.rootOffset, main.indexOf('import weave'));
  assert.equal(err.offset, bad.indexOf('unknown'));
  assert.equal(err.line, bad.slice(0, err.offset).split('\r\n').length);
  assert.ok(err.message.includes('Taffeta.mleko:' + err.line + ':' + err.column));
  assert.equal(e.current, plan);
});

test('authoring pins and discovery creates local overrides with absolute editor ranges', async () => {
  const e = await build(),
    bank = createBank();
  let src = '\ufeff# 🫧\r\n' + main.replaceAll('\n', '\r\n');
  const before = src;
  const plan = () => ok(e.check(src)).weave;
  const a = plan();
  assert.ok(a.inheritedDiscovery);
  assert.equal(src.slice(a.placementStart, a.placementStart + 8), 'envelope');
  src = bank.place(src, a, 2, 2718);
  src = bank.configure(src, plan(), { beats: 0, transients: 0, width: 4 });
  src = bank.place(src, plan(), 6, 5001);
  src = bank.place(src, plan(), 2, 4567);
  assert.equal(plan().positions[2], 4567);
  assert.equal(plan().positions[6], 5001);
  src = bank.configure(src, plan(), { beats: 1, transients: 3, width: 0 });
  assert.equal(src.match(/\bdiscover\(/g).length, 1);
  assert.deepEqual(plan().discovery, { beats: 1, transients: 3, width: 0 });
  src = bank.unplace(src, plan(), 6);
  assert.equal(plan().positions[6], null);
  const original = ok(e.compile(taffeta));
  assert.deepEqual(original.weave.discovery, { beats: 1, transients: 1, width: 1 });
  assert.equal(original.weave.positions[2], null);
  assert.equal(ok(e.compile(src)).weave.positions[2], 4567);
  assert.equal(src.replace(/(?:discover|place)\(pearls,[^)]*\)\n  /g, ''), before);
});

test('a pinned import accepts local replacement and reverts when the local pin is removed', async () => {
  const e = await build(),
    bank = createBank();
  const opts = patch(
    'Taffeta.mleko',
    taffeta.replace(
      'on pluck',
      'place(pearls, key: 1, at: 72samples)\n  place(pearls,key: 6, at: 20samples)\n  on pluck'
    )
  );
  const inherited = ok(e.check(main, opts)).weave;
  assert.deepEqual(inherited.inheritedPins, [1, 6]);
  const src = bank.place(main, inherited, 0, 500);
  const edited = ok(e.check(src, opts)).weave;
  assert.deepEqual(edited.inheritedPins, [6]);
  assert.equal(edited.positions[0], 500);
  const reverted = bank.unplace(src, edited, 0);
  assert.equal(ok(e.check(reverted, opts)).weave.positions[0], 72);
});

test('Blood indexes actual declarations while comments and Milk strings stay inert', async () => {
  const e = await build();
  const src = main
    .replace('score "Moiré"', '# import scene from "bad.mleko"\nscore "import weave from"')
    .replace('lines: 64', 'lines: # threads: 42\n 71');
  assert.equal(e.imports(src).length, 3);
  const options = patch(
    'Midway.mleko',
    midway.replace('// Only periodic', '// import stage from "fake.mleko"\n      // Only periodic')
  );
  assert.deepEqual(e.imports(options.files['Midway.mleko']), []);
  const plan = ok(e.compile(src, options));
  assert.equal(plan.rows, 71);
  assert.ok(plan.milk.blocks.length);
});

test('imported directives retain one editable region at the beginning of the entry', async () => {
  const e = await build();
  const late = main.replace('  let width', '  place(pearls, key: 4, at: 123samples)\n  let width');
  const error = e.check(late);
  assert.match(error.message, /Group place/);
  assert.equal(error.offset, late.indexOf('place(pearls'));
  const early = late
    .replace('  place(pearls, key: 4, at: 123samples)\n', '')
    .replace('  envelope(', '  place(pearls, key: 4, at: 123samples)\n  envelope(');
  assert.equal(ok(e.check(early)).weave.positions[3], 123);
});

test('native import and inspection tables reject invalid inputs without partial writes', async () => {
  const { wasm: w } = await build();
  const alloc = (n) => w.blood_alloc(n, 16);
  const src = alloc(16384),
    rows = alloc(4096),
    plan = alloc(720 * 8),
    message = alloc(512);
  const values = () => new Uint32Array(w.memory.buffer, rows, 1024);
  const slot = () => new Float64Array(w.memory.buffer, plan, 720);
  const input = (text) => {
    const code = new TextEncoder().encode(text);
    new Uint8Array(w.memory.buffer, src, code.length).set(code);
    return code.length;
  };
  values().fill(42);
  slot().fill(72);
  for (const entry of [
    main.replace('lines: 64', 'lines: 64.5'),
    main.replace('import scene', 'import weave'),
  ]) {
    assert.ok(w.mleko_imports(src, input(entry), rows, 22, message, 512) > 0);
    assert.ok(values().every((v) => v === 42));
  }
  assert.ok(w.mleko_inspect(src, input(ice), plan, 720, message, 512, rows, 2) > 0);
  assert.ok(values().every((v) => v === 42));
  assert.ok(slot().every((v) => v === 72));
  assert.equal(w.mleko_imports(src, input(main), rows, 22, message, 512), 0);
  assert.deepEqual([values()[0], values()[1], values()[8], values()[15]], [3, 1, 2, 3]);
  const offset = new TextEncoder().encode(main.slice(0, main.indexOf('import stage'))).length;
  assert.equal(values()[2], offset);
  assert.equal(w.mleko_inspect(src, input(ice), plan, 720, message, 512, rows, 1024), 0);
  assert.equal(slot()[0], 3);
  assert.equal(values()[2], 4);
});
