// Run from the unified project root:
//   node tests/parity.mjs
//   node tests/parity.mjs --json
// Rebuild the fixture ONLY from the two original projects:
//   node tests/parity.mjs --freeze ../lacquer-wasm ../taffeta-discovery
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const [mode, stagePath, weavePath] = process.argv.slice(2);
const freeze = mode === '--freeze';
assert.ok(freeze ? stagePath && weavePath : !mode || mode === '--json');
const project = new URL('../', import.meta.url);
const fixture = new URL('fixtures/parity.json', import.meta.url);
const folder = (dir) => pathToFileURL(resolve(dir) + sep);
const stage = freeze ? folder(stagePath) : project;
const weave = freeze ? folder(weavePath) : new URL('weave/', project);
const read = (root, path) => readFileSync(new URL(path, root));
const score = (name) =>
  read(freeze && name === 'Taffeta' ? weave : stage, name + '.mleko').toString();

const { makeEngine } = await import(new URL('src/engine.mjs', stage));
const { makeEntityMesh } = await import(new URL('src/entity/geometry.mjs', stage));
const data = JSON.parse(read(stage, 'assets/track.json'));
const engine = await makeEngine(read(stage, freeze ? 'dist/lacquer.wasm' : 'dist/mleko.wasm'), data);

// Only the opt-in fixture writer can instantiate a second module.
async function referenceWeave() {
  const { instance } = await WebAssembly.instantiate(read(weave, 'dist/taffeta.wasm'), {});
  const wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  const { createScore } = await import(new URL('src/score.mjs', weave));
  return { wasm, compile: createScore(wasm) };
}
const taffeta = freeze ? await referenceWeave() : engine;
const { wasm } = taffeta;
assert.ok(wasm.memory instanceof WebAssembly.Memory);
function compile(name) {
  const fabric = name === 'Taffeta';
  const host = fabric ? taffeta : engine;
  const plan = host.compile(score(name));
  assert.ok(plan.ok, name + ' ' + plan.message);
  if (!freeze) {
    assert.equal(plan.kind, fabric ? 'weave' : 'stage');
    assert.equal(engine.current, plan);
    assert.equal(engine.wasm, wasm);
    if (fabric) return plan.weave;
  }
  return plan;
}

// Hash the full borrowed Wasm view immediately, before the next draw reuses it.
function geometry(view) {
  assert.ok(view instanceof Float32Array && view.length > 0 && view.every(Number.isFinite));
  return { floats: view.length, sha256: createHash('sha256').update(view).digest('hex') };
}

// Twelve isolated unit impulses exercise live capture and circular replacement.
function liveBank() {
  const frames = 6 * data.sr;
  const hop = new Float32Array(480);
  engine.beginInput(frames);
  for (let at = 0; at < frames; at += hop.length) {
    hop[21] = at % (data.sr / 2) === 0 ? 1 : 0;
    engine.analyse(hop, hop, at);
  }
  const [bpm, confidence, , , count, newest] = engine.listening;
  const cuts = Array.from({ length: 9 }, (_, key) => {
    const [{ offset, size }] = engine.pluck(key, frames - 1);
    assert.ok(size > 0 && offset + size <= frames);
    return [offset, size];
  });
  engine.beginInput(0);
  return { bpm, confidence, count, newest, cuts };
}

function surface(name) {
  const plan = compile(name);
  const { title, rows, paper, ground, accent, cast, object, feedback, phrase } = plan;
  const [sample] = data.kicks[3];
  const frame = engine.frame(sample);
  frame[21] = 0.41;
  frame[23] = 0.5;
  const mesh = geometry(engine.mesh(64));
  assert.equal(mesh.floats, 2 * 65 * (rows + 1));
  return {
    title, rows, paper, ground, accent, cast, object, feedback, phrase,
    frame: [...frame], mesh, pins: [...engine.pins],
    taps: engine.pluck(0, 0),
    pose: [...engine.dance(2.375, 1, frame[18], 0.4, 0.5)],
    live: liveBank(),
  };
}

