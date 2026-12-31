import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { milkCore as milk } from '../../src/milk/core.mjs';
import { makeEngine } from '../../src/engine.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const template = read('Surge.mleko').toString();
const input = read('examples/Afterglow.milk');
const engine = () => makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const attach = (data = input, name = 'Afterglow.milk', score = template) =>
  milk.importScore(Buffer.from(data), name, score);
const preset = (score) => milk.readScore(score).preset;
const exportBytes = (score, original = false) =>
  Buffer.from(milk.exportMilk(preset(score), original));
const attachBody = (body) =>
  template.replace(
    '  source song',
    '  source sky : Milk.Preset = milk("Sky.milk") {\n' + body + '\n  }\n  source song'
  );

test('the parent reads raw bytes supplied by the stage iframe without re-encoding', () => {
  const bytes = runInNewContext('Uint8Array.from(input)', { input });
  assert.equal(bytes instanceof Uint8Array, false);
  const imported = milk.importScore(bytes, 'Frame.milk', template);
  assert.deepEqual(exportBytes(imported), input);
  assert.throws(() => milk.importScore(new Int8Array(bytes), 'Frame.milk', template), /bytes/);
});

test('catalogue covers all 119 definitions, including four complete slots of each kind', () => {
  const keys = new Set(),
    paths = new Set(),
    types = new Set();
  for (const field of milk.catalogue) {
    assert.ok(Object.isFrozen(field) && Object.isFrozen(field.contexts));
    assert.match(field.type, /^Milk\.[A-Z]/);
    assert.ok(field.unit && field.note && field.contexts.includes('preset'));
    keys.add(field.key.toLowerCase());
    paths.add(field.path);
    types.add(field.type);
  }
  assert.equal(keys.size, 230);
  assert.equal(paths.size, 230);
  assert.equal(types.size, 37);
  assert.equal(milk.catalogue.filter((f) => f.slot === null || f.slot === 0).length, 119);
  for (let i = 0; i < 4; i++) {
    assert.equal([...keys].filter((k) => k.startsWith('wavecode_' + i + '_')).length, 13);
    assert.equal([...keys].filter((k) => k.startsWith('shapecode_' + i + '_')).length, 24);
  }
  assert.ok(keys.has('bmotionvectorson'));
  assert.ok(paths.has('motion.enabled'));
  assert.ok(Object.isFrozen(milk.catalogue));
});

test('all 230 authored properties export to the correct key and reimport with their nominal type', async () => {
  const body = milk.catalogue
    .map((f) => '    ' + f.path + ' : ' + f.type + ' = ' + (f.defaultValue ?? 1))
    .join('\n');
  const authored = attachBody(body);
  const bytes = exportBytes(authored);
  assert.ok(bytes.toString().startsWith('MILKDROP_PRESET_VERSION='));
  const score = attach(bytes);
  const p = preset(score);
  assert.equal(Object.keys(p.properties).length, 230);
  for (const field of milk.catalogue) {
    assert.equal(p.properties[field.path].type, field.type);
    assert.equal(p.properties[field.path].value, field.defaultValue ?? 1);
    assert.ok(
      bytes
        .toString()
        .split('\n')
        .includes(field.key + '=' + (field.defaultValue ?? 1))
    );
  }
  assert.equal(p.diagnostics.length, 0);
  assert.deepEqual(exportBytes(score), bytes);
  const e = await engine();
  assert.equal(e.compile(score).ok, true);
  assert.equal(e.current.milk.properties['motion.enabled'].type, 'Milk.Flag');
});

test('the checked-in example comes from the shared importer and survives UTF-8 save and reopen', async () => {
  const score = attach();
  assert.equal(score, read('examples/Afterglow.mleko').toString());
  const doc = milk.readScore(Buffer.from(score).toString());
  assert.equal(doc.code, template);
  assert.equal(doc.preset.changed, 0);
  assert.equal(doc.preset.properties['feedback.decay'].type, 'Milk.Decay');
  assert.equal(doc.preset.properties['feedback.decay'].literal, '0.974000');
  assert.equal(doc.preset.blocks.length, 5);
  assert.deepEqual(Buffer.from(milk.exportMilk(doc.preset)), input);
  const e = await engine();
  const first = e.compile(template);
  const taps = e.pluck(0, 0);
  const after = e.compile(score);
  assert.ok(after.ok);
  assert.equal(after.title, first.title);
  assert.equal(after.swarm.timeline.folds, first.swarm.timeline.folds);
  assert.deepEqual(e.pluck(0, 0), taps);
  assert.deepEqual(Buffer.from(milk.exportMilk(after.milk)), input);
});

