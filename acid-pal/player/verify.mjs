import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { measure } from './measure.mjs'

const module = new WebAssembly.Module(readFileSync('../target/wasm32-unknown-unknown/release/acid_pal.wasm'))
// Optionally verify a Direct/Fitted pair produced by tools/pressure_ab.py.
const fitted = process.argv.length > 2
const dir = process.argv[2] ?? '../renders/phase-1b/matched'
const refs = ['saw-A','saw-B','square-A','square-B'].map(name => {
  const wav = readFileSync(dir + '/Pressure-' + name + '.wav')
  const offset = wav.indexOf('data') + 8
  const data = wav.subarray(offset, offset + wav.readUInt32LE(offset - 4))
  assert.equal(data.length, 3 * 3894085)
  return data
})
const { error, peak } = measure(module, refs, false, fitted)
console.log('Maximum absolute errors', error, 'Peaks', peak)
assert.ok(error.every(x => x < 3 / 8388608))
