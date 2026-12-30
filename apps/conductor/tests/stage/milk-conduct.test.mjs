import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../../src/engine.mjs';
import { milkCore } from '../../src/milk/core.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const build = () => makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const midway = read('Midway.mleko').toString();
const lacquer = read('Lacquer.mleko').toString();
const standalone = lacquer.replace(
  '  source song',
  `  source sky : Milk.Preset = milk("Sky.milk") {
    frame : Milk.Frame = """
      q4=q1+decay; decay=0.11; q1=-9;
    """
  }
  conduct(sky) {
    q1 : Number = beat
    feedback.decay : Milk.Decay = energy * 2
    on drop { feedback.decay : Milk.Decay = strength }
  }
  source song`
);
const track = () => ({
  duration: 25,
  energy: new Float32Array(250).fill(0.65),
  events: [
    { kind: 'buildup', time: 2, end: 8, confidence: 0.87, bpm: 120 },
    { kind: 'drop', time: 8, confidence: 0.95, bpm: 100 },
    { kind: 'breakdown', time: 16, confidence: 1, bpm: 130 },
  ],
});
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, x + ' vs ' + y);
function compile(e, source = midway) {
  const p = e.compile(source);
  assert.ok(p.ok, p.message);
  return p;
}
function frame(vm, time, idx = 0) {
  const s = new Float32Array(512);
  const audio = vm.audio(s, s, 1 / 60);
  return vm.step({ ...audio, time, frame: idx, fps: 60, progress: time / 25 });
}
test('one beat clock and one flight envelope survive jumps, tempo changes and replacement', async () => {
  const e = await build();
  const p = compile(e);
  const vm = p.milkRuntime;
  assert.equal(p.milkLayer, true);
  near(p.milkLayerOpacity, 0.72);
  e.setStructure(track());
  near(e.musicalBeat(8), 16);
  near(e.musicalBeat(9.5), 18.5);
  near(e.musicalBeat(16), 16 + (8 * 100) / 60);
  near(vm.controls(9.5).music.sectionBeat, 2.5);
  const saved = vm.controls(8.37);
  for (const t of [10, 23, 6, 8.37, 8, 0, 13.3, 9.5, 15.95, 16]) {
    const state = vm.controls(t);
    const swarm = e.swarm(e.musicalBeat(t), 0, -1, { time: t });
    near(state.values.q25, swarm.flight);
    near(state.values.q26, swarm.cue.abstract);
    near(state.values.q29, e.musicalBeat(t));
    near(state.music.cuePhase, swarm.cue.progress);
  }
  assert.deepEqual(vm.controls(8.37), saved);
  near(vm.controls(18, { manualAbstract: 0.36 }).values.q26, 0.36);
  assert.throws(() => vm.controls(NaN), /time/);
  e.setStructure(null);
  assert.equal(vm.controls(9.5).kind, 'intro');
  near(vm.controls(9.5).values.q25, 0);
  e.setStructure({ ...track(), events: [], tempo: 90 });
  near(e.musicalBeat(10), 15);
});
test('real Midway EEL receives live typed controls without modifying its Milk archive', async () => {
  const e = await build();
  e.setStructure(track());
  const p = compile(e);
  const vm = p.milkRuntime;
  const original = milkCore.exportMilk(p.milk);
  vm.reset(160, 90);
  const { vars, shapes } = frame(vm, 9.5);
  for (const k of ['q6', 'q25', 'q31']) near(vars[k], 1);
  near(vars.decay, 0.74 + 0.026 * 0.95);
  near(vars.rot, 0.0134);
  near(vars.q14, 18.5);
  assert.ok(shapes.length);
  const later = frame(vm, 19, 1).vars;
  near(later.q6, 0);
  near(later.q32, 1);
  assert.ok(later.q5 > 0.9);
  assert.deepEqual(milkCore.exportMilk(p.milk), original);
  const input = read('examples/Afterglow.milk');
  const text = milkCore.importScore(input, 'Test.milk', midway, { programs: true });
  const replacement = compile(e, text);
  assert.equal(replacement.milk.name, 'backdrop');
  assert.deepEqual(Buffer.from(milkCore.exportMilk(replacement.milk)), input);
});
test('no entity layer is necessary, bounded controls bookend frame code', async () => {
  const e = await build();
  const p = compile(e, standalone);
  const vm = p.milkRuntime;
  assert.equal(p.milkLayer, false);
  const map = track();
  map.events[0].confidence = 0.42;
  e.setStructure(map);
  assert.equal(vm.controls(4).kind, 'intro');
  vm.reset(96, 48);
  const a = frame(vm, 3).vars;
  near(a.decay, 1);
  near(a.q1, 5);
  near(a.q4, 6);
  const b = frame(vm, 9.5, 1).vars;
  near(b.decay, 0.95);
  near(b.q4, b.q1 + 0.95);
  e.setStructure(null);
  near(frame(vm, 9.5, 2).vars.decay, 0);
});
test('invalid connections and unbound cue inputs fail at the source and keep the running score', async () => {
  const e = await build();
  const accepted = compile(e);
  for (const [change, message] of [
    ['q33 : Number = beat', /q32/],
    ['q1 : Milk.Decay = beat', /Number/],
    ['q1 : Number = typo', /Unknown musical/],
    ['q1 : Number = flight', /choreograph/],
    ['q1 : Number = beat q1 : Number = time', /Duplicate/],
    ['transform.rotation : Milk.Decay = beat', /Milk.Radians/],
    ['texture.wrap : Milk.WrapMode = 1', /numeric Milk/],
    ['transform.rotation : Milk.Radians = abstract', /choreograph/],
    ['feedback.decay : Milk.Decay = 1.5', /constant/],
  ]) {
    const bad = e.compile(standalone.replace('q1 : Number = beat', change));
    assert.equal(bad.ok, false, change);
    assert.match(bad.message, message);
    assert.ok(bad.offset > 0 && bad.line > 1);
    assert.equal(e.current, accepted);
  }
  for (const [header, message] of [
    ['conduct(sky, layer: true)', /choreograph/],
    ['conduct(sky, opacity: 0.5)', /layer/],
    ['conduct(unknown)', /Milk.Preset/],
  ]) {
    assert.match(e.compile(standalone.replace('conduct(sky)', header)).message, message);
    assert.equal(e.current, accepted);
  }
  const missing = midway.replace(/    on buildup \{\n      morph[^}]*\}\n/, '');
  assert.match(e.compile(missing).message, /matching on buildup/);
  assert.equal(e.current, accepted);
});

