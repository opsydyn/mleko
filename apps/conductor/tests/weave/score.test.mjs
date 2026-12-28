import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, engine, score as source, wasm } from './engine.mjs';

const command = 'discover(pearls, beats: 1, transients: 1, width: 1)';
const legacy = source.replace(command, '');
const insert = (statement, base = source) => base.replace('on pluck', statement + '\n  on pluck');
const place = (key, at) => `place(pearls, key: ${key}, at: ${at}samples)`;

function rejects(text, match) {
  const err = compile(text);
  assert.equal(err.ok, false, 'Unexpected success for ' + text?.slice?.(0, 130));
  assert.match(err.message, match);
  assert.ok(err.line >= 1 && err.column >= 1 && err.offset >= 0);
  return err;
}

test('Taffeta compiles in Blood to a complete, stable typed plan', () => {
  const at = source.indexOf('on pluck');
  const result = compile(source);
  assert.deepEqual(result, {
    ok: true,
    title: 'Taffeta',
    threads: 92,
    material: 'iridescent',
    width: 'sideEnergy',
    fold: 'midEnergy',
    length: 2,
    fade: 5,
    mode: 'stereo',
    loop: true,
    hold: 'mono',
    ramp: 12,
    positions: Array(9).fill(null),
    placementStart: at,
    placementEnd: at,
    memory: 'pearls',
    discovery: { beats: 1, transients: 1, width: 1 },
    discoveryStart: source.indexOf(command),
    discoveryEnd: source.indexOf(command) + command.length,
  });
  assert.equal(compile(source.replace('Taffeta', 'Changed')).title, 'Changed');
  assert.equal(result.title, 'Taffeta');
  assert.deepEqual(compile(source), result);
});

test('names, units, material, fields and playback settings really lower to plan values', () => {
  const changed = source
    .replace('Taffeta', '白絹 🪡')
    .replaceAll('pearls', 'pearlescent')
    .replaceAll('song', 'tape')
    .replaceAll('silk', 'dress')
    .replaceAll('field', 'sound')
    .replace('threads: 92', 'threads: 144')
    .replace('iridescent', 'ice')
    .replace('sideEnergy', 'level')
    .replace('midEnergy', 'sideEnergy')
    .replace('length: 2s', 'length: 50ms')
    .replace('fade: 5ms', 'fade: 0s')
    .replace('ramp: 12ms', 'ramp: 0.1s')
    .replace('loop: true', 'loop: false')
    .replace('mode: stereo', 'mode: side')
    .replace('mode: mono', 'mode: stereo');
  const at = changed.indexOf('on pluck');
  assert.deepEqual(compile(changed), {
    ok: true,
    title: '白絹 🪡',
    threads: 144,
    material: 'ice',
    width: 'level',
    fold: 'sideEnergy',
    length: 0.05,
    fade: 0,
    mode: 'side',
    loop: false,
    hold: 'stereo',
    ramp: 100,
    positions: Array(9).fill(null),
    placementStart: at,
    placementEnd: at,
    memory: 'pearlescent',
    discovery: { beats: 1, transients: 1, width: 1 },
    discoveryStart: changed.indexOf('discover('),
    discoveryEnd: changed.indexOf(')', changed.indexOf('discover(')) + 1,
  });
  const upper = compile(
    changed
      .replace('144', '24')
      .replace('ice', 'ember')
      .replace('50ms', '10s')
      .replace('fade: 0s', 'fade: 0.05s')
      .replace('ramp: 0.1s', 'ramp: 1ms')
  );
  assert.equal(upper.length, 10);
  assert.equal(upper.threads, 24);
  assert.equal(upper.fade, 50);
  assert.equal(upper.ramp, 1);
  assert.equal(upper.material, 'ember');
});

