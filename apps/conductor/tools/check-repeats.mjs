// Optional PCM integration check. Needs ffmpeg on PATH, no network or sound output.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from './project.mjs';

const file = name => new URL('../' + name, import.meta.url);
const engine = await makeEngine(
  readFileSync(file('dist/mleko.wasm')),
  JSON.parse(readFileSync(file('assets/track.json')))
);
const { source, ...project } = loadProject(engine, file('Refrain.mleko'));
function compile(text) {
  const score = engine.compile(text, project);
  assert(score.ok, score.message);
  return score;
}

const sampleRate = 48000;
const decoder = spawn('ffmpeg', [
  '-v', 'error', '-i', fileURLToPath(file('assets/loop.mp3')),
  '-f', 'f32le', '-ar', String(sampleRate), '-ac', '2', 'pipe:1'
], { stdio: ['ignore', 'pipe', 'inherit'] });
const chunks = [];
decoder.stdout.on('data', chunk => chunks.push(chunk));
const [status] = await once(decoder, 'close');
assert.equal(status, 0, 'Unable to decode loop.mp3');
const decoded = Buffer.concat(chunks);
const pcm = new Float32Array(decoded.buffer, decoded.byteOffset, decoded.length / 4);
const channels = [0, 1].map(side =>
  Float32Array.from({ length: pcm.length / 2 }, (_, i) => pcm[2 * i + side])
);
async function analyse(data) {
  const map = await engine.scan({
    length: data[0].length, numberOfChannels: data.length, sampleRate,
    getChannelData: i => data[i],
  });
  engine.setStructure(map);
  return map;
}

const score = compile(source);
const { grid, duration } = await analyse(channels);
const returns = engine.refrains();
assert.deepEqual(returns.map(r => [r.from, r.at]), [[0, 16], [32, 48]]);
for (const r of returns) {
  const middle = engine.recallAt((r.start + r.end) / 2);
  assert(Math.abs(middle.sourceTime - (r.sourceStart + r.sourceEnd) / 2) < 1e-6);
  assert.equal(middle.weight, score.refrain.mix);
  assert.equal(engine.recallAt(r.end), null);
}

// Use the original score and a mix-off draft at identical musical positions.
const dry = engine.check(source.replace('visuals(mix: 1','visuals(mix: 0'), project);
assert(dry.ok, dry.message);
assert.equal(engine.refrains(dry), returns);
const neutral = Object.freeze({trance:0,techno:0,metal:0,other:1});
const timeline = engine.styleTimeline();
const near = (a,b) => assert(Math.abs(a-b)<1e-8, a+' != '+b);
let checks = 0;
for (const item of [...returns].reverse()) {
  for (const delta of [7.5, 1, 0.25, 4, 0.5, 0, 7, 3.75, 4]) {
    const t = timeline.secondsAt(item.at + delta);
    const original = timeline.secondsAt(item.from + delta);
    const live = engine.motionAt(t, dry);
    const past = engine.motionAt(original, dry);
    const layout = engine.motionAt(t);
    const recall = engine.recallAt(t);
    const w = recall.weight;
    near(recall.sourceTime, original);
    near(recall.phase, delta/item.beats);
    assert(!live.replay);
    if (w) {
      const voices = layout.replay.memory.ensemble;
      assert.equal(voices.length, 3);
      for (let i=0; i<voices.length; i++) {
        const a = voices[i], b = past.ensemble[i];
        a.weights.forEach((v,j) => near(v,b.weights[j]));
        near(a.flight,b.flight);
        near(a.cue.abstract,b.cue.abstract);
        near(a.placement.x,b.placement.x);
      }
    }
    const music = score.milkRuntime.controls(t).music;
    near(music.time,t);
    near(music.morph,w*past.phase + (1-w)*live.phase);
    near(music.flight,w*past.flight + (1-w)*live.flight);
    near(music.abstract,w*past.cue.abstract + (1-w)*live.cue.abstract);
    const mix = engine.blendAt(t,neutral);
    const first = engine.blendAt(original,neutral,dry);
    const current = engine.blendAt(t,neutral,dry);
    for (const k of Object.keys(neutral)) near(mix[k],w*first[k] + (1-w)*current[k]);
    checks++;
  }
}
assert.equal(engine.current,score);
assert(Object.isFrozen(returns) && returns.every(Object.isFrozen));

// Change just the DSL. A strict cutoff should suppress both similar phrases.
const strict = source.replace(/threshold: 0\.\d+/, 'threshold: 0.98');
assert.equal(compile(strict).refrain.threshold, 0.98);
const strictReturns = engine.refrains();
assert.deepEqual(strictReturns, []);

// Positive control. Reuse 4 seconds of the same recording at half gain after
// another 4 seconds of different material. Use a fixed grid for exact alignment.
compile(strict.replace('origin: auto', 'origin: 0s, tempo: 120bpm'));
const fixture = channels.map(channel => {
  const data = channel.slice(0, 12 * sampleRate);
  for (let i = 0; i < 4 * sampleRate; ++i) data[8 * sampleRate + i] = 0.5 * channel[i];
  return data;
});
await analyse(fixture);
const control = engine.refrains();
assert.notEqual(engine.refrains(score),returns);
assert(engine.refrains(score).every(r=>r.end<=12));
assert.deepEqual(control.map(r => [r.from, r.at]), [[0, 16]]);
assert(control[0].similarity > 0.99);
console.log(JSON.stringify({
  score: 'Refrain.mleko', recording: 'assets/loop.mp3', sampleRate, duration,
  grid, policy: score.refrain, returns, strictReturns, halfGainControl: control,
  verifiedPoseStyleAndConductorSamples: checks,
}, null, 2));
