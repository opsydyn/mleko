// Optional recording regression. Examine ten overlapping cuts of the same
// project MP3, without encoding, playing, saving or downloading audio.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from '../tools/project.mjs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const engine = await makeEngine(
  readFileSync('dist/mleko.wasm'),
  JSON.parse(readFileSync('assets/track.json'))
);
const { source, ...options } = loadProject(engine, 'Relay.mleko');
const score = engine.compile(source, options);
assert.ok(score.ok, score.message);
const samples = [];
for (const cut of [0, 0.12, 1.9, 2.4, 3.58, 4.1, 5.32, 6.99, 7.2, 10.92]) {
  const ff = (args, input) =>
    execFileSync('ffmpeg', ['-loglevel', 'error', ...args], { input, maxBuffer: 16000000 });
  const mp3 = cut
    ? ff([
        '-ss',
        String(cut),
        '-i',
        'assets/loop.mp3',
        '-map_metadata',
        '-1',
        '-c:a',
        'copy',
        '-f',
        'mp3',
        'pipe:1',
      ])
    : readFileSync('assets/loop.mp3');
  const bytes = ff(
    ['-f', 'mp3', '-i', 'pipe:0', '-f', 'f32le', '-ar', '48000', '-ac', '2', 'pipe:1'],
    mp3
  );
  const buffer = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const map = await engine.scan({
    length: buffer.length / 2,
    sampleRate: 48000,
    numberOfChannels: 2,
    getChannelData: (i) => buffer.filter((_, k) => k % 2 === i),
  });
  engine.setStructure(map);
  const timeline = engine.styleTimeline();
  const { origin, bpm, confidence, entries } = timeline;
  const lead = entries[4].time,
    drop = entries[5].time;
  assert.ok(Math.abs(bpm - 134) < 1, 'Unstable rate after trim of ' + cut + ' seconds: ' + bpm);
  assert.notEqual(drop, null);
  assert.notEqual(lead, null);
  assert.ok(Math.abs(timeline.beatAt(drop) - timeline.beatAt(lead) - 4) < 1e-8);
  assert.ok(
    Math.abs(drop + cut - 14.32) < 0.18,
    'Unexpected section time ' + drop + ' after ' + cut
  );
  samples.push({ cut, bpm, origin, confidence, lead, drop });
}
console.log(JSON.stringify(samples, null, 2));