test('type checks references, declarations, motion and actions', () => {
  for (const [needle, bad, message] of [
    ['analyse(song)', 'analyse(silk)', /Unknown name/],
    ['monitor(pearls', 'monitor(field', /Expected Memory<Passage>, found StereoField/],
    ['remember(song', 'remember(field', /Expected Track, found StereoField/],
    ['bind silk.width', 'bind song.width', /Expected Fabric, found Track/],
    ['let field', 'let song', /Duplicate name/],
    ['let field', 'source copy : Track = local() let field', /Only one Track/],
    ['Memory<Passage>', 'Memory<Clip>', /Passage/],
    ['let field : StereoField', 'let field : Gain', /Unknown or misplaced type `Gain`/],
    ['silk.fold', 'silk.width', /already bound/],
    ['silk.fold', 'silk.warp', /Fabric.width/],
    ['field.sideEnergy', 'song.sideEnergy', /Expected StereoField, found Track/],
    ['field.midEnergy', 'field.peakDb', /sideEnergy/],
    ['on hold', 'on pluck', /Duplicate event/],
    ['on pluck', 'on wave', /Unknown name `wave`/],
    ['on pluck(pearls)', 'on pluck(silk)', /Expected Memory/],
    ['keys: 9', 'keys: 8', /exactly 9/],
    ['iridescent', 'moon', /iridescent/],
    ['loop: true', 'loop: 1', /true or false/],
    ['mode: mono', 'mode: left', /stereo, mono or side/],
    ['threads: 92', 'threads: 92.5', /whole number/],
    ['threads: 92', 'threads: 145', /between/],
    ['threads: 92', 'threads: 23', /between/],
    ['length: 2s', 'length: 49ms', /Duration/],
    ['length: 2s', 'length: 10.1s', /Duration/],
    ['length: 2s', 'length: 2Hz', /time unit/],
    ['fade: 5ms', 'fade: 51ms', /Duration/],
    ['ramp: 12ms', 'ramp: 0ms', /Duration/],
    ['ramp: 12ms', 'ramp: 101ms', /Duration/],
  ])
    rejects(source.replace(needle, bad), message);
  rejects(source.replace('bind silk.fold <- field.midEnergy', ''), /Bind both/);
  rejects(source.slice(0, source.indexOf('on hold')) + '}', /both pluck/);
  rejects(source + 'send()', /Unexpected text/);
  rejects('score "" {}', /quoted title/);
});

test('placements are optional, contiguous and indexed by one-based pearl keys', () => {
  const block = Array.from({ length: 9 }, (_, i) =>
    place(i + 1, i === 8 ? 4294967295 : i * 31)
  ).join('\r\n  ');
  const text = '\ufeff# 🧶\r\n' + insert(block).replaceAll('pearls', 'bank');
  const plan = compile(text);
  assert.equal(plan.memory, 'bank');
  assert.deepEqual(plan.positions, [0, 31, 62, 93, 124, 155, 186, 217, 4294967295]);
  assert.equal(
    text.slice(plan.placementStart, plan.placementEnd),
    block.replaceAll('pearls', 'bank')
  );
  const next =
    text.slice(0, plan.placementStart) +
    place(2, 42).replace('pearls', 'bank') +
    text.slice(plan.placementEnd);
  assert.deepEqual(compile(next).positions, [null, 42, null, null, null, null, null, null, null]);
  for (const [bad, match] of [
    [place(1, 1) + ' ' + place(1, 2), /already has a placement/],
    [place(0, 7), /between/],
    [place(10, 8), /between/],
    [place(1, 1.1), /whole/],
    [place(1, 4294967296), /between/],
    [place(1, '-9'), /non-negative/],
    [place(3, 77).replace('samples', 'ms'), /samples/],
    [place(1, 3).replace('pearls', 'field'), /Memory<Passage>/],
  ])
    rejects(insert(bad), match);
  rejects(source.replace('on hold', place(3, 2) + ' on hold'), /Group placements/);
  assert.deepEqual(compile(source).positions, Array(9).fill(null));
});

test('UTF-8 byte errors map to JS offsets even after a BOM, comments and non-BMP text', () => {
  const text = '\ufeff# 🧶\r\n' + source.replace('Taffeta', '🪡 錦').replace('midEnergy', 'bogus');
  const err = rejects(text, /midEnergy/);
  const at = text.indexOf('bogus');
  assert.equal(err.offset, at);
  const lines = text.slice(0, at).split('\n');
  assert.equal(err.line, lines.length);
  assert.equal(err.column, lines.at(-1).length + 1);
  const tail = rejects(source + '🪡', /ASCII/);
  assert.equal(tail.offset, source.length);
  rejects(source.replace('5ms', '5.ms'), /digit/);
  rejects(source.replace('5ms', '12345678901ms'), /10 characters/);
  rejects(source.replace('Taffeta', 'x'.repeat(79)), /80 bytes/);
  rejects('# ' + '🪡'.repeat(4096), /16 KiB/);
  rejects('score "unfinished', /Unclosed/);
  rejects(undefined, /score text/);
});

