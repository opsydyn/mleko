import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const binary = readFileSync(new URL('../../dist/mleko.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(binary);
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

function plane(w, h, ow, oh) {
  const size = w * h * 4;
  const output = ow * oh * 4;
  const scratch = ow * h * 4;
  const p = wasm.blood_alloc(size + output + scratch, 16);
  const src = new Uint8Array(wasm.memory.buffer, p, size);
  const dst = new Uint8Array(wasm.memory.buffer, p + size, output);
  for (let i = 0; i < size; i++) src[i] = (i * 73) ^ (i >> 4);
  return { src, dst, args: [w, h, ow, oh, p, size, p + size, output, p + size + output, scratch] };
}

test('RGBA8 upsampling follows clamp-to-edge bilinear sampling at texel centres', () => {
  const cases = [
    [1, 1, 7, 9],
    [1, 3, 5, 6],
    [7, 1, 11, 1],
    [6, 8, 6, 8],
    [48, 27, 80, 45],
    [31, 16, 59, 39],
  ];
  for (const [w, h, ow, oh] of cases) {
    const { src, dst, args } = plane(w, h, ow, oh);
    assert.equal(wasm.mleko_milk_scale(...args), 1);
    const pos = (i, n, out) => Math.min(n - 1, Math.max(0, ((i + 0.5) * n) / out - 0.5));
    const mix = (a, b, t) => a + (b - a) * t;
    let error = 0;
    for (let y = 0; y < oh; y++) {
      const v = pos(y, h, oh);
      const iy = Math.floor(v);
      for (let x = 0; x < ow; x++) {
        const u = pos(x, w, ow);
        const ix = Math.floor(u);
        const out = 4 * (y * ow + x);
        assert.equal(dst[out + 3], 255);
        for (let c = 0; c < 3; c++) {
          const tap = (i, j) => src[4 * (j * w + i) + c];
          const row = (j) => mix(tap(ix, j), tap(Math.min(ix + 1, w - 1), j), u - ix);
          const ideal = Math.round(mix(row(iy), row(Math.min(iy + 1, h - 1)), v - iy));
          const delta = Math.abs(dst[out + c] - ideal);
          // Each pass rounds its weight to 1/256 and its colour to the nearest byte.
          assert.ok(delta <= (w === ow && h === oh ? 0 : 2));
          error += delta;
        }
      }
    }
    assert.ok(error / (3 * ow * oh) < 0.35);
  }
});

test('scaling rejects invalid extents or short planes before writing', () => {
  const { args, dst } = plane(3, 2, 5, 4);
  dst.fill(42);
  for (const [index, value] of [
    [0, 0],
    [1, 0],
    [2, 2],
    [3, 1],
    [5, 23],
    [7, 79],
    [9, 39],
  ]) {
    const invalid = args.slice();
    invalid[index] = value;
    assert.equal(wasm.mleko_milk_scale(...invalid), 0);
  }
  assert.ok(dst.every((v) => v === 42));
});
