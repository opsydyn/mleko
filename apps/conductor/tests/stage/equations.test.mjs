import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { milkCore } from '../../src/milk/core.mjs';
import { createMilkEquations } from '../../src/milk/equations.mjs';

const read = (name) => readFileSync(new URL('../../' + name, import.meta.url));
const ibiza = read('Ibiza.mleko').toString();
const binary = new WebAssembly.Module(read('dist/mleko.wasm'));
const wasm = new WebAssembly.Instance(binary).exports;
wasm.__wasm_call_ctors?.();
function reserve(Type, size) {
  const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16);
  return {
    ptr,
    size,
    get view() {
      return new Type(wasm.memory.buffer, ptr, size);
    },
  };
}
const compile = createMilkEquations(wasm, reserve, milkCore.catalogue);
const fromScore = (text) => compile(milkCore.readScore(text).preset);
const fromMilk = (text) =>
  fromScore(
    milkCore.importScore(Buffer.from('[preset00]\n' + text), 'Test.milk', 'score "Test" {\n}\n')
  );
const close = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' does not match ' + y);

test('Blood evaluates the typed Ibiza score including its shape instances and stereo point equations', () => {
  assert.deepEqual(WebAssembly.Module.imports(binary), []);
  const scene = fromScore(ibiza);
  const input = {
    width: 1280,
    height: 640,
    time: 1.5,
    frame: 90,
    bass: 1.4,
    bass_att: 1,
    mid_att: 0.8,
    treb_att: 0.5,
    left: new Float32Array(512).fill(0.5),
    right: new Float32Array(512).fill(-0.25),
  };
  const { vars, shapes, waves, mesh } = scene.step(input);
  close(vars.q1, 0.13);
  close(vars.q2, 0.088);
  close(vars.q3, 0.09);
  close(vars.q4, 0.192);
  close(vars.q5, 0.5 + 0.5 * Math.sin(1.5 * 0.065));
  close(vars.decay, 0.963 + 0.012 * 0.088);
  assert.equal(mesh.length, 2 * 33 * 25);
  assert.ok(mesh.every(Number.isFinite));
  assert.equal(shapes.length, 8 + 36 + 18 + 1);
  close(shapes[7].rad, 0.149 + 0.022 * 7 + 0.006 * 0.13);
  close(shapes[7].border_g, 0.45 + 0.04 * 7);
  assert.equal(shapes[8].instance, 0);
  assert.equal(waves.length, 4);
  for (const { points, additive } of waves) {
    assert.equal(points.length, 6 * 512);
    assert.ok(additive && points.every(Number.isFinite));
  }
  close(waves[0].points[1], 0.397 + 0.004 * Math.sin(1.5 * 0.43) + 0.009 * 0.256 * 0.088);
  close(
    waves[3].points[1],
    0.57 + 0.13 * Math.sin(1.5 * 0.17) + 0.025 * Math.cos(1.5 * 0.32) - 0.017 * 0.128 * 0.13
  );
  const firstUV = mesh.slice();
  scene.step(input);
  close(vars.q1, 0.13 * 1.87);
  assert.notDeepEqual(mesh, firstUV);
  scene.reset();
  assert.deepEqual(scene.step(input).mesh, firstUV);
  const edit = fromScore(ibiza.replace('eb=0.87*eb+0.13*', 'eb=0.87*eb+0.25*'));
  close(edit.step(input).vars.q1, 0.25);
});

test('frame, pixel, shape and wave banks inherit values and preserve their own user variables', () => {
  const scene = fromMilk(`warp=0
per_frame_init_1=q1=10;age=2;
per_frame_1=q1+=1;age+=2;dx=0.1;
per_pixel_1=dx+=x/10;dy=y/10;
shapecode_2_enabled=1
shapecode_2_num_inst=3
shape_2_init1=user=5;
shape_2_per_frame1=user+=1;ang=user;rad=q1;sides=instance+2;q1=0;
wavecode_3_enabled=1
wave_3_init1=t1=7;
wave_3_per_frame1=t1+=1;samples=frame;
wave_3_per_point1=x=sample;y=t1;r=q1;`);
  const result = scene.step({ frame: 2 });
  const { vars, mesh, shapes, waves } = result;
  assert.equal(vars.q1, 11);
  assert.equal(vars.age, 4);
  assert.deepEqual(
    shapes.map((s) => s.rad),
    [11, 11, 11]
  );
  assert.deepEqual(
    shapes.map((s) => s.sides),
    [3, 3, 4]
  );
  assert.deepEqual(
    shapes.map((s) => s.ang),
    [6, 7, 8]
  );
  close(mesh[0], -0.1);
  close(mesh[1], 0);
  close(mesh.at(-2), 0.8);
  close(mesh.at(-1), 0.9);
  assert.equal(waves[0].points.length, 12);
  assert.deepEqual([...waves[0].points.slice(6, 9)], [1, 8, 11]);
  scene.step({ frame: 2000 });
  assert.equal(vars.q1, 11);
  assert.equal(vars.age, 6);
  assert.equal(waves[0].points.length, 512 * 6);
  assert.equal(waves[0].points[1], 9);
  scene.step({ frame: 1 });
  assert.equal(waves.length, 0);
});

