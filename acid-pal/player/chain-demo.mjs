// An original performance of the project's Pressure Evolution score. All
// movements are sent to the same processor used by live pad gestures.
import { engine } from './chain-engine.ts'
import { pack } from './chain-pack.js'
import { unzipSync } from 'fflate'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const dir = process.env.ACID_PAL_DIST || 'dist'
mkdirSync(dir, { recursive: true })
const module = new WebAssembly.Module(
  readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
)
const api = engine(module)
api.input(readFileSync('../compositions/ap-001/pressure-evolution.json'), 0)
const order = [13, 13, 2, 4, 13, 2, 8, 14, 8, 8, 16, 15, 8, 6, 15, 9, 10, 15, 10, 7, 14, 6, 17, 11]
api.edit('0', { op: 'order', order })
const plan = api.info()
const cues = new Map([
  [2, [1, 6]],
  [5, [2, 10]],
  [7, [1, 4]],
  [9, [3, 0]],
  [14, [2, 15]],
  [17, [3, 0]],
  [21, [1, 18]],
  [23, [1, 19]],
])
const pcm = api.start(plan.rate, true)
const played = new Float32Array(plan.frames)
let before = 0
for (let pos = 0; pos < played.length; ) {
  const bar = api.stat(5)
  if (bar !== before) {
    before = bar
    if (cues.has(bar)) assert.ok(api.cue(...cues.get(bar)))
    if (bar === 21) for (let k = 0; k < 5; k++) api.control(k, -1)
  }
  const n = Math.min(256, played.length - pos)
  if (pos % 4096 === 0 && bar <= 20) {
    const t = pos / 80000
    const rise = Math.max(0, Math.min(1, (t - 3) / 12))
    const breath = (1 - Math.cos((t * Math.PI) / 2)) * 0.5
    for (const [i, v] of [
      137 * Math.pow(2, 2.3 * rise + 1.25 * breath + 0.25 * Math.sin(t * 3.2)),
      0.64 + 0.22 * rise + 0.08 * breath,
      0.2 + 0.25 * rise + 0.07 * breath,
      158 + 122 * breath + 145 * rise,
      0.79 + 0.18 * breath,
    ].entries()) {
      assert.ok(api.control(i, v))
    }
  }
  api.render(n)
  played.set(pcm.subarray(0, n), pos)
  pos += n
}
const bytes = api.take()
const replay = engine(module)
replay.input(bytes, 1)
const info = replay.info()
assert.deepEqual(
  info.order,
  [13, 13, 6, 4, 13, 10, 10, 4, 10, 8, 16, 15, 8, 6, 15, 15, 15, 15, 10, 7, 14, 18, 17, 19],
)
const copy = replay.start(48000, false)
for (let pos = 0; pos < played.length; pos += 509) {
  const n = Math.min(played.length - pos, 509)
  replay.render(n)
  assert.ok(copy.subarray(0, n).every((v, i) => Object.is(v, played[pos + i])))
}
const chunks = []
pack({ module, bytes, take: true }, (msg) => {
  if (msg.data) chunks.push(msg.data)
})
const zip = Buffer.concat(chunks)
const files = unzipSync(zip)
const save = (name, bytes) => writeFileSync(join(dir, name), bytes)
save('Pressure-Chain.zip', zip)
save('Pressure-Chain.wav', files['Performance.wav'])
save('Pressure-Chain.take.json', files['Performance.take.json'])
save('Pressure-Chain.json', files['Chain.json'])
save('Pressure-Chain.mid', files['Chain.mid'])
console.log(
  'Recorded ' + info.frames + ' frames, ' + info.moves + ' moves, replay matched every sample at 509 frames.',
  info.order.join(' '),
)

// A second, editable example uses only downbeat targets. The two middle
// pitches are reused, while the five controls follow the arrangement.
const ramp = engine(module)
ramp.input(readFileSync('../compositions/ap-001/pressure-evolution.json'), 0)
ramp.edit('0', { op: 'order', order: [13, 2, 13, 4, 10, 10, 8, 14] })
const points = [
  [1, 1, [128, 0.64, 0.31, 145, 0.76]],
  [1, 4, [542, 0.84, 0.55, 310, 0.97]],
  [4, 6, [1270, 0.94, 0.46, 480, 0.86]],
  [6, 8, [208, 0.74, 0.32, 215, 0.96]],
]
for (const [first, last, target] of points)
  ramp.edit(ramp.info().revision, { op: 'automate', first, last, target })
