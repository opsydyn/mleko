// Compare the saved editor download and the local sample run, independently
// of the UI session that created the score. Run after tests/scene.py.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createScoreArchive } from '../src/archive.mjs';
import { makeEngine } from '../src/engine.mjs';
import { createSceneClock } from '../src/scene-clock.mjs';
import { arrangeSections } from '../src/choreography/structure.mjs';
import { createPatchPorts } from '../src/patch-ports.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const files = await createScoreArchive().unpack(new Uint8Array(read('dist/Moire-Aurora.zip')));
const filename = 'Moire.mleko';
const source = files[filename],
  options = { filename, files };
const plan = engine.compile(source, options);
assert.ok(plan.ok, plan.message);
const names = createPatchPorts(engine, source, options, plan).entities.map((row) => row.name);
const clock = createSceneClock(arrangeSections);
const trace = clock.trace(JSON.parse(read('examples/Agent-run.json')));
const observed = [];
let comparisons = 0,
  maxError = 0;
// The end time uses two equivalent floating-point expressions. Check every
// discrete choice exactly, and bound the rounding error on interpolated values.
function compare(a, b) {
  if (typeof a !== 'number') return assert.equal(a, b);
  maxError = Math.max(maxError, Math.abs(a - b));
  assert.ok(maxError < 1e-12, 'Preview exceeded tolerance: ' + maxError);
}
for (const bpm of [90, 120, 134, 173]) {
  const run = clock.schedule(plan.swarm.timeline, bpm, trace);
  assert.equal(run.length, 44);
  engine.setStructure({
    events: run.sample(0).track.events,
    tempo: bpm,
    duration: (run.length * 60) / bpm,
  });
  const heap = engine.wasm.memory.buffer.byteLength;
  for (let i = 0; i <= run.length * 64; i++) {
    const beat = i / 64;
    const { time, block, track } = run.sample(beat);
    const preview = engine.previewCue(plan, track, beat, { time });
    const live = engine.swarm(beat, 0, -1, { time });
    for (const k of ['index', 'next']) assert.equal(preview[k], live[k]);
    for (const k of ['phase', 'flight']) compare(preview[k], live[k]);
    compare(preview.cue.abstract, live.cue.abstract);
    for (const k of ['kind', 'count', 'spread', 'twist', 'member'])
      assert.equal(preview.cue[k], live.cue[k]);
    comparisons++;
    if (bpm === 120 && [6.5, 8.75, 20.75, 39, 42, 44].includes(beat)) {
      observed.push({
        beat,
        agent: block.agent,
        action: live.cue.kind,
        from: names[live.index],
        to: names[live.next],
        members: live.cue.count,
        flight: live.flight,
      });
    }
  }
  assert.equal(engine.wasm.memory.buffer.byteLength, heap);
}
assert.equal(observed[0].to, 'aurora');
assert.equal(observed[1].from, 'aurora');
assert.equal(observed[1].members, 96);
assert.equal(observed[3].members, 184);
assert.equal(observed[3].flight, 0.875);
assert.equal(observed[4].flight, 0.5);
assert.equal(observed[5].to, 'aurora');
assert.equal(observed[5].flight, 0);
console.log(
  JSON.stringify(
    { comparisons, maxError, beats: 44, tempos: [90, 120, 134, 173], observed },
    null,
    2
  )
);
