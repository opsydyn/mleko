// Rehearse the same Rust queue and packet protocol as the AudioWorklet.
// Run with Jam-01.history.json and a new 48 kHz mono float output path.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { engine } from './chain-engine.ts'
import { songHistory } from './song-history.ts'

const [input, path] = process.argv.slice(2)
const module = new WebAssembly.Module(
  readFileSync(
    new URL('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm', import.meta.url),
  ),
)
const book = songHistory(module, readFileSync(input), true)
const replies = book.answers()
assert.deepEqual(
  replies.map((a) => a.name),
  ['Ghost', 'Slingshot', 'Rattler'],
)
const host = engine(module)
host.input(Buffer.from(book.version().score), 0)
const { starts } = host.info()
const block = host.window(81, 96)
let cursor = host.stat(13)
while (cursor < starts[80] + 128) cursor = host.render(Math.min(128, starts[80] - cursor + 128))
assert.equal(host.stat(5), 81)
const order = [0, 1, 2]
for (const i of order) {
  host.answerBuffer().set(replies[i].packet)
  assert.ok(host.answer(i + 1, 4))
}
const pcm = new Float32Array(starts[96] - starts[80])
pcm.set(block.subarray(0, 128))
for (let bar = 81; bar <= 96; bar++) {
  while (cursor < starts[bar]) {
    const n = Math.min(128, starts[bar] - cursor)
    host.render(n)
    pcm.set(block.subarray(0, n), cursor - starts[80])
    cursor += n
  }
  assert.equal(host.stat(18), (bar - 81) % 5 === 0 ? 0 : Math.ceil((bar - 81) / 5))
}
for (let i = 0; i < 96; i++) {
  pcm[i] *= i / 96
  pcm[pcm.length - 1 - i] *= i / 96
}
assert.ok(pcm.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
writeFileSync(path, pcm, { flag: 'wx' })
console.log('Three replies and four chain bars verified', pcm.length)