test('opaque bytes, noncanonical numbers, duplicates, escaped filenames and mixed newlines survive granular edits', () => {
  const raw = Buffer.concat([
    Buffer.from(
      '\ufeff# text\r\n[pReSeT00]\n  fDECAY  =  +.80E-0  // 0.8\r\nfDecay=0.01\nrot=-\r\nunknown='
    ),
    Buffer.from([255, 254, 128]),
    Buffer.from('\rper_frame_2=q1=.80;\nwarp_2=`fDecay=+.80E-0\rwarp_2=`// again'),
  ]);
  const score = attach(raw, 'a "warm" #🪐.milk');
  const p = preset(score);
  assert.equal(p.filename, 'a "warm" #🪐.milk');
  assert.equal(p.properties['feedback.decay'].value, 0.8);
  assert.equal(p.properties['transform.rotation'].value, 0);
  assert.equal(p.blocks.length, 3);
  assert.deepEqual(
    p.blocks.map((b) => b.index),
    [2, 2, 2]
  );
  assert.ok(p.diagnostics.some((w) => w.message.includes('Duplicate')));
  assert.ok(p.diagnostics.some((w) => w.message.includes('Unknown')));
  assert.deepEqual(exportBytes(score), raw);
  const edited = score.replace('+.80E-0', '0.915');
  assert.equal(preset(edited).changed, 1);
  assert.deepEqual(
    exportBytes(edited),
    Buffer.from(raw.toString('latin1').replace('+.80E-0', '0.915'), 'latin1')
  );
  assert.deepEqual(exportBytes(edited, true), raw);
  const copy = milk.exportMilk(p);
  copy.fill(0);
  assert.deepEqual(Buffer.from(milk.exportMilk(p)), raw);
});

test('malformed scalars and incompatible legacy values remain available without weakening authored checks', () => {
  const raw =
    '[preset00]\r\nfDecay=1.2\r\nwarp=bad\r\nshapecode_2_thickoutline=0\r\nshapecode_2_thickOutline=1\r\n[unknown]\r\nzoom=5';
  const score = attach(raw);
  assert.equal(preset(score).properties['feedback.decay'].origin, 'legacy');
  assert.equal(preset(score).properties['shapes[2].thickOutline'].value, 1);
  assert.equal(preset(score).properties['transform.zoom'], undefined);
  assert.equal(preset(score).properties['warp.amount'], undefined);
  assert.deepEqual(exportBytes(score), Buffer.from(raw));
  assert.throws(() => preset(score.replace('Milk.Decay = 1.2', 'Milk.Decay = 1.3')), /Maximum/);
  assert.deepEqual(
    exportBytes(score.replace('Milk.Decay = 1.2', 'Milk.Decay = 1')),
    Buffer.from(raw.replace('fDecay=1.2', 'fDecay=1'))
  );
});

test('insertion puts version headers before the section and flags in the body, even without a final newline', () => {
  const raw = '\ufeff; saved\r\n[preset00]';
  const score = attach(raw).replace(
    '    original :',
    '    version.warp : Milk.ShaderVersion = 2\n    motion.enabled : Milk.Flag = true\n    original :'
  );
  assert.deepEqual(
    exportBytes(score),
    Buffer.from('\ufeff; saved\r\nPSVERSION_WARP=2\r\n[preset00]\r\nbMotionVectorsOn=1')
  );
  assert.equal(preset(score).changed, 2);
  assert.deepEqual(exportBytes(score, true), Buffer.from(raw));
});

