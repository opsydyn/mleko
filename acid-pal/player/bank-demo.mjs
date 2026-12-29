// Render the original Pressure patterns in the factory chain. Reuse the
// same validated standalone score and ZIP worker as the browser.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { factory, nativeLine, parseBank } from './patterns.ts'
import { renderPair } from './render.js'

const module = new WebAssembly.Module(readFileSync('../target/wasm32-unknown-unknown/release/acid_pal.wasm'))
const pressure = JSON.parse(readFileSync('../compositions/ap-001/pressure.json'))
const bars = pressure.performance.map(({ pattern }) => ({
  cells: pressure.patterns[pattern - 1].steps.map(s => ({
    kind: s.note ? 'note' : s, pitch: s.note?.pitch ?? 38, gate: s.note?.gate ?? 7,
    accent: s.note?.accent ?? false, slide: s.note?.slide ?? false,
  })),
}))
const bank = factory(bars)
assert.deepEqual(parseBank(bank, bars.length), bank)
const api = new WebAssembly.Instance(module).exports
api.init(true)
assert.equal(api.cue(28), 1)
const panel = [0, 1, 2, 3, 4].map(i => api.panel(i))
const packed = {}
for (const square of [false, true]) {
  const name = square ? 'Square' : 'Saw'
  const score = nativeLine(bank.chain.map(n => bank.slots[n-1]), panel, square,
    { ...pressure, drive: pressure.patch.drive })
  const files = unzipSync(renderPair({ module, square, fitted: true, line: { score, bank } }))
  const { frames, targetLUFS, levels } = JSON.parse(strFromU8(files['levels.json']))
  assert.equal(frames, Math.round(bank.chain.length * 240 * 48000 / pressure.bpm))
  assert.deepEqual(JSON.parse(strFromU8(files['Pressure.line.json'])), score)
  packed['Pressure.bank.json'] = files['Pressure.bank.json']
  packed[name + '/Pressure.line.json'] = files['Pressure.line.json']
  packed[name + '/levels.json'] = files['levels.json']
  const ab = Buffer.alloc(44 + 6 * frames)
  for (const [i, { name: path, peakDbfs, gainDb, lufs }] of levels.entries()) {
    assert.ok(peakDbfs + gainDb <= -1.5 + 1e-10 && Math.abs(lufs + gainDb - targetLUFS) < 1e-10)
    packed[name + '/' + path] = files[path]
    if (i === 0) ab.set(files[path].subarray(0, 44))
    ab.set(files[path].subarray(44, 44 + 3*frames), 44 + i*3*frames)
  }
  ab.writeUInt32LE(ab.length - 8, 4)
  ab.writeUInt32LE(ab.length - 44, 40)
  packed['Pressure-Bank-' + name + '-AB.wav'] = ab
  console.log(name, frames, 'frames per voice', targetLUFS, 'LUFS', levels)
}
writeFileSync('dist/Pressure-Bank.zip', zipSync(packed, { level: 0 }))
