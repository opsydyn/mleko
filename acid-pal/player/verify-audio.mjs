import assert from 'node:assert/strict'
import { strToU8 } from 'fflate'
import { wave } from './render.js'

// Verify the untrimmed native PCM first, then the actual matched studio export.
export function verifyAudio(api, files, meta, label, serialized, native, i) {
  const offset = native.indexOf('data') + 8
  const n = meta.frames
  assert.equal(native.readUInt32LE(offset - 4), n * 3)
  const bytes = strToU8(serialized)
  const input = api.input_bytes(bytes.length)
  new Uint8Array(api.memory.buffer, input, bytes.length).set(bytes)
  const pointer = api.audition(n)
  assert.ok(pointer)
  const midi = new Uint8Array(api.memory.buffer, api.audition_midi(), api.midi_len())
  assert.equal(Buffer.compare(midi, files[label + '.mid']), 0, label + ' MIDI export differs')
  const raw = new Float32Array(api.memory.buffer, pointer, n)
  // Match hound's native input exactly: f32 multiplication, half away from zero.
  const pcm = Buffer.alloc(n * 3)
  for (let k = 0; k < n; k++) {
    const v = Math.fround(raw[k] * 8388607)
    pcm.writeIntLE(Math.sign(v) * Math.round(Math.abs(v)), k * 3, 3)
  }
  assert.equal(pcm.compare(native.subarray(offset, offset + pcm.length)), 0, label + ' raw PCM differs')
  const trim = 10 ** (meta.levels[i].gainDb / 20)
  const audio = raw.map((x) => x * trim)
  const matched = wave(audio, 0)
  assert.equal(Buffer.compare(matched, files[label + '.wav']), 0, label + ' matched export differs')
  console.log(meta.branch, label, '·', n, 'identical raw 24-bit frames · matched WAV and MIDI verified')
  return audio
}
