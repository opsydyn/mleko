import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRefrainDetector } from '../src/repeats.mjs';

const wasm = new WebAssembly.Instance(
  new WebAssembly.Module(readFileSync(new URL('../dist/mleko.wasm', import.meta.url)))
).exports;
wasm.__wasm_call_ctors?.();
const refs = [];
function refresh() {
  for (const r of refs) r.view = new r.Type(wasm.memory.buffer, r.ptr, r.size);
}
function reserve(Type, size) {
  const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16) >>> 0;
  assert(ptr);
  const rec = { ptr, Type, size };
  refs.push(rec);
  refresh();
  return rec;
}
const detect = createRefrainDetector(wasm, reserve, refresh);
const grid = { beatAt: t => t * 2, secondsAt: b => b / 2 };
const config = { span: 8, step: 4, threshold: 0.9 };

// These arrays contain 10 ms feature measurements, not sound samples.
function track(seconds) {
  const channel = () => new Float32Array(Math.round(100 * seconds));
  return { power: channel(), low: channel(), air: channel(), duration: seconds };
}
function stamp(map, start, duration, gain = 1, shape = 31) {
  for (const key of ['power', 'low', 'air']) {
    shape += 33;
    for (let i = 0; i < duration * 100; ++i) {
      const phase = i / (duration * 100);
      map[key][start * 100 + i] = gain * (0.25 + 0.016 * (shape * Math.floor(phase * 32) % 29));
    }
  }
}

test('refrains use the original contour, suppress overlaps and survive WASM memory growth', () => {
  const input = track(24);
  stamp(input, 0, 4);
  stamp(input, 4, 4, 1, 91);
  stamp(input, 8, 4, 0.25);
  stamp(input, 16, 4, 0.5);
  const strict = { ...config, step: 1, threshold: 1 };
  const expected = [
    { from: 0, at: 16, beats: 8, similarity: 1 },
    { from: 0, at: 32, beats: 8, similarity: 1 },
  ];
  assert.deepEqual(detect(input, grid, strict), expected);
  wasm.memory.grow(1);
  assert.deepEqual(detect(input, grid, strict), expected);
  assert.deepEqual(detect({ ...input, duration: 19.99 }, grid, strict), expected.slice(0, 1));
  assert.deepEqual(detect(track(24), grid, strict), []);
});

test('one memory can return across tempo changes, gain differences and slight timing error', () => {
  const input = track(19);
  stamp(input, 0, 4);
  stamp(input, 8, 6, 0.38);
  const flexible = {
    beatAt: t => t < 8 ? t * 2 : 16 + (t - 8) / 0.75,
    secondsAt: b => b < 16 ? b / 2 : 8 + (b - 16) * 0.75,
  };
  const result = detect(input, flexible, config);
  assert.equal(result.length, 1);
  assert.equal(result[0].from, 0);
  assert.equal(result[0].at, 16);
  assert(result[0].similarity > 0.99);
  const drift = track(15);
  stamp(drift, 0, 4);
  stamp(drift, 8.02, 4, 0.35);
  const shifted = detect(drift, grid, config);
  assert.equal(shifted[0].at, 16);
  assert(shifted[0].similarity > 0.9 && shifted[0].similarity < 1);
});

test('the long-range index finds distant originals beyond recent windows and batch edges', () => {
  const input = track(400);
  stamp(input, 30, 4);
  stamp(input, 390, 4);
  assert.deepEqual(detect(input, grid, { ...config, threshold: 1 }), [
    { from: 60, at: 780, beats: 8, similarity: 1 },
  ]);
});

test('silence, near-silence, held levels, regular hits and clipped windows abstain', () => {
  const loose = { ...config, threshold: 0.5 };
  assert.deepEqual(detect(track(7.99), grid, loose), []);
  const input = track(22);
  stamp(input, 0, 4, 0.00001);
  stamp(input, 8, 4, 0.00001);
  assert.deepEqual(detect(input, grid, loose), []);
  for (const key of ['power', 'low', 'air']) input[key].fill(0.125);
  assert.deepEqual(detect(input, grid, loose), []);
  for (const key of ['power', 'low', 'air'])
    for (let j = 0; j < input[key].length; j += 50) input[key].fill(0.6, j, j + 4);
  assert.deepEqual(detect(input, grid, loose), []);
});

test('invalid phrase settings and corrupt observations never become matches', () => {
  const input = track(20);
  for (const changes of [{ span: 3 }, { span: 7.5 }, { step: 9 }, { step: 0 },
    { threshold: 1.01 }, { threshold: NaN }]) {
    assert.throws(() => detect(input, grid, { ...config, ...changes }), /settings/);
  }
  input.low[120] = NaN;
  assert.throws(() => detect(input, grid, config), /features/);
});