test('all numbered stages are retained as inert source in physical order without joining or running code', () => {
  const keys = [
    'per_frame_init_1',
    'per_frame_2',
    'per_frame_1',
    'per_pixel_1',
    'wave_0_init1',
    'wave_1_per_frame_1',
    'wave_3_per_point17',
    'shape_0_init_1',
    'shape_3_per_frame1',
    'warp_1',
    'comp_1',
  ];
  const raw = '[preset00]\n' + keys.map((k) => k + '=`{ } # </script> // x=1;').join('\n');
  const score = attach(raw);
  assert.deepEqual(
    preset(score).blocks.map((b) => b.key),
    keys
  );
  assert.ok(!score.includes('</script>'));
  assert.deepEqual(exportBytes(score), Buffer.from(raw));
});

test('typed source and native errors report real score offsets and preserve the running plan', async () => {
  const e = await engine();
  const score = attach();
  const good = e.compile(score);
  assert.ok(good.ok);
  for (const [find, replace, expected, mark] of [
    [
      'feedback.decay : Milk.Decay',
      'feedback.decay : Milk.Alpha',
      /expects Milk.Decay/,
      'Milk.Alpha',
    ],
    ['Milk.Decay = 0.974000', 'Milk.Decay = 1.2', /Maximum/, '1.2'],
    ['texture.wrap : Milk.WrapMode = 1', 'texture.wrap : Milk.WrapMode = 2', /0 or 1/, '2'],
    ['transform.zoom : Milk.Zoom = 1.003', 'transform.zoom : Milk.Zoom = 0', /Zero/, '0'],
    [
      'shapes[0].sides : Milk.SideCount = 6',
      'shapes[0].sides : Milk.SideCount = 4.5',
      /whole/,
      '4.5',
    ],
    ['waves[0].samples', 'waves[4].samples', /Unknown Milk/, 'waves[4]'],
    [
      'feedback.decay :',
      'feedback.decay : Milk.Decay = 0.5\n    feedback.decay :',
      /Duplicate/,
      'feedback.decay',
    ],
    ['0.974000', 'eval(2)', /literal/, 'eval'],
    ['0.974000', '1e40', /finite/, '1e40'],
    ['source backdrop', 'source song', /Duplicate binding/, '  source song'],
    ['into: sparks', 'into: missing', /Entity/, 'missing'],
    ['0.75beat', '0.75ms', /beat/, 'ms'],
  ]) {
    const bad = score.replace(find, replace);
    const error = e.compile(bad);
    assert.equal(error.ok, false, replace);
    assert.match(error.message, expected, replace);
    assert.ok(
      bad.slice(error.offset).startsWith(mark),
      replace + ' · ' + bad.slice(error.offset, error.offset + 20)
    );
    assert.equal(error.line, bad.slice(0, error.offset).split('\n').length);
    assert.equal(e.current, good);
  }
});

test('independent source and score budgets, BOM, archive validation and fresh replacement', async () => {
  assert.throws(() => attach('oops'), /preset00/);
  assert.throws(() => attach('[preset00]\0'), /NUL/);
  assert.throws(() => attach(new Uint8Array(262145)), /256 KiB/);
  const raw = '[preset00]\n//'.padEnd(262144, 'x');
  const score = attach(raw);
  assert.deepEqual(exportBytes(score), Buffer.from(raw));
  const e = await engine();
  assert.ok(e.compile(score).ok);
  assert.match(e.compile(score + '#'.repeat(17000)).message, /16 KiB/);
  assert.match(e.compile(score + '#'.repeat(180000)).message, /512 KiB/);
  assert.throws(() => preset(score.replace('base64("', 'base64("?')), /Milk.Source/);
  const smaller = attach(input, 'New.milk', score);
  assert.deepEqual(exportBytes(smaller), input);
  assert.equal(milk.readScore(smaller).code, template);
  assert.throws(
    () =>
      preset(
        attachBody(
          '    motion.enabled : Milk.Flag = 1\n    original : Milk.Source = base64("W3ByZXNldDAwXQ==")\n    original : Milk.Source = base64("W3ByZXNldDAwXQ==")'
        )
      ),
    /Duplicate/
  );
});
