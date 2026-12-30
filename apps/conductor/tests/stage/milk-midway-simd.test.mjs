import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { milkCore } from '../../src/milk/core.mjs';
import { createMilkShaders } from '../../src/milk/shaders.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const { instance } = await WebAssembly.instantiate(read('dist/mleko.wasm'));
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

function reserve(Type, size) {
  const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16) >>> 0;
  assert.ok(ptr);
  return {
    ptr,
    size,
    get view() {
      return new Type(wasm.memory.buffer, ptr, size);
    },
  };
}

const compile = createMilkShaders(wasm, reserve);
function fragment(body) {
  return compile({
    blocks: [{ name: 'comp', index: 1, key: 'comp_1', text: 'shader_body {' + body + '}' }],
  }).comp;
}

test('cached Midway strips keep the earlier 1080p RGBA output through a uniform change', () => {
  const { preset } = milkCore.readScore(read('Midway.mleko').toString());
  const c = compile(preset).comp;
  const w = 771,
    h = 434;
  const planes = reserve(Uint8Array, 8 * w * h).view;
  const main = planes.subarray(0, 4 * w * h);
  const soft = planes.subarray(4 * w * h);
  for (let i = 0; i < main.length; i++) {
    main[i] = i % 255;
    soft[i] = ((i * i) >> 6) % 255;
  }
  // Frozen with the previous SIMD kernel before grouping temporaries,
  // reusing row plateaus and changing the constant and packing paths.
  const expected = [
    '89325f51aedeae633c21012e4c350a7d235d85d50b36a87c243e5fc3feef6406',
    'a5a5302f9fb328154a83a04399435dacdd8d113f84f52b6f52b94f12e7e68ada',
  ];
  for (const i of [0, 1, 0]) {
    const vars = {
      time: 1 + i / 3,
      bass: 1,
      mid: 1,
      treb: 1,
      q1: 0.1,
      q6: 0.9,
      q8: 1 + i * 0.0123,
      q9: 0.443,
      q17: 0.099,
      q18: 0.7,
      q19: 0,
      q20: 0.8,
      q21: 0.1,
    };
    const rgba = c.wide(vars, w, h, main, soft, 1920, 1080);
    assert.equal(createHash('sha256').update(rgba).digest('hex'), expected[i]);
  }
});

test('row cache preserves odd tails, changing texture lanes and short worker strips', () => {
  const c = fragment(
    'float level=max(.15,min(.7,uv.y)); float u=uv.x*time;' +
      'ret=frac(float3(cos(u/level),sin(GetMain(uv).g*level),GetBlur1(uv).b)*65536.);'
  );
  const { program, inputs } = c.parallel;
  assert.equal(program.planes, 1);
  const run = new WebAssembly.Instance(program.module, {
    m: { m: wasm.memory, f: wasm.mleko_shader_math },
  }).exports.r;
  const w = 77,
    h = 47,
    size = 4 * w * h;
  const regs = reserve(Float32Array, 2048);
  const main = reserve(Uint8Array, size);
  const soft = reserve(Uint8Array, size);
  const out = reserve(Uint8Array, size);
  const cache = reserve(Uint8Array, size + 32);
  for (let i = 0; i < size; i++) {
    main.view[i] = (i * 73) >>> 4;
    soft.view[i] = i * 23;
  }
  for (const time of [81.31, -1027.9, 0, 81.31]) {
    const vars = { time };
    const scalar = c.render(vars, w, h, main.view, soft.view).slice();
    regs.view.set(inputs(vars, w, h), 4);
    let start = 0;
    for (const stop of [1, 5, 17, 29, 30, h]) {
      const n = (stop - start) * w * 4;
      const offset = 4 * w * start;
      cache.view.fill(0x9d);
      run(
        w,
        h,
        regs.ptr,
        main.ptr + offset,
        soft.ptr + offset,
        out.ptr,
        0,
        cache.ptr + 16,
        1,
        start,
        stop - start
      );
      assert.deepEqual(out.view.subarray(0, n), scalar.subarray(offset, offset + n));
      assert.ok(cache.view.subarray(0, 16).every((x) => x === 0x9d));
      assert.ok(cache.view.subarray(16 + n).every((x) => x === 0x9d));
      start = stop;
    }
  }
});

test('a late sample can directly supply the result or a shared factor', () => {
  const w = 81,
    h = 27;
  const planes = reserve(Uint8Array, 8 * w * h).view;
  const main = planes.subarray(0, 4 * w * h);
  const soft = planes.subarray(4 * w * h);
  for (let i = 0; i < main.length; i++) {
    main[i] = i;
    soft[i] = i * 17;
  }
  for (const body of [
    'ret=GetMain(uv).gbr;',
    'ret=saturate(GetBlur1(uv).bgg);',
    'float k=GetMain(uv).g;ret=float3(k*uv.x,GetBlur1(uv).b,k);',
  ]) {
    const c = fragment(body);
    const expected = c.render({}, w, h, main, soft).slice();
    assert.deepEqual(c.wide({}, w, h, main, soft), expected);
  }
});
