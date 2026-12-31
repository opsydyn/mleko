import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../../src/engine.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const wasm = read('dist/mleko.wasm');
const data = JSON.parse(read('assets/track.json'));
const lacquer = read('Lacquer.mleko').toString();
const swarm = read('Swarm.mleko').toString();
const ice = read('Ice.mleko').toString();
const draft = read('tests/stage/first-draft.mleko').toString();
const close = (x, y, tol = 1e-10) => assert.ok(Math.abs(x - y) < tol, x + ' does not match ' + y);

async function instrument(source = lacquer) {
  const engine = await makeEngine(wasm, data);
  const plan = engine.compile(source);
  assert.ok(plan.ok, plan.message);
  return engine;
}

test('one freestanding Blood module drives both score kinds and the stage workers', async () => {
  const engine = await instrument();
  const mod = engine.module;
  assert.ok(mod instanceof WebAssembly.Module);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  const symbols = WebAssembly.Module.exports(mod).map((s) => s.name);
  for (const name of [
    'memory',
    'blood_alloc',
    'mleko_compile',
    'mleko_weave',
    'mleko_weave_measure',
    'mleko_pluck',
    'mleko_frame',
    'mleko_layout',
    'mleko_mesh',
    'mleko_analyse',
    'mleko_dance',
    'mleko_swarm',
    'mleko_equations',
    'mleko_shape_instances',
    'mleko_shader_textures',
    'mleko_milk_audio',
    'mleko_milk_warp',
    'mleko_milk_blur',
    'mleko_shader',
  ])
    assert.ok(symbols.includes(name), name);
  assert.equal(engine.current.kind, 'stage');
  assert.equal(engine.compile(read('Taffeta.mleko').toString()).kind, 'weave');
  assert.equal(engine.compile(ice).kind, 'stage');
  assert.equal(engine.module, mod);
  const worker = new WebAssembly.Instance(structuredClone(mod));
  assert.equal(typeof worker.exports.mleko_milk_warp, 'function');
});

test('the first proposed score still runs and local names can change', async () => {
  const e = await instrument();
  const original = e.current;
  assert.equal(original.rows, 108);
  assert.equal(original.accent, '#ff5500');
  assert.deepEqual(e.compile(draft), original);
  const edited = lacquer
    .replace(/\bring\b/g, 'foil')
    .replace(/\bn\b/g, 'n1')
    .replace('"Lacquer"', '"Écho 🎧"')
    .replace('on notes', '# a comment\non notes');
  assert.deepEqual(e.compile(edited), { ...original, title: 'Écho 🎧' });
});

test('type, unit and bound errors preserve the last working patch and return a source location', async () => {
  const e = await instrument(ice);
  const original = e.current;
  const before = e.pluck(0, 0);
  const cases = [
    [lacquer.replace('ring.press', 'song.press'), /Expected Surface, found Track/],
    [lacquer.replace('ring.press', 'missing.press'), /Unknown name/],
    [lacquer.replace('show(ring,', 'show(clip,'), /Unknown name/],
    [lacquer.replace('dance(ring,', 'dance(song,'), /Expected Surface, found Track/],
    [lacquer.replace('cast: 3', 'cast: 2'), /1 or 3 dancers/],
    [lacquer.replace('feedback: 0.78', 'feedback: 1.0'), /between/],
    [lacquer.replace('phrase: 8beat', 'phrase: 0beat'), /between/],
    [lacquer.replace('phrase: 8beat', 'phrase: 5.2beat'), /whole number/],
    [lacquer.replace('phrase: 8beat', 'phrase: 8ms'), /Expected `beat`/],
    [lacquer.replace(/dance\(ring.*\)/, '$& $&'), /Duplicate dance/],
    [lacquer.replace('on notes', 'on arc'), /event stream/],
    [lacquer.replace('0.75beat', '0.75ms'), /Expected `beat`/],
    [lacquer.replace('52ms', '53ms'), /between/],
    [lacquer.replace('lines: 108', 'lines: 145'), /between/],
    [lacquer.replace('repeats: 3', 'repeats: 1.5'), /whole number/],
    [lacquer.replace('repeats: 3', 'repeats: 7'), /between/],
    [lacquer.replace('decay: 0.62', 'decay: 0.83'), /between/],
    [lacquer.replace('Night Current"', 'Other"'), /Night Current/],
    [
      lacquer.replace(/(  let dots .*\n)/, (s) => s + s.replace('dots', 'more')),
      /one Memory<Pitch, Mark<Clip>>/,
    ],
    [lacquer.replace('on kick as k', 'on kick as ring'), /Duplicate name/],
    [lacquer.replace(/show\(ring.*\)/, ''), /show/],
    [lacquer + 'extra', /after score/],
    [lacquer.replace('Lacquer"', 'La\0cquer"'), /Unclosed/],
    [lacquer.slice(0, -2), /closing brace/],
    ['#'.repeat(16385), /16 KiB/],
    ['', /score/],
  ];
  for (const [source, expected] of cases) {
    const err = e.compile(source);
    assert.equal(err.ok, false, String(expected));
    assert.match(err.message, expected);
    assert.ok(err.line >= 1 && err.column >= 1 && err.offset <= source.length);
    assert.equal(e.current, original);
    assert.deepEqual(e.pluck(0, 0), before);
  }
  const bad = lacquer.replace('0.75beat', '0.75ms');
  const err = e.compile(bad);
  assert.equal(err.offset, bad.indexOf('0.75ms') + 4);
  assert.equal(bad.split('\n')[err.line - 1].slice(err.column - 1, err.column + 1), 'ms');
});

