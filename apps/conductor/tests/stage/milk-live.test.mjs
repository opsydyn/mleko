import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../../src/engine.mjs';
import { milkCore } from '../../src/milk/core.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const build = () => makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const ibiza = read('Ibiza.mleko').toString();
const authored = ibiza.replace(/^    original : .*\n/m, '');
const silence = new Float32Array(512);
const tone = Float32Array.from(silence, (_, i) => Math.sin((i * 2 * Math.PI * 4) / 1024));
const w = 96,
  h = 48;
const signal = { time: 2, frame: 120, fps: 60, progress: 0.1 };

test('a score with no archived source drives every stage through one import-free binary', async () => {
  const engine = await build();
  const scene = engine.compile(authored.replaceAll('Ibiza Afterglow', 'Test'));
  assert.ok(scene.ok, scene.message);
  assert.equal(scene.milk.originalLength, 0);
  const vm = scene.milkRuntime;
  vm.reset(w, h);
  const a = vm.audio(tone, tone, 1 / 60);
  assert.equal(a.spectrum.indexOf(Math.max(...a.spectrum)), 4);
  assert.ok(a.bass > 0 && a.bass_att > 0);
  const { vars, shapes, waves, mesh, backdrop } = vm.step({ ...a, ...signal });
  assert.equal(shapes.length, 63);
  assert.equal(waves.length, 4);
  assert.equal(mesh.length, 1650);
  assert.ok(vars.q1 > 0);
  assert.equal(backdrop[0], 0);
  const { main, soft } = vm.capture(backdrop);
  const out = vm.comp.render(vars, w, h, main, soft);
  const sun = (20 * w + 48) * 4;
  assert.ok(out[sun] > 170 && out[sun + 1] > 80);
  assert.ok(out[0] < 10 && out[2] > 10);
  // Anti-phase input must still drive the visualizer.
  vm.reset(w, h);
  const other = vm.audio(
    tone,
    tone.map((x) => -x),
    1 / 60
  );
  assert.ok(other.spectrum[4] > 0.95);
  assert.ok(other.bass_att > 0);
  vm.reset(w, h);
  const quiet = vm.audio(silence, silence, 1 / 60);
  assert.equal(quiet.bass_att, 0);
  assert.equal(vm.step({ ...quiet, ...signal }).vars.q1, 0);
});

test('frame edits affect shader pixels and bad edits preserve live state and audio', async () => {
  const e = await build();
  const edit = authored
    .replace('q1=min(1.8,max(0.0,eb));', 'q1=0.25;')
    .replace(/ret = pow.*;/, 'ret = float3(q1,0.5,0.0);');
  const current = e.compile(edit);
  assert.ok(current.ok, current.message);
  const vm = current.milkRuntime;
  vm.reset(w, h);
  const step = () => vm.step({ ...signal, bass_att: 1, mid_att: 0.75 });
  const first = step();
  const before = first.vars.q2;
  const { main, soft } = vm.capture(first.backdrop);
  assert.deepEqual(
    [...vm.comp.render(first.vars, w, h, main, soft).slice(0, 4)],
    [64, 128, 0, 255]
  );
  const taps = e.pluck(0, 0);
  for (const [a, b] of [
    ['q1=0.25;', 'q1=notImplemented(1);'],
    ['ret = float3', 'ret = eval'],
  ]) {
    const bad = edit.replace(a, b);
    const failed = e.compile(bad);
    assert.equal(failed.ok, false);
    assert.equal(failed.line, bad.slice(0, bad.indexOf(b)).split('\n').length);
    assert.equal(e.current, current);
  }
  assert.deepEqual(e.pluck(0, 0), taps);
  assert.ok(step().vars.q2 > before);
  vm.reset(w, h);
  assert.equal(step().vars.q2, before);
});

test('fixed warp uses the previous frame, blur spreads light and reset clears it', async () => {
  const engine = await build();
  const fixed = milkCore.importScore(
    Buffer.from('[preset00]\nfDecay=0.5\nwarp=0\nzoom=1\n'),
    'Plain.milk',
    ibiza
  );
  const vm = engine.compile(fixed).milkRuntime;
  vm.reset(w, h);
  const rgba = new Uint8Array(4 * w * h).fill(200);
  vm.capture(rgba);
  const faded = vm.step(signal).backdrop;
  assert.equal(faded[0], 100);
  assert.equal(faded[3], 255);
  vm.reset(w, h);
  assert.equal(vm.step(signal).backdrop[0], 0);
  const other = engine.compile(ibiza).milkRuntime;
  other.reset(w, h);
  rgba.fill(0);
  const i = (w * 10 + 12) * 4;
  rgba[i] = 255;
  const { main, soft } = other.capture(rgba);
  assert.equal(main[i], 255);
  assert.ok(soft[i] > soft[i + 4] && soft[i + 4] > 0 && soft[i + 12] === 0);
  assert.throws(() => other.reset(9999, 9999), /dimensions/);
  assert.throws(() => other.audio(tone, silence.subarray(0, 200), 0.02), /512/);
});

