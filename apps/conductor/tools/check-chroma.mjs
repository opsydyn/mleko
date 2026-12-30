// Optional integration check using only the existing local recording.
// FFmpeg (with rubberband enabled) pipes its analysis samples into memory.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createChroma } from '../src/chroma.mjs';

export function chromaHarness() {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(
    readFileSync(new URL('../dist/mleko.wasm', import.meta.url)))).exports;
  wasm.__wasm_call_ctors?.();
  const blocks = [];
  function refresh() {
    for (const b of blocks) b.view = new b.Type(wasm.memory.buffer,b.ptr,b.size);
  }
  function reserve(Type,size) {
    const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT,16) >>> 0;
    assert(ptr);
    const block = {ptr, Type, size};
    blocks.push(block);
    refresh();
    return block;
  }
  return { analyse: createChroma(wasm,reserve,refresh), wasm, blocks };
}

async function decode(semitones, rate) {
  const track = fileURLToPath(new URL('../assets/loop.mp3',import.meta.url));
  const filter = semitones ? ['-af','rubberband=pitch=' + 2**(semitones/12)] : [];
  const decoder = spawn('ffmpeg',[
    '-v','error','-i',track,...filter,'-ar',String(rate),'-ac','1','-f','f32le','pipe:1'
  ],{stdio:['ignore','pipe','inherit']});
  const chunks = [];
  decoder.stdout.on('data', chunk => chunks.push(chunk));
  const [status] = await once(decoder,'close');
  assert.equal(status,0,'Unable to analyse the recording with FFmpeg');
  const pcm = Buffer.concat(chunks);
  return new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4);
}

// Compare aligned frames before any phrase search or similarity threshold.
// Cosine is a dot product because the rows have unit norm.
function compare(a,b,expected) {
  const frames = Math.min(a.length,b.length)/12;
  const scores = Array(12).fill(0);
  for (let t = 0; t < frames; t++)
    for (let i = 0; i < 12; i++)
      for (let s = 0; s < 12; s++)
        scores[s] += a[t*12+i] * b[t*12+(i+s)%12] / frames;
  const cosine = scores[(expected+12)%12];
  const next = Math.max(...scores.filter((_,s) => s !== (expected+12)%12));
  assert(cosine > 0.8 && cosine - next > 0.25);
  return {expected, frames, cosine, next};
}

if (import.meta.main) {
  const {analyse} = chromaHarness();
  const source = await decode(0,48000);
  const pitch = analyse(source,null,48000);
  const opposed = analyse(source,source.map(x => -x),48000);
  const gain = analyse(source.map(x => x*0.25),null,48000);
  const cases = [];
  for (let s = -5; s <= 6; s++) {
    const rate = s === 0 ? 44100 : 48000;
    const other = analyse(await decode(s,rate),null,rate);
    cases.push(compare(pitch,other,s));
  }
  console.log(JSON.stringify({file:'assets/loop.mp3', cases,
    opposedStereo:compare(pitch,opposed,0), quarterGain:compare(pitch,gain,0)},null,2));
}
