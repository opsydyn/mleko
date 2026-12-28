import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const binary = readFileSync(new URL('../../dist/mleko.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(binary);
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

function filter(src, w, h, dx, dy) {
  const clamp = (x, size) => Math.max(0, Math.min(x, size - 1));
  return src.map((_, i) => {
    if (i % 4 === 3) return 255;
    const x = Math.floor(i / 4) % w;
    const y = Math.floor(i / (4 * w));
    const tap = (k) => src[4 * (clamp(y + k * dy, h) * w + clamp(x + k * dx, w)) + (i % 4)];
    return Math.round((tap(-2) + 4 * tap(-1) + 6 * tap(0) + 4 * tap(1) + tap(2)) / 16);
  });
}

test('SIMD blur and scalar edges exactly match the rounded five-tap kernel', () => {
  for (const [w, h] of [
    [1, 7],
    [5, 1],
    [8, 8],
    [31, 13],
  ]) {
    const n = w * h * 4;
    const src = wasm.blood_alloc(n * 3, 16);
    const tmp = src + n;
    const out = tmp + n;
    const pixels = new Uint8Array(wasm.memory.buffer, src, n);
    for (let i = 0; i < n; i++) pixels[i] = (i * 73) ^ (i >> 4);
    for (const spacing of [1, 2, 3, 4]) {
      assert.equal(wasm.mleko_milk_blur(w, h, spacing, src, n, tmp, n, out, n), 1);
      const horizontal = filter(pixels, w, h, spacing, 0);
      assert.deepEqual(new Uint8Array(wasm.memory.buffer, tmp, n), horizontal);
      assert.deepEqual(
        new Uint8Array(wasm.memory.buffer, out, n),
        filter(horizontal, w, h, 0, spacing)
      );
    }
  }
});

test('mesh spans cover every texel centre, including empty cells and odd widths', () => {
  const cols = 8,
    rows = 4;
  const count = (cols + 1) * (rows + 1) * 2;
  const grid = wasm.blood_alloc(count * 4, 16);
  const corners = new Float32Array(wasm.memory.buffer, grid, count);
  for (let i = 0; i < count / 2; i++) {
    corners[i * 2] = 1 - (i % (cols + 1)) / cols;
    corners[i * 2 + 1] = Math.floor(i / (cols + 1)) / rows;
  }
  for (const [w, h] of [
    [1, 3],
    [3, 2],
    [13, 9],
    [32, 8],
  ]) {
    const n = w * h * 4;
    const src = wasm.blood_alloc(n * 4, 16);
    const dst = src + n,
      uv = dst + n;
    const coords = new Float32Array(wasm.memory.buffer, uv, n / 2).fill(NaN);
    assert.equal(
      wasm.mleko_milk_warp(w, h, cols, rows, grid, count, 1, 0, src, n, dst, n, uv, coords.length),
      1
    );
    for (let i = 0; i < w * h; i++) {
      assert.ok(Math.abs(coords[i * 2] - (1 - ((i % w) + 0.5) / w)) < 1e-6);
      assert.ok(Math.abs(coords[i * 2 + 1] - (Math.floor(i / w) + 0.5) / h) < 1e-6);
    }
  }
});

test('the sparse SIMD warp preserves every scalar feedback byte across a moving mesh', () => {
  // Keep the entire convex hull strictly inside (0,1). The wrapping
  // interpreter then takes the scalar path without changing a UV.
  const w = 771,
    h = 434,
    n = 4 * w * h,
    cols = 32,
    rows = 24;
  const length = (cols + 1) * (rows + 1) * 2;
  const grid = wasm.blood_alloc(length * 4 + 3 * n, 16);
  const src = grid + length * 4,
    dst = src + n;
  const corners = new Float32Array(wasm.memory.buffer, grid, length);
  const rgba = new Uint8Array(wasm.memory.buffer, src, n);
  const wide = new Uint8Array(wasm.memory.buffer, dst, n);
  const reference = new Uint8Array(wasm.memory.buffer, dst + n, n);
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      const i = 2 * (y * (cols + 1) + x);
      corners[i] = 0.006 + (0.988 * x) / cols + 0.003 * Math.sin(y);
      corners[i + 1] = 0.006 + (0.988 * y) / rows + 0.003 * Math.cos(x);
    }
  }
  for (const spread of [0, 0.02, 0.4, 2]) {
    rgba.fill(0);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const pos = (y * w + x) * 4;
        if (Math.abs(y / h - 0.48 - 0.16 * Math.cos(x / 53)) < spread || pos % 7904 === 0) {
          rgba[pos] = (pos >> 2) ^ y;
          rgba[pos + 1] = x * 151;
          rgba[pos + 2] = 255;
        }
        rgba[pos + 3] = 255;
      }
    }
    wide.fill(41);
    reference.fill(84);
    for (const wrap of [0, 1]) {
      assert.equal(
        wasm.mleko_milk_warp(
          w,
          h,
          cols,
          rows,
          grid,
          length,
          0.976,
          wrap,
          src,
          n,
          dst + wrap * n,
          n,
          0,
          0
        ),
        1
      );
    }
    assert.deepEqual(wide, reference);
  }
});