test('numbered fragments join without a separator, comments strip, gaps terminate and duplicates keep first value', () => {
  const scene = fromMilk(`per_frame_2=sS_aTT; // test
per_frame_1=q1=ba
per_frame_2=3;
per_frame_4=q1=0;`);
  close(scene.step({ bass_att: 1.25 }).vars.q1, 1.25);
});

test('decimal integer tokens narrow separately from EEL doubles, including signed remainder', () => {
  const { vars } = fromMilk(`per_frame_1=q1=0983624912364%10000000;q2=983624912364.0%10000000;
per_frame_2=q3=1e21%7;q4=-1e21%7;q5=-1e21%-1;q6=5000000000.0%7000000000.0;`).step();
  assert.deepEqual(
    [vars.q1, vars.q2, vars.q3, vars.q4, vars.q5, vars.q6],
    [7401580, 4912364, 0, -1, 0, 5000000000]
  );
});

test('playback timestamps widen from float32 before threshold comparisons', () => {
  const vm = fromMilk('per_frame_1=q1=above(time,last+.2);last=if(q1,time,last);');
  const crossings = [];
  for (let frame = 0; frame < 60; frame++)
    if (vm.step({ time: (frame + 2) / 60 }).vars.q1) crossings.push(frame + 1);
  assert.deepEqual(crossings, [11, 23, 35, 48]);
});

test('EEL handles guarded real math, signed integers, conditional branches and the per-preset MT stream', () => {
  const scene = fromMilk(`per_frame_1=q1=if(0,rand(1),rand(123));q2=if(above(q1,1),rand(1),rand(2));
per_frame_2=q3=sqrt(-4)+log(-1)+1/0.000001+pow(-2,3)+asin(2);q4=int(-1.1);q5=(-223.2%123.1)+(7&2);
per_frame_3=q6=sigmoid(2,1);q7=cos($pi)+log10(100)+atan2(1,0);q8=exp(1e30);q9=1e30^1e30;`);
  const { vars } = scene.step();
  close(vars.q1, 28.010237996701672, 1e-12);
  close(vars.q2, 0.3407441909286995, 1e-12);
  assert.equal(vars.q3, -6);
  assert.equal(vars.q4, -2);
  assert.equal(vars.q5, -98);
  close(vars.q6, 1 / (1 + Math.exp(-2)));
  close(vars.q7, 1 + Math.PI / 2);
  assert.equal(vars.q8, 0);
  assert.equal(vars.q9, 0);
  // Compiling and stepping other programs cannot overwrite this scene's state.
  const second = scene.step().vars.q1;
  scene.reset();
  fromMilk('per_frame_1=rand(123);').step();
  scene.step();
  close(scene.step().vars.q1, second);
});

test('spectral points honour dynamic sample count, trimming, smoothing and gain', () => {
  const input = { spectrum: Float32Array.from({ length: 512 }, (_, i) => i) };
  const score = `fWaveScale=2
wavecode_0_enabled=1
wavecode_0_bSpectrum=1
wavecode_0_samples=4
wavecode_0_sep=100
wavecode_0_scaling=0.5
wave_0_per_point1=x=value1;y=value2;`;
  const p = fromMilk(score).step(input).waves[0].points;
  for (const [j, i] of [0, 127, 254, 381].entries()) {
    close(p[j * 6], i * 0.15, 1e-5);
    close(p[j * 6 + 1], i * 0.15, 1e-5);
  }
  const filtered = fromMilk(score + '\nwavecode_0_smoothing=0.7').step(input).waves[0].points;
  assert.ok(filtered[0] > p[0] && filtered[18] < p[18]);
});

test('diagnostics map to authored DSL lines, reject unsupported syntax and bound execution', () => {
  const bad = ibiza.replace('eb=0.87*eb', 'eb=noop(2)');
  assert.throws(
    () => fromScore(bad),
    (err) =>
      err.offset === bad.indexOf('eb=noop') &&
      /Unsupported equation function noop/.test(err.message)
  );
  for (const expr of [
    'x=alert(42);',
    'x=0;window.x=0;',
    'x=1 y=2;',
    'x=1e300;',
    'if(1,2);',
    'x=' + '-'.repeat(65) + '1;',
    'x=1;'.repeat(257),
  ])
    assert.throws(() => fromMilk('per_frame_1=' + expr));
  const tooMuch = ('x=' + 'x+'.repeat(100) + '1;').repeat(25);
  assert.throws(() => fromMilk('per_pixel_1=' + tooMuch), /per-frame equation budget/);
});

test('Blood rejects invalid tapes at the Wasm boundary before dispatch', () => {
  const code = reserve(Uint32Array, 4);
  const bank = reserve(Float64Array, 32);
  const seed = reserve(Uint32Array, 625);
  const run = (words, mode = 0) => {
    code.view.set(words);
    return wasm.mleko_equations(
      code.ptr,
      4,
      bank.ptr,
      bank.size,
      seed.ptr,
      seed.size,
      0,
      0,
      0,
      0,
      mode,
      512
    );
  };
  assert.equal(run([0, 2, 1, 1]), 1);
  assert.equal(run([38, 0, 0, 0]), 0);
  assert.equal(run([37, 5, 0, 0]), 0);
  assert.equal(run([0, 32, 1, 1]), 0);
  assert.equal(run([99, 0, 1, 1]), 0);
  assert.equal(run([0, 2, 1, 1], 1), 0);
  assert.equal(run([0, 2, 1, 1], 2), 0);
});
