import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalysis } from '../../weave/src/analysis.mjs';
import { wasm } from './engine.mjs';

const { measure, starts, matrix } = createAnalysis(wasm);
const channel = (...values) => Float32Array.from(values);
const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b);

// Independent direct sums over the source, without Wasm chunking.
function reference(left, right, at, n) {
  const sums = [0, 0, 0, 0];
  const peaks = [0, 0, 0, 0];
  let dot = 0;
  for (let j = at; j < at + n; j++) {
    const l = left[j],
      r = right[j];
    const channels = [l, r, (l + r) / 2, (l - r) / 2];
    dot += l * r;
    for (let q = 0; q < 4; q++) {
      sums[q] += channels[q] ** 2;
      peaks[q] = Math.max(peaks[q], Math.abs(channels[q]));
    }
  }
  return { power: sums.map((s) => s / n), cross: dot / n, peaks };
}

test('Equal channels, reversed polarity and 0 dBFS retain their exact limits', () => {
  const l = channel(1, -0.5, 0.125, -0.0625);
  const mid = measure(l, l, 0, 4),
    side = measure(
      l,
      l.map((s) => -s),
      0,
      4
    );
  assert.deepEqual(mid.peaks, [1, 1, 1, 0]);
  assert.deepEqual(side.peaks, [1, 1, 0, 1]);
  assert.equal(mid.peak, 0);
  assert.equal(mid.ratio, 0);
  assert.equal(mid.fold, 0);
  assert.equal(mid.corr, 1);
  assert.equal(side.corr, -1);
  assert.equal(side.ratio, 1);
  assert.equal(side.fold, -Infinity);
});

test('Single-frame silence has no fabricated correlation, width or finite peak', () => {
  const zero = channel(0);
  const r = measure(zero, zero, 0, 1);
  assert.ok(Number.isNaN(r.corr) && Number.isNaN(r.fold) && Number.isNaN(r.ratio));
  assert.equal(r.peak, -Infinity);
  assert.equal(r.env.length, 96);
  assert.ok(r.env.every((row) => row.length === 4 && row.every((v) => v === 0)));
  const tiny = channel(2 ** -85),
    a = measure(tiny, tiny, 0, 1);
  near(a.peak, 20 * Math.log10(tiny[0]));
  assert.equal(a.corr, 1);
  assert.ok(a.env.every((row) => row[0] === tiny[0] && row[1] === tiny[0]));
});

test('A hard pan and uncorrelated channels both lose 3.0103 dB on mono fold', () => {
  for (const [left, right, corr] of [
    [channel(0, 0), channel(1, 1), NaN],
    [channel(1, 1), channel(0, 0), NaN],
    [channel(1, 0), channel(0, 1), 0],
  ]) {
    const r = measure(left, right, 0, 2);
    assert.equal(r.corr, corr);
    near(r.fold, -3.010299956639812);
    assert.equal(r.ratio, 0.5);
  }
});

test('Irregular window and 96 RMS bins match independent double precision sums', () => {
  const n = 196611,
    at = 75;
  let state = 0xafe399;
  const sample = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state / 2147483648 - 1) * 0.5;
  };
  const l = Float32Array.from({ length: n + at + 41 }, sample);
  const r = l.map((x) => x * 0.71 - sample() * 0.44);
  l[at - 1] = r[at + n] = 4;
  r[at + 16384] = -1.375;
  const x = measure(l, r, at, n);
  assert.deepEqual([x.at, x.length], [at, n]);
  const ref = reference(l, r, at, n);
  assert.deepEqual(x.peaks, ref.peaks);
  x.power.forEach((value, i) => near(value, ref.power[i]));
  near(x.cross, ref.cross);
  const [a, b, mid, side] = ref.power;
  near(x.fold, 10 * Math.log10((2 * mid) / (a + b)), 1e-11);
  near(x.ratio, (2 * side) / (a + b));
  near(x.corr, ref.cross / Math.sqrt(a * b));
  near(x.peak, 20 * Math.log10(1.375));
  for (let i = 0; i < 96; i++) {
    const lo = Math.floor((n * i) / 96),
      hi = Math.floor((n * (i + 1)) / 96);
    const bin = reference(l, r, at + lo, hi - lo);
    x.env[i].forEach((value, k) => near(value, Math.sqrt(bin.power[k])));
  }
});

test('Nine starts are inclusive, sample rounded and clipped to available frames', () => {
  for (const [n, rate, seconds] of [
    [1, 48000, 1],
    [8000, 8000, 2],
    [48000, 48000, 0.1],
    [1000, 100, 0.125],
    [4294967295, 192000, 10],
  ]) {
    const last = Math.max(0, n - Math.max(1, Math.round(rate * seconds)));
    const expected = Array.from({ length: 9 }, (_, i) => Math.round((i * last) / 8));
    assert.deepEqual(starts(n, rate, seconds), expected);
  }
});

test('Monitor coefficients are the identity, the half sum or the signed half difference', () => {
  assert.deepEqual(matrix('stereo'), [1, 0, 0, 1]);
  assert.deepEqual(matrix('mono'), [0.5, 0.5, 0.5, 0.5]);
  assert.deepEqual(matrix('side'), [0.5, -0.5, 0.5, -0.5]);
  assert.throws(() => matrix('other'), RangeError);
});

test('Bad offsets, half frames, invalid channels and non-finite samples are rejected', () => {
  const a = channel(1, 0),
    b = channel(1);
  for (const range of [
    [-1, 1],
    [0.2, 1],
    [0, 0],
    [0, 0.5],
    [1, 2],
    [0, NaN],
    [0, 2 ** 32],
  ]) {
    assert.throws(() => measure(a, a, ...range), RangeError);
  }
  assert.throws(() => measure(a, b, 0, 1), TypeError);
  assert.throws(() => measure([1], b, 0, 1), TypeError);
  for (const invalid of [NaN, Infinity, -Infinity]) {
    const bad = channel(1, invalid);
    assert.throws(() => measure(bad, a, 0, 2), RangeError);
    assert.throws(() => measure(a, bad, 0, 2), RangeError);
    assert.throws(() => starts(2, 44100, invalid), RangeError);
    assert.equal(measure(a, bad, 0, 1).corr, 1);
  }
});

test('Ten seconds at 384 kHz use fixed Wasm storage across unrelated heap growth', () => {
  const n = 3840000;
  const a = new Float32Array(n).fill(0.5);
  const b = new Float32Array(n).fill(-0.25);
  const before = wasm.memory.buffer.byteLength;
  const x = measure(a, b, 0, n);
  assert.equal(wasm.memory.buffer.byteLength, before);
  assert.deepEqual(x.power, [0.25, 0.0625, 0.015625, 0.140625]);
  assert.equal(x.corr, -1);
  near(x.fold, -10);
  near(x.ratio, 0.9);
  wasm.memory.grow(1);
  assert.deepEqual(measure(a, a, 0, 1).power, [0.25, 0.25, 0.25, 0]);
  assert.deepEqual(x.peaks, [0.5, 0.25, 0.125, 0.375]);
});