function loopExample(name, source, take, range) {
  const chunks = []
  pack({ module, bytes: source, take, range }, (msg) => {
    if (msg.data) chunks.push(msg.data)
  })
  const archive = Buffer.concat(chunks)
  const entries = unzipSync(archive)
  save(name + '.zip', archive)
  save(name + '.wav', entries['Loop.wav'])
  const wav = entries['Loop.wav']
  assert.ok(wav.subarray(44, 47).every((v) => v === 0))
  const meta = JSON.parse(new TextDecoder().decode(entries['Range.json']))
  assert.ok(wav.subarray(44 + 3 * meta.frames - 3, 44 + 3 * meta.frames).every((v) => v === 0))
  console.log(name, 'bars', range, 'at', meta.rate, 'Hz,', meta.frames, 'frames')
}
save('Pressure-Ramp.json', ramp.score())
loopExample('Pressure-Ramp', ramp.score(), false, [1, 8])
loopExample('Pressure-Chain-05-12', bytes, true, [5, 12])

// Keep every launch and the other four lanes. Arm a cutoff sweep on
// the first selected sample, then monitor and replay at different periods.
const punched = engine(module)
punched.input(bytes, 1)
const monitor = punched.punch(info.rate, 5, 12, 0)
const audible = new Float32Array(info.frames)
assert.ok(punched.control(0, 98))
const start = info.starts[4],
  end = info.starts[12]
for (let pos = 0; pos < info.frames; ) {
  if (pos > start && pos < end) {
    const bar = (8 * (pos - start)) / (end - start)
    const swell = (1 - Math.cos((bar * Math.PI) / 4)) * 0.5
    const pulse = (1 - Math.cos(bar * Math.PI * 2)) * 0.5
    assert.ok(punched.control(0, 98 * Math.pow(2, 3.5 * swell + 1.1 * pulse)))
  }
  const n = Math.min(997, info.frames - pos)
  punched.render(n)
  audible.set(monitor.subarray(0, n), pos)
  pos += n
}
assert.ok(audible.subarray(0, start).every((v, i) => Object.is(v, played[i])))
assert.ok(audible.subarray(start, end).some((v, i) => Math.abs(v - played[start + i]) > 0.1))
const candidate = punched.take()
const b = engine(module)
b.input(candidate, 1)
save('Pressure-Punch.take.json', candidate)
save('Pressure-Punch-Score.json', b.takeScore(5, 12))
const sound = b.start(info.rate, false)
for (let pos = 0; pos < info.frames; pos += 128) {
  b.render(128)
  assert.ok(sound.subarray(0, 128).every((v, i) => Object.is(v, audible[pos + i])))
}
console.log(
  'Punched cutoff at frames',
  start,
  'through',
  end - 1,
  'and replayed all',
  info.frames,
  'samples exactly.',
)
loopExample('Pressure-Punch-05-12', candidate, true, [5, 12])

// A continuous arrangement of the original Pressure bank. The four-bar
// cutoff gesture returns over different pitches and panel settings.
const sections = engine(module)
sections.input(bytes, 1)
sections.input(sections.takeScore(1, 24), 0)
const change = (edit) => sections.edit(sections.info().revision, edit)
for (const [first, last, name] of [
  [1, 4, 'Intro'],
  [5, 8, 'Build'],
  [9, 12, 'Drop'],
  [13, 16, 'Break'],
  [17, 20, 'Peak'],
  [21, 24, 'Outro'],
])
  change({ op: 'section', first, last, name })
for (const [first, last, target] of [
  [1, 1, [115, 0.65, 0.26, 140, 0.68]],
  [1, 4, [244, 0.79, 0.39, 245, 0.86]],
  [5, 5, [189, 0.71, 0.34, 186, 0.83]],
  [5, 7, [1210, 0.93, 0.41, 375, 0.97]],
  [8, 8, [410, 0.88, 0.53, 260, 0.89]],
  [9, 9, [720, 0.94, 0.43, 493, 0.98]],
  [9, 12, [1590, 0.81, 0.3, 178, 0.77]],
  [13, 13, [127, 0.57, 0.29, 135, 0.67]],
  [13, 16, [456, 0.96, 0.38, 325, 0.93]],
  [17, 17, [430, 0.9, 0.55, 430, 0.99]],
  [17, 20, [1900, 0.97, 0.47, 265, 0.94]],
  [21, 21, [1150, 0.88, 0.39, 405, 0.91]],
  [21, 24, [83, 0.67, 0.2, 110, 0.55]],
])
  change({ op: 'automate', first, last, target })
const phrase = sections.phrase(5, 8, 0)
change({ op: 'paste', first: 17, last: 20, phrase: new TextDecoder().decode(phrase) })
const stems = []
pack({ module, bytes: sections.score(), take: false, stems: true }, (msg) => {
  if (msg.data) stems.push(msg.data)
})
const stemZip = Buffer.concat(stems)
const stemFiles = unzipSync(stemZip)
save('Pressure-Sections.json', sections.score())
save('Pressure-Rise.phrase.json', phrase)
save('Pressure-Sections.zip', stemZip)
save('Pressure-Sections.wav', stemFiles['Chain.wav'])
console.log('Pressure Sections', sections.info().frames, 'frames,', sections.info().sections.length, 'stems')
