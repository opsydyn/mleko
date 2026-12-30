import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../../src/engine.mjs';
import { milkCore } from '../../src/milk/core.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const filename = 'Moire.mleko';
const moire = read(filename).toString();
const files = Object.fromEntries(
  ['Ice.mleko', 'Taffeta.mleko', 'Midway.mleko'].map((name) => [name, read(name).toString()])
);
const midway = files['Midway.mleko'];
const build = () =>
  makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')), { files, filename });
const field = { sideEnergy: 0.25, midEnergy: 0.75, level: 0.125, correlation: 0.5 };
const w = 96,
  h = 48;

function compile(engine, score) {
  const plan = engine.compile(score);
  assert.ok(plan.ok, plan.message);
  engine.setStructure({ duration: 5, events: [], energy: new Float32Array(50) });
  plan.milkRuntime.reset(w, h);
  return plan;
}

test('imported Midway keeps its frame code and uses the bound sparkle in the same shape batch', async () => {
  const engine = await build();
  const original = milkCore.exportMilk(milkCore.readScore(midway).preset);
  const plan = compile(engine, moire);
  const vm = plan.milkRuntime;
  assert.deepEqual(milkCore.exportMilk(plan.milk), original);

  // The actual preset writes q13=flash. Force that local value to 1 so
  // dropping the post-EEL override fails for every path, even on frame 0.
  for (const [frame, path] of ['direct', 'step', 'evaluate'].entries()) {
    const time = frame / 60;
    const points = frame === 1 ? [] : [{ key: 3, time, kind: 'transient' }];
    const modulation = engine.modulate(time, field, points);
    const input = { time, frame, fps: 60, treb: 1, treb_att: 0 };
    // The renderer passes the same drive to the feedback and Graph paths.
    const { values: drive } = vm.controls(time, { modulation });
    const { vars, shapes } =
      path === 'direct' ? vm.step({ ...input, modulation }) : vm[path]({ ...input, drive });
    assert.equal(vars.flash, 1);
    assert.notEqual(modulation.milk.q13, vars.flash);
    assert.equal(vars.q13, modulation.milk.q13);
    assert.equal(vars.q14, drive.q29);
    const blink = 0.56 + 0.44 * Math.sin(2 * vars.time);
    const radius = vars.q8 * (0.0015 + 0.005 * blink + 0.002 * modulation.milk.q13);
    assert.ok(Math.abs(shapes[0].rad - radius) < 1e-8, path);
  }
  // Suppressing routes releases the register to Midway's own flash decay.
  const { vars } = vm.step({ time: 3 / 60, frame: 3, fps: 60 });
  assert.equal(vars.q13, 0.72);
  assert.deepEqual(milkCore.exportMilk(plan.milk), original);
  const standalone = compile(engine, midway);
  assert.equal(standalone.milkRuntime.step({ time: 0, treb: 1 }).vars.q13, 1);
  assert.deepEqual(milkCore.exportMilk(standalone.milk), original);
});

test('a second binding overrides an imported composite uniform without one frame of latency', async () => {
  const engine = await build();
  // q13 feeds the lamps. q19 feeds the actual composite shader and is
  // normally zero outside drops. Change just the importing score.
  const score = moire.replace(
    /bind backdrop\.q13[^\n]*/,
    '$&\n  bind backdrop.q19 <- field.correlation'
  );
  const vm = compile(engine, score).milkRuntime;
  const blank = new Uint8Array(4 * w * h);
  // Capture what would be uploaded to WebGL without a browser or driver.
  let uniforms;
  const pipeline = {};
  const gl = {
    getUniformLocation: (_, name) => name,
    uniform1i() {},
    uniform1fv(name, data) {
      assert.equal(name, 'milkInputs[0]');
      uniforms = data.slice();
    },
  };
  for (const path of ['step', 'evaluate']) {
    vm.reset(w, h);
    const red = [];
    for (const [frame, correlation] of [0, 1, 0].entries()) {
      const time = 0.5;
      const modulation = engine.modulate(time, { ...field, correlation });
      const { values: drive } = vm.controls(time, { modulation });
      const { vars } = vm[path]({ time, frame, fps: 60, drive });
      assert.equal(vars.q19, correlation);
      vm.comp.bind(gl, pipeline, vars, w, h);
      // Nine timing and audio scalars precede the 32 shared registers.
      assert.deepEqual(
        uniforms.slice(9, 41),
        Float32Array.from({ length: 32 }, (_, i) => vars['q' + (i + 1)])
      );
      const { main, soft } = vm.capture(blank);
      red.push(vm.comp.render(vars, w, h, main, soft)[0]);
      const simd = vm.comp.wide(vars, w, h, main, soft)[0];
      assert.ok(Math.abs(simd - red[frame]) <= 1);
    }
    assert.ok(red[1] > red[0] + 30, path);
    assert.equal(red[2], red[0], path);
  }
});
