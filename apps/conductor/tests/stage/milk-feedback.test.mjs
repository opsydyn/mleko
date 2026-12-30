import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { milkCore } from '../../src/milk/core.mjs';
import { createMilkEquations } from '../../src/milk/equations.mjs';

const binary = readFileSync(new URL('../../dist/mleko.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(binary);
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

function compile(body, onFrame = () => {}) {
  const { preset } = milkCore.readScore(
    milkCore.importScore(Buffer.from('[preset00]\n' + body), 'Fixture.milk', 'score "Test" {\n}\n')
  );
  return createMilkEquations(
    {
      ...wasm,
      mleko_equations(...args) {
        if (args[10] === 0) onFrame(new Uint32Array(wasm.memory.buffer, args[0], args[1]));
        return wasm.mleko_equations(...args);
      },
    },
    reserve,
    milkCore.catalogue
  )(preset);
}

test('direct equation destinations keep the original operands and nested branch order', () => {
  const frame = compile(
    'per_frame_1=q1=3;q1=if(frame,if(frame>1,q1+q1,q1-1),q1*q1);' +
      'q2=if(frame,if(frame>1,(q1*q1+1),q1),q1+5);q3=if(frame,q2+1,q1)*q1;' +
      'q4=if(frame,if(1,1e30*1e30,rand(99)),0);q5=rand(123);'
  );
  const reference = compile('per_frame_1=q5=rand(123);');
  for (const [index, expected] of [
    [0, [9, 14, 81]],
    [1, [2, 2, 6]],
    [2, [6, 37, 228]],
  ]) {
    const v = frame.step({ frame: index }).vars;
    assert.deepEqual([v.q1, v.q2, v.q3], expected);
    assert.equal(v.q4, 0);
    assert.equal(v.q5, reference.step().vars.q5);
  }
});

test('direct register assignments reduce dispatched operations without increasing the author budget', () => {
  let ops;
  compile('per_frame_1=q1=bass+mid;q2=cos(q1);q3=q1*q2;', (code) => {
    ops = Array.from(code).filter((_, i) => i % 4 === 0);
  }).step({ bass: 1, mid: 2 });
  assert.deepEqual(ops, [1, 11, 3]);
  // 256 statements of 16 binary ops and one final copy exceed 4096,
  // even though dispatching just the arithmetic would fit the tape.
  const row = 'q1=' + '1+'.repeat(16) + '1;';
  assert.throws(() => compile('per_frame_1=' + row.repeat(256)), /4096 instructions/);
});