test('repeated editing and an exact 16 KiB score keep memory views usable', async () => {
  const e = await instrument();
  const bytes = Buffer.byteLength(lacquer);
  assert.equal(e.compile(lacquer + '#'.repeat(16384 - bytes)).ok, true);
  for (let i = 0; i < 200; i++) {
    assert.ok(e.compile(i % 2 ? lacquer : ice).ok);
    assert.equal(e.pluck(0, 0).length, i % 2 ? 4 : 6);
    assert.equal(e.frame(0)[0], 1);
  }
});

test('all 95 Arc notes rebind to the correct bounded slice and wrap deterministically on seek', async () => {
  const e = await instrument();
  const bankFrames = read('assets/notes.pcm').length / 2;
  assert.equal(data.sr, 48000);
  assert.equal(data.events.length, 95);
  for (const [i, [at, key, offset, available, , gate]] of data.events.entries()) {
    const tap = e.pluck(key, at)[0];
    assert.equal(tap.offset, offset);
    assert.equal(tap.size, Math.min(available, gate + 2496));
    assert.ok(at + tap.size <= (data.events[i + 1]?.[0] ?? data.frames));
    assert.ok(tap.offset + tap.size <= bankFrames);
    assert.equal(e.frame(at)[19], key);
    assert.equal(e.frame(at)[key], 1);
  }
  for (let key = 0; key < 9; key++) {
    const hits = data.events.filter((row) => row[1] === key);
    const first = hits[0][0];
    const previous = first === 0 ? data.frames - 1 : first - 1;
    assert.equal(e.pluck(key, previous)[0].offset, hits.at(-1)[2]);
  }
  assert.deepEqual(e.pluck(9, 0), []);
});

test('the same return events drive clip timing, pan and ripple energy', async () => {
  const e = await instrument();
  const taps = e.pluck(0, 0);
  assert.equal(taps.length, 4);
  assert.deepEqual(
    taps.map((x) => x.pan),
    [0, -0.88, 0.88, -0.88]
  );
  for (const [j, tap] of taps.entries()) {
    close(tap.delay, (j * 0.75 * 60) / 134);
    close(tap.gain, 0.62 ** j);
    assert.equal(tap.energy, tap.gain);
    assert.equal(tap.size, 10824);
  }
  assert.equal(e.pluck(0, 0, 0).length, 1);
  assert.equal(e.compile(ice).ok, true);
  const cold = e.pluck(0, 0);
  assert.equal(cold.length, 6);
  assert.equal(cold[0].size, 9144);
  assert.equal(cold[1].pan, 0.88);
  close(cold[1].delay, (0.5 * 60) / 134);
  close(cold.at(-1).gain, 0.74 ** 5);
});