test('all 40 nominal frame targets and all 32 shared registers reach the real VM', async () => {
  const e = await build();
  const numeric = milkCore.catalogue.filter(
    (f) => f.register && f.slot === null && f.contexts.includes('frame') && f.kind === 'number'
  );
  assert.equal(numeric.length, 40);
  const body = [
    ...numeric.map((f) => f.path + ' : ' + f.type + ' = touch'),
    ...Array.from({ length: 32 }, (_, i) => 'q' + (i + 1) + ' : Number = air'),
  ].join('\n    ');
  const score = standalone.replace(
    /conduct\(sky\) \{[\s\S]*?\n  \}/,
    'conduct(sky) {\n    ' + body + '\n  }'
  );
  const vm = compile(e, score).milkRuntime;
  vm.reset(96, 48);
  const { vars } = vm.step({ time: 0.5, frame: 0, fps: 60, touch: 0.625, air: 0.75 });
  for (const f of numeric)
    near(vars[f.register], Math.min(f.max ?? 1e7, Math.max(f.min ?? -1e7, 0.625)));
  for (let i = 1; i <= 32; i++) near(vars['q' + i], 0.75);
});
test('a section-only override releases to the underlying frame code and has a finite budget', async () => {
  const e = await build();
  const text = standalone.replace('feedback.decay : Milk.Decay = energy * 2', '');
  const vm = compile(e, text).milkRuntime;
  e.setStructure(track());
  vm.reset(96, 48);
  near(frame(vm, 9.5).vars.decay, 0.95);
  near(frame(vm, 18, 1).vars.decay, 0.11);
  near(frame(vm, 0, 2).vars.decay, 0.11);
  const heavy = Array.from(
    { length: 14 },
    (_, i) => 'q' + (i + 1) + ' : Number = ' + Array(40).fill('beat').join('+')
  ).join('\n');
  assert.match(e.compile(text.replace('q1 : Number = beat', heavy)).message, /512 operations/);
});