test('a custom warp reads transformed coordinates, and its result is independent of the composite', async () => {
  const e = await build();
  const source = milkCore.importScore(
    Buffer.from(
      '[preset00]\nwarp=0\nzoom=1\ndx=0.2\n' +
        'warp_1=`shader_body { ret = float3(uv.x,uv_orig.x,GetMain(uv).r); }\n' +
        'comp_1=`shader_body { ret = GetMain(uv).bgr; }\n'
    ),
    'Swap.milk',
    ibiza,
    { programs: true }
  );
  const current = e.compile(source);
  assert.ok(current.ok, current.message);
  const vm = current.milkRuntime;
  vm.reset(5, 3);
  vm.capture(new Uint8Array(60).fill(204));
  const f = vm.step(signal);
  const { main, soft } = vm.capture(f.backdrop);
  assert.deepEqual([...main.slice(28, 32)], [77, 128, 204, 255]);
  const output = vm.comp.render(f.vars, 5, 3, main, soft);
  assert.deepEqual([...output.slice(28, 32)], [204, 128, 77, 255]);
  assert.equal(vm.step(signal).backdrop[30], main[24]);
});

test('both shader passes see three progressively wider blur levels', async () => {
  const e = await build();
  const shader =
    'shader_body { ret=float3(GetBlur1(uv).r,GetBlur2(uv).r,tex2D(sampler_blur3,uv).r); }';
  const src = milkCore.importScore(
    Buffer.from('[preset00]\nzoom=1\nwarp=0\nwarp_1=`' + shader + '\ncomp_1=`' + shader + '\n'),
    'Blur.milk',
    ibiza
  );
  const scene = e.compile(src);
  assert.ok(scene.ok, scene.message);
  const vm = scene.milkRuntime;
  vm.reset(w, h);
  const frame = new Uint8Array(w * h * 4);
  const i = (w * 20 + 20) * 4;
  frame[i] = 255;
  const { main, soft } = vm.capture(frame);
  assert.equal(soft.length, 3 * frame.length);
  assert.throws(() => vm.comp.render({}, w, h, main, soft.subarray(0, frame.length)), /blur/);
  const output = vm.comp.render({}, w, h, main, soft).slice();
  assert.ok(output[i] > output[i + 1] && output[i + 1] > output[i + 2] && output[i + 2] > 0);
  assert.deepEqual(vm.step(signal).backdrop, output);
});

test('motion vectors use prior UVs and current frame registers, including the legacy opacity default', async () => {
  const engine = await build();
  const raw =
    '[preset00]\nfDecay=1\nzoom=1\nwarp=0\nnMotionVectorsX=5.5\nnMotionVectorsY=3.25\nbMotionVectorsOn=1\nmv_l=0\nmv_g=0\nmv_b=0\n';
  const create = (extra = '') =>
    engine.compile(
      milkCore.importScore(Buffer.from(raw + extra), 'Lines.milk', ibiza, { programs: true })
    ).milkRuntime;
  const red = (img) => img.reduce((n, value, i) => n + Number(i % 4 === 0 && value > 0), 0);
  const vm = create('per_frame_1=mv_a=if(above(frame,1),0,1);');
  vm.reset(w, h);
  const first = vm.step({ frame: 0 });
  assert.equal(red(first.backdrop), 0);
  vm.capture(first.backdrop);
  const visible = vm.step({ frame: 1 });
  assert.ok(red(visible.backdrop) > 10);
  assert.ok(visible.backdrop.every((v, i) => i % 4 === 0 || i % 4 === 3 || v === 0));
  vm.capture(new Uint8Array(4 * w * h));
  assert.equal(red(vm.step({ frame: 2 }).backdrop), 0);
  vm.reset(w, h);
  assert.equal(red(vm.step({ frame: 1 }).backdrop), 0);
  for (const [edit, enabled] of [
    ['', true],
    ['mv_a=0\n', false],
    ['mv_dx=3\n', false],
    ['per_frame_1=mv_x=0;\n', false],
  ]) {
    const v = create(edit);
    v.reset(w, h);
    v.capture(v.step({ frame: 0 }).backdrop);
    assert.equal(red(v.step({ frame: 1 }).backdrop) > 0, enabled, edit);
  }
});
