// Exercise the exported Blood functions independently of the player and
// compiler. Fixed seed and order make failures reproducible on a clean build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bytes = readFileSync(new URL('../dist/mleko.wasm', import.meta.url));
const wasm = (await WebAssembly.instantiate(bytes)).instance.exports;
wasm.__wasm_call_ctors?.();
const base = wasm.blood_alloc(8 * 48, 16) >>> 0;
assert(base);
const coefficients = new Float64Array(wasm.memory.buffer, base, 35);
const inputs = new Float64Array(wasm.memory.buffer, base + 35 * 8, 5);
const out = new Float64Array(wasm.memory.buffer, base + 40 * 8, 8);
const evolve = () => wasm.mleko_evolve(base, 35, inputs.byteOffset, 5, out.byteOffset, 7);
const tap = (...args) => wasm.mleko_vary_tap(...args, out.byteOffset, 3);

const seed = 1234567;
let state = seed;
function sample() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2147483648 - 1;
}
const pick = n => Math.floor((sample() + 1) * 0.5 * n);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const weights = [1, 1, 2, 2, 8, 0.5, 2];
const limits = [Infinity, Infinity, 0.65, 1, Infinity, 0.24, 1];
const evaluations = 100000;
let taps = 0, nonfinite = 0, worstControlError = 0, worstTapError = 0;
for (let i = 0; i < evaluations; i++) {
  inputs.set([pick(1024) + 1, sample(), sample(), sample(), Math.abs(sample())]);
  for (let j = 0; j < coefficients.length; j++)
    coefficients[j] = sample() * weights[Math.floor(j / 5)];
  out.fill(42);
  assert.equal(evolve(), 7);
  assert.equal(out[7], 42);
  for (let row = 0; row < 7; row++) {
    let v = 0;
    for (let col = 0; col < 5; col++) v += coefficients[row * 5 + col] * inputs[col];
    if (row === 4) v = Math.sign(v) * Math.round(Math.abs(v));
    const expected = clamp(v, -limits[row], limits[row]);
    worstControlError = Math.max(worstControlError, Math.abs(expected - out[row]));
  }

  const delta = Math.abs(sample()) * 64, key = pick(9) + 1, pressure = Math.abs(sample());
  const [shift, swing, gain] = out.subarray(4, 7);
  out.fill(42);
  assert.equal(tap(delta, key, pressure, shift, swing, gain), 3);
  assert.equal(out[3], 42);
  const f = delta % 1;
  const swung = delta + 16 * swing * f ** 2 * (1 - f) ** 2;
  worstTapError = Math.max(worstTapError, Math.abs(out[0] - swung),
    Math.abs(out[2] - clamp(pressure * (1 + gain), 0, 1)));
  assert.equal(out[1], 1 + (((key - 1 + shift) % 9 + 9) % 9));
  assert.equal(Math.floor(out[0]), Math.floor(delta));
  taps++;
}
assert(worstControlError < 1e-12 && worstTapError < 1e-12);

// A single invalid argument must reject the entire call without writing.
for (const value of [NaN, Infinity, -Infinity]) {
  const args = [0.1, 3, 0.8, 1, 0.2, -0.25];
  for (const array of [coefficients, inputs, args]) {
    for (let j = 0; j < array.length; j++) {
      const original = array[j];
      array[j] = value;
      out.fill(42);
      assert.equal(array === args ? tap(...args) : evolve(), 0);
      assert(out.every(x => x === 42));
      array[j] = original;
      nonfinite++;
    }
  }
}
console.log(JSON.stringify({ seed, evaluations, taps, nonfinite, worstControlError, worstTapError }));
