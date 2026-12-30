import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { milkCore } from '../../src/milk/core.mjs';
import { createMilkEquations } from '../../src/milk/equations.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const { instance } = await WebAssembly.instantiate(read('dist/mleko.wasm'));
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

function reserve(Type, size) {
  const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16);
  assert.ok(ptr);
  return {
    ptr,
    size,
    get view() {
      return new Type(wasm.memory.buffer, ptr, size);
    },
  };
}

// Reference implementation using one scalar invocation per instance. Restore
// input registers independently and compare both the output and later RNG draws.
function scalarShapes(
  code,
  words,
  bank,
  size,
  rng,
  len,
  slots,
  fields,
  out,
  capacity,
  stride,
  count
) {
  const memory = wasm.memory.buffer;
  const r = new Float64Array(memory, bank, size);
  const keys = new Uint32Array(memory, slots, fields);
  const rows = new Float64Array(memory, out, capacity);
  const initial = r.slice();
  for (let i = 0; i < count; i++) {
    for (const k of keys) r[k] = initial[k];
    r[keys[stride - 1]] = i;
    assert.equal(wasm.mleko_equations(code, words, bank, size, rng, len, 0, 0, 0, 0, 0, 0), 1);
    for (let k = 0; k < stride; k++) rows[i * stride + k] = r[keys[k]];
  }
  return 1;
}

test('one call per enabled shape bank keeps the exact scalar state across frames and seeks', () => {
  const preset = milkCore.readScore(
    milkCore.importScore(
      Buffer.from(`[preset00]
per_frame_1=q1=rand(123)+frame;
shapecode_1_enabled=1
shapecode_1_num_inst=1024
shapecode_1_thickOutline=1
shape_1_init1=memory=4;
shape_1_per_frame1=memory+=if(instance%2,rand(3),0);x+=q1;y=memory;rad=frame;ang=instance;
shape_1_per_frame2=sides=instance;instance+=42;q1=-55;frame=-7;thickoutline=0;
shapecode_2_enabled=1
shapecode_2_num_inst=3
shape_2_per_frame1=x=rand(99);y=instance;
shapecode_3_enabled=1
shapecode_3_num_inst=2`),
      'Nested.milk',
      'score "Test" {\n}\n'
    )
  ).preset;
  const ref = createMilkEquations(
    { ...wasm, mleko_shape_instances: scalarShapes },
    reserve,
    milkCore.catalogue
  );
  let calls = 0;
  const batch = createMilkEquations(
    {
      ...wasm,
      mleko_shape_instances(...args) {
        calls++;
        return wasm.mleko_shape_instances(...args);
      },
    },
    reserve,
    milkCore.catalogue
  );
  for (const [source, banks, instances] of [
    [preset, 3, 1029],
    [milkCore.readScore(read('Midway.mleko').toString()).preset, 4, 948],
  ]) {
    const expected = ref(source);
    const actual = batch(source);
    for (const frame of [0, 1, 2, 0]) {
      if (!frame) {
        expected.reset();
        actual.reset();
      }
      calls = 0;
      const input = {
        width: 771,
        height: 434,
        time: frame / 60,
        frame,
        drive: { q25: frame / 2, q29: frame / 30 },
      };
      const result = actual.step(input);
      assert.equal(calls, banks);
      assert.equal(result.shapes.length, instances);
      assert.deepEqual(result, expected.step(input));
    }
  }
});

test('the shape ABI rejects malformed programs and short buffers before changing state', () => {
  const code = reserve(Uint32Array, 4);
  const bank = reserve(Float64Array, 32);
  const seed = reserve(Uint32Array, 625);
  const fields = reserve(Uint32Array, 3);
  const out = reserve(Float64Array, 6);
  bank.view.fill(10);
  seed.view.fill(42);
  fields.view.set([0, 1, 2]);
  out.view.fill(7);
  const run = (words, options = {}) => {
    code.view.set(words);
    return wasm.mleko_shape_instances(
      code.ptr,
      options.words ?? 4,
      bank.ptr,
      options.size ?? 32,
      seed.ptr,
      options.seed ?? 625,
      fields.ptr,
      options.fields ?? 3,
      out.ptr,
      options.out ?? 6,
      options.stride ?? 2,
      options.count ?? 3
    );
  };
  const good = [1, 0, 2, 1];
  for (const options of [
    { words: 3 },
    { size: 25 },
    { seed: 624 },
    { fields: 1 },
    { out: 5 },
    { stride: 0 },
    { count: 0 },
    { count: 1025 },
  ]) {
    assert.equal(run(good, options), 0);
  }
  for (const words of [
    [38, 0, 0, 0],
    [37, 5, 0, 0],
    [1, 32, 1, 1],
    [1, 0, 32, 1],
    [42, 0, 0, 1],
  ]) {
    assert.equal(run(words), 0);
  }
  fields.view[2] = 32;
  assert.equal(run(good), 0);
  assert.ok(bank.view.every((n) => n === 10));
  assert.ok(seed.view.every((n) => n === 42));
  assert.ok(out.view.every((n) => n === 7));
  fields.view[2] = 2;
  assert.equal(run(good), 1);
  assert.deepEqual([...out.view], [10, 0, 11, 1, 12, 2]);
});