test('the score may route sound and motion independently', async () => {
  const e = await instrument(
    lacquer.replace(/^ *send\(.*$/m, '').replace('energy: t.level', 'energy: t.level * 0.5')
  );
  assert.equal(e.pluck(0, 0)[0].gain, 0);
  assert.equal(e.pluck(0, 0)[0].energy, 0.5);
  assert.ok(
    e.compile(
      lacquer.replace(/^ *ring.ripple\(.*$/m, '').replace('gain: t.level', 'gain: t.level * 0.25')
    ).ok
  );
  assert.equal(e.pluck(0, 0)[0].gain, 0.25);
  assert.equal(e.pluck(0, 0)[0].energy, 0);
});

test('kick velocity and live pin forces deform a finite, closed groove mesh', async () => {
  const e = await instrument();
  const cols = 64,
    rows = e.current.rows;
  const frame = e.frame(0);
  assert.equal(frame[18], 0);
  frame[21] = 0.41;
  frame[23] = 0.5;
  const length = (rows + 1) * (cols + 1) * 2;
  const xy = e.mesh(cols).slice(0, length);
  assert.ok(xy.every(Number.isFinite));
  close(xy[0], xy[cols * 2]);
  close(xy[1], xy[cols * 2 + 1]);
  assert.equal(e.pins.length, 18);
  assert.ok(e.pins.every(Number.isFinite));
  const pin = e.pins[1];
  frame[9] += 0.4;
  const raised = e.mesh(cols);
  const row = Math.round((rows * (0.84 - 0.238)) / 0.762);
  const col = Math.round(cols * (0.0556 + 0.016));
  const y = 2 * (row * (cols + 1) + col) + 1;
  close(e.pins[1] - pin, 0.18 * (raised[y] - xy[y]), 1e-6);
  assert.ok(raised.some((value, i) => Math.abs(value - xy[i]) > 0.1));
  const [kick, velocity] = data.kicks[0];
  const hit = e.frame(kick);
  close(hit[18], velocity / 127);
  assert.ok(e.mesh(cols).some((value, i) => value !== xy[i]));
  assert.ok(e.compile(ice).ok);
  close(e.frame(kick)[18], velocity / 254);
  assert.throws(() => e.mesh(641), /dimensions/);
  assert.ok(e.compile(lacquer.replace('lines: 108', 'lines: 144')).ok);
  assert.ok(e.mesh(640).every(Number.isFinite));
});

// Stream only 10 ms at a time through the same ABI as the browser.
function stream(e, left, right = left, from = 0, to = left.length, hold = false) {
  for (let at = from; at < to; at += 480) {
    const end = Math.min(to, at + 480);
    e.analyse(left.subarray(at, end), right.subarray(at, end), at, hold);
  }
  return e.listening;
}
function pulses(bpm, secs = 10) {
  const x = new Float32Array(secs * 48000);
  for (let i = 0; i < x.length; i++) {
    const t = (i / 48000) % (60 / bpm);
    x[i] = 0.75 * Math.sin(t * 345) * Math.exp(-t * 41);
  }
  return x;
}

test('live tempo, variable gate and the nine-slot circular bank come from Blood', async () => {
  const e = await instrument();
  for (const bpm of [75, 90, 100, 120, 128, 134, 155, 174, 186]) {
    const x = pulses(bpm);
    e.beginInput(x.length);
    assert.deepEqual(e.pluck(0, 0), []);
    assert.ok(e.frame(0).every(Number.isFinite));
    const s = stream(e, x);
    assert.ok(Math.abs(s[0] - bpm) < 0.5, 'got ' + s[0] + ' for ' + bpm);
    assert.ok(s[1] > 0.5);
    assert.equal(s[4], Math.ceil((10 * bpm) / 60));
    assert.equal(s[5], (s[4] - 1) % 9);
    for (let k = 0; k < 9; k++) {
      const [tap, echo] = e.pluck(k, x.length - 1);
      assert.equal(tap.offset, e.slots[k * 6]);
      assert.ok(tap.size > 0 && tap.offset + tap.size <= x.length);
      close(echo.delay, 45 / s[0]);
    }
  }
  e.beginInput(0);
  assert.equal(e.pluck(0, 0)[0].size, 10824);
});
test('anti-phase stereo is audible to the detector, Hold keeps cuts while pulses continue', async () => {
  const e = await instrument();
  const x = pulses(120),
    r = x.map((n) => -n);
  e.beginInput(x.length);
  stream(e, x, r, 0, 48000 * 5);
  const old = e.slots.slice(),
    pulseCount = e.listening[3];
  assert.equal(pulseCount, 10);
  stream(e, x, r, 48000 * 5, 48000 * 8, true);
  assert.deepEqual(old, e.slots);
  assert.equal(e.listening[3], pulseCount + 6);
  e.beginInput(x.length, true);
  assert.deepEqual(old, e.slots);
  stream(e, x, r, 48000 * 8);
  assert.notDeepEqual(old, e.slots);
  e.beginInput(x.length);
  assert.ok(e.slots.every((n) => n === 0));
  assert.equal(e.listening[0], 0);
});
test('silence creates no events, sustained audio gets cuts without claiming a beat', async () => {
  const e = await instrument();
  const x = new Float32Array(48000 * 7 + 137);
  e.beginInput(x.length);
  const silent = stream(e, x);
  assert.equal(silent[0] + silent[3] + silent[4], 0);
  for (let i = 0; i < x.length; i++) x[i] = 0.32 * Math.sin((i * Math.PI * 440) / 24000);
  e.beginInput(x.length);
  const tone = stream(e, x);
  assert.equal(tone[0], 0);
  assert.ok(tone[4] >= 6 && tone[4] <= 9);
  assert.ok(e.pluck(0, 0)[0].size > 0);
  e.beginInput(37);
  stream(e, x.subarray(0, 37));
  assert.equal(e.pluck(0, 0)[0].size, 37);
  assert.throws(() => e.analyse(x, x, 0), /hop/);
});

test('scores control live slice duration, detection sensitivity and object changes', async () => {
  const e = await instrument();
  const x = pulses(120, 4);
  e.beginInput(x.length);
  stream(e, x);
  assert.equal(e.current.object, 0);
  assert.equal(e.current.shatter, 8);
  assert.equal(e.pluck(0, x.length - 1)[0].size, 15696);
  const p = e.compile(ice);
  assert.equal(p.sensitivity, 1.2);
  assert.equal(p.shatter, 12);
  assert.equal(p.object, 1);
  e.beginInput(x.length);
  stream(e, x);
  assert.equal(e.pluck(0, x.length - 1)[0].size, 9816);
  for (const [a, b] of [
    ['length: 0.55beat', 'length: 0.55ms'],
    ['sensitivity: 1.0', 'sensitivity: 3'],
    ['object: skull', 'object: ghost'],
    ['shatter: 8beat', 'shatter: 2.5beat'],
  ]) {
    assert.equal(e.compile(lacquer.replace(a, b)).ok, false);
    assert.equal(e.current, p);
  }
  const manual = e.compile(
    lacquer.replace('object: skull', 'object: heart').replace('shatter: 8beat', 'shatter: 0beat')
  );
  assert.equal(manual.object, 2);
  assert.equal(manual.shatter, 0);
});

test('irregular attacks fill the pads without producing a sustained false tempo', async () => {
  const e = await instrument();
  const x = new Float32Array(20 * 48000);
  let seed = 1;
  for (let i = 0; i < x.length; ) {
    for (let j = 0; j < 3200 && i + j < x.length; j++)
      x[i + j] = Math.sin(j * 0.009) * Math.exp(-j * 0.0009) * 0.8;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    i += Math.round(7500 + (seed / 4294967296) * 26000);
  }
  e.beginInput(x.length);
  const s = stream(e, x);
  assert.ok(s[4] > 9);
  assert.equal(s[0], 0);
});

test('dance surface, phrase timing and feedback compile into the same Blood plan', async () => {
  const e = await instrument();
  const values = () => [e.current.cast, e.current.feedback, e.current.phrase];
  assert.deepEqual(values(), [3, 0.78, 8]);
  const original = e.pluck(4, 100);
  e.compile(
    lacquer.replace(
      'cast: 3, feedback: 0.78, phrase: 8beat',
      'cast: 1, feedback: 0, phrase: 32beat'
    )
  );
  assert.deepEqual(values(), [1, 0, 32]);
  assert.deepEqual(e.pluck(4, 100), original);
  e.compile(ice);
  assert.deepEqual(values(), [1, 0.92, 12]);
});

test('Blood poses loop continuously, land on a foot and respond to audio and pad energy', async () => {
  const e = await instrument();
  const moves = new Set();
  for (let mode = 0; mode < 4; mode++) {
    const pose = e.dance(-0.125, mode).slice();
    assert.equal(pose.length, 36);
    assert.deepEqual(e.dance(7.875, mode), pose);
    assert.notDeepEqual(e.dance(7.875, mode, 1), pose);
    assert.notDeepEqual(e.dance(7.875, mode, 0, 1), pose);
    assert.notDeepEqual(e.dance(7.875, mode, 0, 0, 1), pose);
    moves.add(JSON.stringify(pose));
    for (let i = 0; i < 256; i++) {
      const values = e.dance(i / 32, mode, 0.7, 0.4, 0.5);
      assert.ok(values.every(Number.isFinite));
      close(Math.min(values[13], values[25]), 0.188);
    }
  }
  assert.equal(moves.size, 4);
  assert.throws(() => e.dance(0, 4), /Invalid pose/);
});

test('named entities can populate any surface and appear repeatedly in any order', async () => {
  const e = await instrument(swarm);
  const x = e.current.swarm;
  assert.deepEqual(
    x.forms.map((f) => [f.shape, f.actor, f.ink, f.motion, f.count]),
    [
      [0, 0, '#ffc448', 0, 1280],
      [1, 1, '#7adffc', 1.25, 720],
      [2, 2, '#ff659c', 0.6, 980],
    ]
  );
  assert.equal(e.swarm(6).phase, 0);
  assert.equal(e.swarm(7).phase, 0.5);
  close(e.swarm(7).flight, 1);
  assert.equal(e.swarm(8).source, x.forms[1]);
  assert.equal(e.swarm(24).source, x.forms[0]);
  const edited = swarm
    .replace('skull, from: crew', 'torus, from: silk')
    .replace('heart, from: glass', 'helix, from: silk')
    .replace('[mask, disco, ruby]', '[ruby, mask, ruby, disco]')
    .replaceAll('silk', 'forest')
    .replace('every: 8beat', 'every: 0beat');
  const next = e.compile(edited);
  assert.ok(next.ok, next.message);
  assert.deepEqual(
    next.swarm.forms.map((f) => [f.shape, f.actor]),
    [
      [4, 1],
      [3, 1],
      [4, 1],
      [1, 1],
    ]
  );
  assert.equal(e.swarm(640).index, 0);
  assert.equal(e.swarm(640, 3, 0.375).phase, 0.375);
  assert.equal(e.swarm(640, 3, 0.375).next, 0);
  assert.equal(e.compile(lacquer).swarm, null);
  assert.equal(e.swarm(1), null);
});

test('composite type checks reject invalid edits and preserve active forms, audio and clock', async () => {
  const e = await instrument(swarm);
  const before = e.current,
    original = e.swarm(14.5),
    audio = e.pluck(0, 0);
  for (const [old, bad, match] of [
    ['from: crew', 'from: song', /Expected Entity, found Track/],
    ['from: crew', 'from: unknown', /Unknown name/],
    ['from: silk', 'from: mask', /Expected Entity, found Composite/],
    ['[mask, disco, ruby]', '[crew]', /Expected Composite, found Entity/],
    ['[mask, disco, ruby]', '[]', /at least one/],
    ['[mask, disco, ruby]', '[mask,mask,mask,mask,mask,mask,mask,mask,mask]', /at most 8/],
    ['swarm(ring', 'swarm(silk', /Expected Surface/],
    ['move: lock', 'move: slide', /Choose lock/],
    ['flutter: 1.25', 'move: lock', /flutter/],
    ['count: 980', 'count: 2049', /between/],
    ['count: 720', 'count: 47', /between/],
    ['count: 720', 'count: 72.5', /whole number/],
    ['every: 8beat', 'every: 8ms', /beat/],
    ['scatter: 2beat', 'scatter: 8beat', /shorter/],
    ['assemble(skull', 'assemble(wolf', /Choose skull/],
    ['robot(ink', 'unknown(ink', /Choose robot/],
    ['let silk', 'let crew', /Duplicate name/],
    [
      '  on kick',
      '  swarm(ring, forms: [mask], every: 0beat, scatter: 1beat)\n  on kick',
      /Duplicate swarm/,
    ],
  ]) {
    const err = e.compile(swarm.replace(old, bad));
    assert.equal(err.ok, false, bad);
    assert.ok(err.line > 1 && err.column > 0, bad);
    assert.match(err.message, match);
    assert.equal(e.current, before);
    assert.deepEqual(e.swarm(14.5), original);
    assert.deepEqual(e.pluck(0, 0), audio);
  }
});
