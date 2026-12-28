import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatures } from '../../weave/src/features.mjs';
import { wasm } from './engine.mjs';

const { scan } = createFeatures(wasm);
const song = (left, right = left, rate = 48000) => ({ left, right, frames: left.length, rate });
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + ' vs ' + y);

test('Short and incomplete hops keep stereo power, polarity and earliest peak offsets', async () => {
  const x = Float32Array.of(0, 0.125, -2, 2),
    y = x.map((z) => -z);
  const a = await scan(song(x, y));
  assert.equal(a.count, 1);
  assert.equal(a.hop, 240);
  assert.equal(a.peak[0], 2);
  assert.equal(a.offset[0], 2);
  assert.equal(a.level[0], (8 + 0.125 ** 2) / 4);
  assert.equal(a.side[0], a.level[0]);
  const m = await scan(song(x));
  assert.equal(m.side[0], 0);
  assert.equal(m.level[0], a.level[0]);
  for (const band of ['bass', 'mid', 'treble']) {
    assert.ok(a[band][0] > 0);
    assert.deepEqual(a[band], m[band]);
  }
  const left = new Float32Array(443),
    right = left.slice();
  left[220] = 0.25;
  right[222] = 1;
  right[442] = -1;
  const b = await scan(song(left, right, 44100));
  assert.equal(b.hop, 221);
  assert.equal(b.count, 3);
  assert.deepEqual([...b.offset], [220, 1, 0]);
  assert.equal(b.level[2], 0.5);
  assert.equal(b.side[2], 0.25);
  assert.equal(b.peak[2], 1);
});

// Independent direct-form recursion over the full channel. The Wasm scanner
// instead uses trapezoidal integrators and a sequence of bounded blocks.
function referenceBand(input, rate, cutoff) {
  const t = Math.tan((Math.PI * cutoff) / rate),
    a = t / (1 + t);
  const out = new Float64Array(input.length);
  for (let i = 0; i < input.length; i++)
    out[i] = a * (input[i] + (i ? input[i - 1] : 0)) + (1 - 2 * a) * (i ? out[i - 1] : 0);
  return out;
}

test('Prewarped filters match a direct-form reference across block boundaries at 3–384 kHz', async () => {
  for (const rate of [3000, 8000, 44100, 96000, 384000]) {
    const n = 145319;
    const left = Float32Array.from({ length: n }, (_, i) => ((i % 53) - 26) / 32);
    const right = Float32Array.from({ length: n }, (_, i) => ((i % 37) - 18) / 64);
    const result = await scan(song(left, right, rate));
    const { count, hop } = result;
    assert.equal(hop, Math.round(rate * 0.005));
    assert.equal(count, Math.ceil(n / hop));
    const low = [left, right].map((c) => referenceBand(c, rate, 160));
    const upper = [left, right].map((c) => referenceBand(c, rate, Math.min(3000, rate * 0.4)));
    for (let i = 0; i < count; i++) {
      const first = i * hop,
        end = Math.min(n, first + hop);
      let level = 0,
        side = 0,
        bass = 0,
        mid = 0,
        treble = 0,
        peak = 0,
        offset = 0;
      for (let j = first; j < end; j++) {
        const l = left[j],
          r = right[j];
        const max = Math.max(Math.abs(l), Math.abs(r));
        if (max > peak) {
          peak = max;
          offset = j - first;
        }
        level += (l * l + r * r) / 2;
        side += ((l - r) / 2) ** 2;
        bass += (low[0][j] ** 2 + low[1][j] ** 2) / 2;
        mid += ((upper[0][j] - low[0][j]) ** 2 + (upper[1][j] - low[1][j]) ** 2) / 2;
        treble += ((l - upper[0][j]) ** 2 + (r - upper[1][j]) ** 2) / 2;
      }
      for (const [key, value] of Object.entries({ level, side, bass, mid, treble }))
        near(result[key][i], value / (end - first));
      assert.equal(result.peak[i], peak);
      assert.equal(result.offset[i], offset);
    }
  }
});

test('Progress and cancellation permit overlapping scans without filter leakage or Wasm growth', async () => {
  const x = new Float32Array(3840000).fill(0.25);
  const quiet = new Float32Array(1);
  const stop = new Error('cancelled');
  await assert.rejects(
    scan(song(x), () => {
      throw stop;
    }),
    stop
  );
  const before = wasm.memory.buffer.byteLength;
  const progress = [];
  const [a, b] = await Promise.all([
    scan(song(x), (v) => progress.push(v)),
    scan(song(x, x, 384000)),
  ]);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((f, k) => k === 0 || f > progress[k - 1]));
  for (const s of [a, b]) {
    assert.ok(s.level.every((z) => z === 0.0625));
    assert.ok(s.side.every((z) => z === 0));
    assert.ok(s.bass.subarray(2).every((z) => z > 0.06249));
    assert.ok(s.treble.subarray(2).every((z) => z < 1e-20));
  }
  assert.equal(wasm.memory.buffer.byteLength, before);
  wasm.memory.grow(1);
  const silence = await scan(song(quiet));
  for (const key of ['level', 'bass', 'mid', 'treble', 'side', 'peak', 'offset']) {
    assert.equal(silence[key][0], 0);
  }
  assert.equal(a.level[0], 0.0625);
});

test('Bad frame counts, channel types, rates and non-finite samples are rejected', async () => {
  const x = Float32Array.of(0);
  for (const bad of [
    song([]),
    song(x, new Float32Array(2)),
    song(new Float32Array()),
    { ...song(x), frames: 2 },
    song(x, x, 2999),
    song(x, x, 48000.5),
    song(x, x, 384001),
    song(Float32Array.of(NaN), x),
    song(x, Float32Array.of(Infinity)),
  ]) {
    await assert.rejects(scan(bad), /planar|Invalid/);
  }
});