function midway() {
  const plan = compile('Midway');
  const vm = plan.milkRuntime;
  const models = plan.swarm.forms.map((form) => form.model && makeEntityMesh(form.model));
  engine.setStructure({
    duration: 25,
    energy: new Float32Array(250).fill(0.65),
    events: [
      { kind: 'buildup', time: 2, end: 8, confidence: 0.87, bpm: 120 },
      { kind: 'drop', time: 8, confidence: 0.95, bpm: 100 },
      { kind: 'breakdown', time: 16, confidence: 1, bpm: 130 },
    ],
  });
  vm.reset(160, 90);
  const silence = new Float32Array(512);
  const cues = [2.75, 8.37, 9.5, 13.3, 19].map((time, frame) => {
    const beat = engine.musicalBeat(time);
    const { index, next, phase, flight, cue } = engine.swarm(beat, 0, -1, { time });
    const { vars, shapes, mesh } = vm.step({
      ...vm.audio(silence, silence, 1 / 60), time, frame, fps: 60, progress: time / 25,
    });
    // Both layers must see the same section clock and choreography envelope.
    for (const [actual, expected] of [[vars.q25, flight], [vars.q26, cue.abstract], [vars.q29, beat]])
      assert.ok(Math.abs(actual - expected) < 1e-6);
    assert.ok(shapes.length > 0);
    const form = plan.swarm.forms[index];
    const pose = models[index].pose({ time, beat, flight }, [0.2, 0.5, 1]);
    assert.ok(pose.every(Number.isFinite));
    const shapesXYR = new Float32Array(shapes.flatMap(({ x, y, rad }) => [x, y, rad]));
    return {
      time, beat, index, next, phase, flight, kind: cue.kind, count: cue.count,
      abstract: cue.abstract, decay: vars.decay, rotation: vars.rot,
      model: form.model.name, parts: models[index].parts, origin: [pose[3], pose[7], pose[11]],
      section: [vars.q30, vars.q31, vars.q32], shapes: shapes.length,
      shapesXYR: geometry(shapesXYR), mesh: geometry(mesh),
    };
  });
  engine.setStructure(null);
  return { title: plan.title, opacity: plan.milkLayerOpacity, cues };
}

// Numeric test vectors only. Impulses, a DC step and a phase reversal exercise
// beat, transient and both width-change paths without playback or audio files.
function vectors() {
  const frames = 280000;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 1700; i < 96000; i += 4000) left[i] = right[i] = 1;
  for (const i of [98097, 126702, 159212]) {
    left[i] = 1;
    right[i] = 0.5;
  }
  left.fill(0.25, 168000);
  right.fill(0.25, 168000);
  right.fill(-0.25, 200000, 240000);
  return { left, right, rate: 8000, frames };
}

async function fabricRuntime() {
  const load = (name) => import(new URL('src/' + name + '.mjs', weave));
  const { createAnalysis } = await load('analysis');
  const { createBank } = await load('bank');
  const { createFeatures } = await load('features');
  const { createDiscovery } = await load('discovery');
  const { createWeave } = await load('weave');
  const discovery = createDiscovery(wasm, createFeatures(wasm));
  const analysis = createAnalysis(wasm);
  const bank = createBank(analysis, discovery);
  const renderer = createWeave(wasm);
  return async () => {
    const plan = compile('Taffeta');
    const song = vectors();
    song.discovery = await discovery.scan(song);
    const items = bank.prepare(song, plan);
    assert.equal(items.length, 9);
    assert.equal(new Set(items.map((item) => item.at)).size, 9);
    const pearls = items.map(({ at, length, reason, power, corr, ratio, fold, peak }) => {
      const { kind, event, bpm } = reason;
      assert.ok(event >= at && event < at + length && at + length <= song.frames);
      return { kind, event, bpm: bpm ?? null, at, length, power, corr, ratio, fold, peak };
    });
    const change = items.find((item) => item.reason.kind === 'widen');
    const monitors = [plan.mode, plan.hold].map((mode) => {
      const shape = renderer.shape(plan, change, mode);
      const mesh = geometry(renderer.draw(shape.data, plan.threads, 0.375));
      assert.equal(mesh.floats, plan.threads * renderer.columns * 4);
      return { mode, matrix: analysis.matrix(mode), mesh };
    });
    return { plan, pearls, monitors };
  };
}

// Exercise switching back after both runtime workspaces have been allocated.
const Ice = surface('Ice');
const renderFabric = await fabricRuntime();
const Taffeta = await renderFabric();
const Lacquer = surface('Lacquer');
const Midway = midway();
assert.deepEqual(await renderFabric(), Taffeta);
assert.deepEqual(surface('Ice'), Ice);

// Retain 12 significant digits for JS scalar calculations, exact Wasm mesh bytes.
const json = JSON.stringify({ Ice, Lacquer, Midway, Taffeta }, (key, value) => {
  if (typeof value !== 'number') return value;
  assert.ok(Number.isFinite(value), key);
  return Number(value.toPrecision(12));
}, 2) + '\n';
if (freeze) {
  writeFileSync(fixture, json);
  console.log('Saved reference measurements to ' + fixture.pathname);
} else {
  assert.deepEqual(JSON.parse(json), JSON.parse(readFileSync(fixture)));
  if (mode === '--json') process.stdout.write(json);
  else console.log('Parity passed for Ice, Lacquer, Phantom Midway and Taffeta in one Wasm instance.');
}
