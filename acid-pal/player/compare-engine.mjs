// Compare complete renders and a stream of live changes against a previous
// Wasm build. Use the outputs' raw bits so even a one-ULP change is visible.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { demo } from './gestures.mjs'
import { loadTake } from './take.js'

const fitted = process.argv.includes('--fitted')
const [previous, candidate = '../target/wasm32-unknown-unknown/release/acid_pal.wasm'] =
  process.argv.slice(2).filter(arg => arg !== '--fitted')
if (!previous) throw new Error('Pass the path to a reference acid_pal.wasm')
const modules = [previous, candidate].map(path => new WebAssembly.Module(readFileSync(path)))
function init(module) {
  const api = new WebAssembly.Instance(module).exports
  const address = api.init(fitted, fitted)
  const bits = new Uint32Array(api.memory.buffer, address, 512)
  return { api, bits }
}
function compare(name, stems, setup, control = () => {}) {
  const players = modules.map(init)
  const [a, b] = players
  const [frames, other] = players.map(({ api }) => setup(api))
  assert.equal(frames, other)
  for (let i = 0; i < frames; i += 128) {
    const n = Math.min(128, frames - i)
    for (const { api, bits } of players) {
      control(api, i / 128)
      if (stems) api.render_stems(n)
      else api.render(n)
      assert.equal(api.memory.buffer, bits.buffer)
    }
    assert.equal(a.api.frame(), b.api.frame())
    for (let j = 0; j < n * (stems ? 4 : 1); j++) {
      if (a.bits[j] !== b.bits[j]) {
        throw new Error(name + ' mismatch in block at frame ' + i + ', sample index ' + j)
      }
    }
  }
  console.log(name, frames, 'frames identical')
}

for (const bank of fitted ? [0] : [0, 1]) {
  compare(fitted ? 'Fitted' : bank ? 'Accent' : 'Filter', true, api => {
    api.compare_accent(bank)
    api.play(1)
    return api.frames()
  })
}
const take = demo(init(modules[0]).api)
compare('Performance with overrides', false, api => {
  assert.ok(loadTake(api, take))
  assert.ok(api.replay())
  return take.frames
}, (api, block) => {
  if (block % 311 === 0) api.compare_accent((block / 311) % 2)
  if (block % 157 === 0) api.select((block / 157) % 2, (block / 314 | 0) % 2)
  if (block % 941 === 0) {
    const step = block / 941
    const [lane, value] = [[0, 40], [1, 1], [2, 1], [4, 0], [3, 1500], [0, 6000], [1, 0], [4, 1]][step % 8]
    assert.ok(api.control(lane, step < 8 ? value : -1))
  }
})

if (fitted) {
  compare('Two-bar repeats and mid-block recovery', false, api => {
    api.cue(28)
    api.repeat(2)
    api.play(1)
    return 162254 * 12
  }, (api, block) => {
    if (block % 159 === 0) api.select((block / 159) % 2, (block / 318 | 0) % 2)
    // Let unedited passes repeat before and after changing the input.
    if (block === 3360) api.control(0, 2100)
    if (block === 3456) api.control(1, 1)
    if (block === 7903) api.control(0, -1)
    if (block === 9000) api.control(4, .1)
    if (block === 12499) api.cue(36)
  })
}
