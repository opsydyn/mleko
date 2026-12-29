// Compare the exact Fitted master from a previous Motion export with a new
// one. Keep PCM intact: the export worker already matched each entire pass.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { panel } from './panel.mjs'
import { measure } from './render.js'

const previous = process.argv[2]
if (!previous) throw new Error('Pass the original Pressure-Motion.zip as the first argument.')
const load = path => unzipSync(readFileSync(path), {
  filter: f => /^(Saw|Square)\/(Pressure[^/]+|levels\.json)$/.test(f.name) && f.originalSize < 2_000_000,
})
const a = load(previous)
const b = load('dist/Pressure-Motion.zip')
const frames = 649014
const tracks = []
const waves = []
const files = {}
const report = []

function read(track) {
  const wav = Buffer.from(track)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(wav.readUInt16LE(20), 1)
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt32LE(24), 48000)
  assert.equal(wav.readUInt16LE(34), 24)
  assert.equal(wav.toString('ascii', 36, 40), 'data')
  assert.equal(wav.readUInt32LE(40), frames * 3)
  assert.equal(wav.length, frames * 3 + 44)
  return wav
}

for (const wave of ['Saw', 'Square']) {
  const from = (pack, file) => pack[wave + '/' + file]
  for (const file of ['Pressure.line.json', 'Pressure.motion.json', 'Pressure-A-Direct-' + wave + '.wav']) {
    assert.ok(from(a, file) && Buffer.from(from(a, file)).equals(from(b, file)), 'Changed input or Direct reference: ' + file)
  }
  const pair = [a, b].map((pack, index) => {
    const { levels, rate, frames: count } = JSON.parse(strFromU8(from(pack, 'levels.json')))
    assert.equal(rate, 48000)
    assert.equal(count, frames)
    assert.equal(levels[1].name, 'Pressure-B-Fitted-' + wave + '.wav')
    const wav = read(from(pack, levels[1].name))
    const data = wav.subarray(44)
    const voice = index ? 'B-Revised' : 'A-Previous'
    const name = wave + '/Pressure-' + voice + '-' + wave + '.wav'
    files[name] = wav
    tracks.push(data.toString('base64'))
    const pcm = new Float32Array(frames)
    const low = Array(800).fill(0)
    const high = Array(800).fill(0)
    for (let i = 0; i < frames; i++) {
      const sample = pcm[i] = data.readIntLE(3 * i, 3) / 8388608
      const col = Math.floor(i * low.length / frames)
      low[col] = Math.min(low[col], sample)
      high[col] = Math.max(high[col], sample)
    }
    const { lufs, peakDbfs } = measure(pcm)
    assert.ok(Math.abs(lufs + 22) < 0.04 && peakDbfs < -1.49)
    report.push({ name, lufs, peakDbfs, rate, frames })
    const scale = x => +(x / 0.75).toFixed(4)
    waves.push({ low: low.map(scale), high: high.map(scale) })
    return wav
  })
  assert.ok(!pair[0].equals(pair[1]), 'Choose an earlier Fitted revision.')
  const reel = Buffer.concat([pair[0], pair[1].subarray(44)])
  reel.writeUInt32LE(reel.length - 8, 4)
  reel.writeUInt32LE(reel.length - 44, 40)
  files['Pressure-Resonance-' + wave + '-AB.wav'] = reel
}
files['levels.json'] = Buffer.from(JSON.stringify(report, null, 2))
writeFileSync('dist/Pressure-Resonance-AB.zip', zipSync(files, {level: 0}))
await panel('audition.ts', 'Pressure Motion · Matched A/B', 'dist/Pressure-Resonance.html', {
  __EVOLUTION__: 'false', __PCM__: JSON.stringify(tracks), __WAVES__: JSON.stringify(waves), __FRAMES__: String(frames),
})
console.log('Identical input and Direct masters. Matched A then B at frame', frames)
