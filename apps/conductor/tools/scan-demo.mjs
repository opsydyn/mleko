// Optional PCM integration check. Needs ffmpeg on PATH, no network or sound output.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeEngine } from '../src/engine.mjs';
import { loadProject } from './project.mjs';

const file = name => new URL('../' + name, import.meta.url);
export async function scanDemo(entry) {
  const engine = await makeEngine(
    readFileSync(file('dist/mleko.wasm')),
    JSON.parse(readFileSync(file('assets/track.json')))
  );
  const { source, ...project } = loadProject(engine, file(entry));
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
  return {engine, source, project, compile, sampleRate, channels, analyse};
}
