import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalysis } from '../../weave/src/analysis.mjs';
import { createBank } from '../../weave/src/bank.mjs';
import { createDiscovery } from '../../weave/src/discovery.mjs';
import { createFeatures } from '../../weave/src/features.mjs';
import { compile, engine, read, score, wasm } from './engine.mjs';

const analysis = createAnalysis(wasm);
const discovery = createDiscovery(wasm, createFeatures(wasm));
const bank = createBank(analysis, discovery);
const plan = compile(score);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b);

// Numeric samples for direct stereo verification. Nothing is rendered as audio.
function channels(frames, rate = 48000) {
  return { frames, rate, left: new Float32Array(frames), right: new Float32Array(frames) };
}

test('Weave and Stage use the same event frames, manual pins and discovery choices', async () => {
  const song = channels(19 * 44100, 44100);
  song.left.fill(0.25);
  song.right.fill(0.25);
  const hop = Math.round(song.rate / 200);
  song.right.fill(-0.25, 1200 * hop, 2400 * hop);
  song.discovery = await discovery.scan(song);
  const widthPlan = compile(bank.configure(score, plan, { beats: 0, transients: 0, width: 1 }));
  const items = bank.prepare(song, widthPlan);
  const { points } = bank.signals(song, items);
  assert.equal(points.length, 9);
  assert.ok(Object.isFrozen(points) && points.every(Object.isFrozen));
  assert.deepEqual(
    points.filter((p) => p.kind === 'widen' || p.kind === 'narrow').map((p) => p.time),
    [(1200 * hop) / song.rate, (2400 * hop) / song.rate]
  );
  for (const [i, p] of points.entries()) {
    const item = items[i];
    assert.equal(p.key, i + 1);
    assert.equal(p.start, item.at / song.rate);
    assert.equal(p.length, item.length / song.rate);
    assert.equal(p.time, (item.reason.event ?? item.at) / song.rate);
    assert.equal(p.kind, item.reason.kind);
  }
  const pinned = bank.place(score, plan, 2, 2718);
  const focus = compile(
    bank.configure(pinned, compile(pinned), { beats: 1, transients: 0, width: 0 })
  );
  const updated = bank.prepare(song, focus, items);
  const revised = bank.signals(song, updated);
  assert.equal(revised.points[2].time, 2718 / song.rate);
  assert.equal(revised.points[2].kind, 'manual');
  assert.equal(revised.points[2].start, revised.points[2].time);
  assert.notEqual(points[2].time, revised.points[2].time);
  assert.ok(revised.points.every((p) => p.kind !== 'widen' && p.kind !== 'narrow'));
  assert.ok(bank.prepare(song, focus, updated).every((item, i) => item.env === updated[i].env));
  assert.deepEqual(bank.signals(song).points, []);
});

test('Stage samples a centred 80 ms native-rate window with exact Mid and Side fractions', () => {
  for (const rate of [44100, 48000, 96000, 384000]) {
    const song = channels(rate, rate);
    song.left.fill(0.25);
    song.right.fill(0.25);
    song.right.fill(-0.25, rate / 2);
    const { sample } = bank.signals(song);
    assert.deepEqual(sample(0), { midEnergy: 1, sideEnergy: 0, level: 0.25, correlation: 1 });
    assert.equal(sample(-1), sample(0));
    assert.deepEqual(sample(0.5), { midEnergy: 0.5, sideEnergy: 0.5, level: 0.25, correlation: 0 });
    assert.deepEqual(sample(0.52), {
      midEnergy: 0.25,
      sideEnergy: 0.75,
      level: 0.25,
      correlation: -0.5,
    });
    assert.deepEqual(sample(1), { midEnergy: 0, sideEnergy: 1, level: 0.25, correlation: -1 });
    assert.equal(sample(1), sample(1e8));
    const prior = sample(0.46);
    wasm.memory.grow(1);
    assert.equal(sample(0.54).sideEnergy, 1);
    assert.deepEqual(sample(0.46), prior);
    assert.ok(Object.isFrozen(prior));
    assert.throws(() => sample(NaN), /finite/);
  }
});