test('Wasm ABI rejects malformed bytes and never commits a partial plan', () => {
  const n = 96;
  const bytes = new TextEncoder().encode(source);
  const a = wasm.blood_alloc(bytes.length, 16);
  const b = wasm.blood_alloc(n * 8, 16);
  const t = wasm.blood_alloc(512, 16);
  const raw = (input, size = n, text = 512) => {
    new Uint8Array(wasm.memory.buffer, a, input.length).set(input);
    return wasm.mleko_compile(a, input.length, b, size, t, text);
  };
  const output = () => new Float64Array(wasm.memory.buffer, b, n);
  assert.equal(raw(bytes), 0);
  assert.deepEqual([...output().slice(0, 4)], [3, 2, 4, 67]);
  assert.ok(
    output()
      .slice(4, 67)
      .every((v) => v === 0)
  );
  assert.deepEqual([...output().slice(67, 69)], [2, 92]);
  output().fill(42);
  assert.notEqual(raw([0xc3, 0x28]), 0);
  for (const size of [24, 29, 63, n - 1]) assert.notEqual(raw(bytes, size), 0);
  assert.notEqual(raw(bytes, n, 0), 0);
  assert.deepEqual([...output()], Array(n).fill(42));
  assert.equal(compile(source).ok, true);
});

test('legacy even spacing and editable discovery offsets survive comments and renamed banks', () => {
  const prefix = '\ufeff# 🧶 discover(old)\r\n';
  const manual = place(5, 173);
  const old = prefix + insert(manual, legacy).replaceAll('pearls', 'gems');
  for (const code of [legacy, old]) {
    const plan = compile(code);
    assert.equal(plan.discovery, null);
    assert.equal(plan.discoveryStart, plan.placementStart);
    assert.equal(plan.discoveryEnd, plan.discoveryStart);
    const call = 'discover(' + plan.memory + ', beats: 0, # 🥁\r\n transients: 0.125, width: 4)';
    const edited = code.slice(0, plan.discoveryStart) + call + ' ' + code.slice(plan.discoveryEnd);
    const result = compile(edited);
    assert.deepEqual(result.discovery, { beats: 0, transients: 0.125, width: 4 });
    assert.equal(edited.slice(result.discoveryStart, result.discoveryEnd), call);
    assert.deepEqual(result.positions, plan.positions);
    assert.deepEqual(
      compile(edited.slice(0, result.discoveryStart) + edited.slice(result.discoveryEnd + 1)),
      plan
    );
  }
  assert.deepEqual(
    compile(source.replaceAll(': 1, transients: 1, width: 1', ': 0, transients: 0, width: 0'))
      .discovery,
    { beats: 0, transients: 0, width: 0 }
  );
  assert.equal(compile(source).discovery.beats, 1);
});

test('discovery validates bank type, order and dimensionless bounded weights', () => {
  for (const [needle, bad, match] of [
    ['discover(pearls', 'discover(field', /Expected Memory<Passage>, found StereoField/],
    ['discover(pearls', 'discover(missing', /Unknown name/],
    ['beats: 1', 'beats: -1', /non-negative/],
    ['transients: 1', 'transients: 4.01', /between/],
    ['width: 1', 'width: 5', /between/],
    ['width: 1', 'width: 1ms', /Expected/],
    ['beats: 1', 'tempo: 1', /beats/],
    ['transients: 1, ', '', /transients/],
    [command, command + ' ' + command, /Duplicate discover/],
    [command, place(3, 123) + ' ' + command, /before place/],
  ])
    rejects(source.replace(needle, bad), match);
  rejects(legacy.replace('let pearls', command + ' let pearls'), /Unknown name/);
  rejects(legacy.replace('on hold', command + ' on hold'), /before place/);
});

test('a preview or rejected edit keeps the last committed Weave plan', () => {
  const active = engine.compile(source);
  assert.equal(active.kind, 'weave');
  const preview = engine.check(source.replace('threads: 92', 'threads: 128'));
  assert.equal(preview.weave.threads, 128);
  assert.equal(engine.current, active);
  const bad = source.replace('keys: 9', 'keys: 3');
  const error = engine.check(bad);
  assert.equal(error.ok, false);
  assert.deepEqual(engine.compile(bad), error);
  assert.equal(engine.current, active);
  assert.equal(active.weave.threads, 92);
});
