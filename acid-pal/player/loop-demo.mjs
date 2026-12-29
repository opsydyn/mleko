// Three reusable two-bar gestures. Each changes one control at a time.
// Compare the Auto A/B output to separate matched exports, sample by sample.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { loadTake } from './take.js'
import { renderPair, wave } from './render.js'

const module = new WebAssembly.Module(readFileSync('../target/wasm32-unknown-unknown/release/acid_pal.wasm'))
const api = new WebAssembly.Instance(module).exports
const address = api.init(1, 1)
const pcm = new Float32Array(api.memory.buffer, address, 128)
const cases = [
  // Bar, name, cutoff (Hz), resonance, Env Mod, decay (ms), accent, moving lane, destination
  [17, 'Cutoff', [115, .88, .38, 270, .82], 0, 1220],
  [29, 'Accent', [235, .94, .12, 190, .32], 4, 1],
  [37, 'Resonance', [425, .20, .57, 210, .88], 1, .99],
]
const takes = cases.map(([bar, label, initial, lane, end]) => {
  api.cue(bar - 1)
  const start = api.frame()
  api.cue(bar + 1)
  const frames = api.frame() - start
  const moves = []
  // One smooth turn with a short hold on both ends. Sample control at 60 Hz.
  const from = initial[lane]
  for (let i = 0; i <= 180; i++) {
    const t = (1 - Math.cos(Math.PI * i / 180)) / 2
    const target = lane === 0 ? Math.round(from * (end / from) ** t) : +(from + (end - from)*t).toFixed(4)
    if (target !== (moves.at(-1)?.[2] ?? from)) moves.push([start + 8800 + i*800, lane, target])
  }
  return { label, take: { format: 'acid-pal/pressure/1', rate: 48000, bar, frames, initial, moves } }
})
const pack = {}
for (const square of [false, true]) {
  const name = square ? 'Square' : 'Saw'
  const reel = new Float32Array(takes.reduce((n, { take }) => n + take.frames*2, 0))
  let pos = 0
  for (const { label, take } of takes) {
    const files = unzipSync(renderPair({ module, take, accent: false, fitted: true, square }))
    const { levels } = JSON.parse(strFromU8(files['levels.json']))
    // Rehearse on the live path. Boundaries deliberately fall inside blocks.
    assert.ok(loadTake(api, take))
    api.repeat(3)
    api.select(false, square)
    assert.ok(api.replay())
    const hits = api.reused_frames()
    for (let i = 0; i < take.frames*2; i += 128) {
      const n = Math.min(128, take.frames*2 - i)
      api.render(n)
      reel.set(pcm.subarray(0,n), pos+i)
    }
    assert.equal(api.reused_frames() - hits, take.frames)
    assert.equal(api.revised(), 0)
    api.play(false)
    api.render(128)
    api.render(128)
    for (const level of levels) {
      const segment = reel.subarray(pos, pos+take.frames)
      const bytes = wave(segment, level.gainDb)
      assert.deepEqual(bytes, files[level.name])
      // Concatenate the actual 24-bit samples with no second rounding.
      const view = Buffer.from(bytes)
      for (let i = 0; i < segment.length; i++) segment[i] = view.readIntLE(44+3*i, 3) / 8388608
      pos += take.frames
    }
    const folder = take.bar + '-' + label + '/'
    pack[folder + 'Pressure.take.json'] = files['Pressure.take.json']
    pack[folder + name + '-levels.json'] = files['levels.json']
    for (const { name } of levels) pack[folder + name] = files[name]
  }
  pack['Pressure-Loops-' + name + '.wav'] = wave(reel, 0)
  console.log(name, pos, 'frames. All six matched segments agree with independent exports.')
}
writeFileSync('dist/Pressure-Loops.zip', zipSync(pack, { level: 0 }))