test('short, silent, single-channel and over-range data have finite bounded controls', () => {
  const song = channels(1);
  const silent = { midEnergy: 0, sideEnergy: 0, level: 0, correlation: 0 };
  assert.deepEqual(bank.signals(song).sample(0), silent);
  song.left[0] = 1;
  const half = bank.signals(song).sample(0);
  assert.deepEqual(half, { midEnergy: 0.5, sideEnergy: 0.5, level: Math.SQRT1_2, correlation: 0 });
  song.left[0] = song.right[0] = 2;
  assert.deepEqual(bank.signals(song).sample(0), {
    midEnergy: 1,
    sideEnergy: 0,
    level: 1,
    correlation: 1,
  });
  song.left[0] = song.right[0] = 0;
  assert.deepEqual(bank.signals(song).sample(0), silent);
});

test('window values match the full Blood passage measurements over arbitrary seeks', () => {
  const rate = 48000,
    song = channels(rate, rate);
  for (let i = 0; i < rate; i++) {
    song.left[i] = (((i * 37) % 109) - 54) / 54;
    song.right[i] = (((i * 23) % 47) - 23) / 23;
  }
  const { sample } = bank.signals(song);
  for (const at of [4411, 13137, 0, 391, rate - 3840, 4411]) {
    const reading = analysis.measure(song.left, song.right, at, 3840);
    const lane = sample((at + 1920) / rate);
    near(lane.correlation, reading.corr);
    near(lane.sideEnergy, reading.ratio);
    near(lane.midEnergy, 1 - reading.ratio);
    near(lane.level, Math.sqrt(reading.power[2] + reading.power[3]));
  }
});

test('a Stage without a fabric reads real stereo changes and pearl times through the Blood VM', async () => {
  const song = channels(19 * 44100, 44100);
  const event = 1200 * Math.round(song.rate / 200);
  song.left.fill(0.25);
  song.right.fill(0.25);
  song.right.fill(-0.25, event, 2 * event);
  song.discovery = await discovery.scan(song);
  const ice = await read('Ice.mleko');
  const program = ice.replace(
    'on kick as k',
    `
    let stereo : StereoField = analyse(song)
    let marks : Memory<Passage> = remember(song, keys: 9, length: 2s, fade: 5ms)
    discover(marks, beats: 0, transients: 0, width: 1)
    place(marks, key: 9, at: 661500samples)
    envelope(marks, release: 1s)
    bind ring.bend <- stereo.sideEnergy
    bind ring.twist <- stereo.correlation
    bind ring.ripple <- marks.widen + marks[9].pulse
    on kick as k`
  );
  const result = engine.compile(program);
  assert.ok(result.ok, result.message);
  assert.equal(result.kind, 'stage');
  assert.equal(result.weave, undefined);
  const { sample, points } = bank.signals(song, bank.prepare(song, result.analysis));
  const frame = (t) => engine.modulate(t, sample(t), points);
  const wide = points.find((p) => p.kind === 'widen');
  assert.equal(wide.time, event / song.rate);
  assert.equal(frame(wide.time).key, wide.key);
  assert.equal(frame(wide.time - 1 / song.rate).ripple, 0);
  assert.equal(frame(wide.time).ripple, 1);
  near(frame(wide.time + 0.5).ripple, 0.5);
  assert.equal(frame(wide.time + 1).ripple, 0);
  const mono = frame(3),
    side = frame(8);
  assert.deepEqual([mono.bend, mono.twist], [0, 1]);
  assert.deepEqual([side.bend, side.twist], [1, -1]);
  const pinned = frame(15);
  assert.deepEqual([pinned.key, pinned.ripple], [9, 1]);
  assert.deepEqual(frame(3), mono);
});
