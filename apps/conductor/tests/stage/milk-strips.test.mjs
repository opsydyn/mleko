import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeMilkScale } from '../../src/milk/scale.mjs';

const binary = readFileSync(new URL('../../dist/mleko.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(binary);
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

function compare(w, h, ow, oh, boundaries) {
  const size = w * h * 4;
  const length = ow * oh * 4;
  const temp = ow * h * 4;
  const base = wasm.blood_alloc(size + length + temp, 16);
  const input = new Uint8Array(wasm.memory.buffer, base, size);
  const reference = new Uint8Array(wasm.memory.buffer, base + size, length);
  let seed = 13480;
  for (let i = 0; i < size; i++) {
    seed = Math.imul(1664525, seed) + 1013904223;
    input[i] = seed >>> 24;
  }
  assert.equal(
    wasm.mleko_milk_scale(
      w,
      h,
      ow,
      oh,
      base,
      size,
      base + size,
      length,
      base + size + length,
      temp
    ),
    1
  );

  for (let i = 1; i < boundaries.length; i++) {
    const start = boundaries[i - 1],
      stop = boundaries[i];
    const memory = new WebAssembly.Memory({ initial: 1 });
    const { first, rows, scratch, run } = makeMilkScale(memory, w, h, ow, oh, start, stop);
    assert.ok(first >= 0 && rows > 0 && first + rows <= h);
    const src = input.subarray(first * w * 4, (first + rows) * w * 4);
    const expected = reference.subarray(start * ow * 4, stop * ow * 4);
    // Guard both sides and use unaligned pointers. Like the browser workers,
    // the test grows memory between module instantiation and execution.
    const dest = 31 + src.byteLength;
    const table = dest + expected.byteLength + 15;
    memory.grow(Math.ceil((table + scratch + 16) / 65536) - 1);
    const bytes = new Uint8Array(memory.buffer);
    for (const sentinel of [0xf3, 0x18]) {
      bytes.fill(sentinel);
      bytes.set(src, 16);
      run(16, dest, table);
      assert.deepEqual(bytes.subarray(dest, dest + expected.byteLength), expected);
      assert.deepEqual(bytes.subarray(16, 16 + src.byteLength), src);
      for (const [offset, n] of [
        [0, 16],
        [dest - 15, 15],
        [table - 15, 15],
        [table + scratch, 16],
      ]) {
        assert.ok(bytes.subarray(offset, offset + n).every((x) => x === sentinel));
      }
    }
  }
}

test('rolling SIMD strips match Blood RGBA bytes across odd edges, single rows and clamp ties', () => {
  compare(4, 1, 8, 1, [0, 1]);
  compare(4, 1, 32, 8, [0, 1, 3, 6, 8]);
  compare(5, 9, 12, 9, [0, 1, 4, 8, 9]);
  compare(12, 13, 24, 17, [0, 4, 5, 11, 15, 17]);
  compare(21, 8, 112, 521, [0, 1, 50, 207, 268, 345, 434, 500, 521]);
});

test('three independent 1080p strips reconstruct the whole Blood plane byte for byte', () => {
  compare(771, 434, 1920, 1080, [0, 360, 720, 1080]);
});

test('invalid strip dimensions and aliased or short buffers fail before any writes', () => {
  const memory = new WebAssembly.Memory({ initial: 1 });
  const args = [4, 2, 8, 6, 2, 5];
  for (const [i, value] of [
    [0, 3],
    [1, 0],
    [1, 7],
    [2, 4],
    [2, 10],
    [2, 4194304],
    [3, 2.1],
    [4, -1],
    [4, 5],
    [5, 7],
    [5, NaN],
  ]) {
    const invalid = args.slice();
    invalid[i] = value;
    assert.throws(() => makeMilkScale(memory, ...invalid), /dimensions/);
  }
  const bytes = new Uint8Array(memory.buffer).fill(207);
  const { run } = makeMilkScale(memory, ...args);
  for (const bad of [
    [-1, 64, 256],
    [0, 2, 256],
    [0, 64, 8],
    [0, 64, 90],
    [0, 64, 65535],
    [65535, 64, 256],
    [0, 65535, 256],
  ]) {
    assert.throws(() => run(...bad), /buffer/);
  }
  assert.ok(bytes.every((x) => x === 207));
});
