// Rehearse the same Rust queue and packet protocol as the AudioWorklet.
// Run with Jam-01.history.json and a new output prefix for floats, take and history.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { engine } from './chain-engine.ts'
import { songHistory } from './song-history.ts'

const [input, path, mode] = process.argv.slice(2)
const conducting = mode === '--conduct'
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
const block = host.start(48000, true)
if (conducting) assert.ok(host.cue(5, 0))
const entries = conducting ? replies.slice(0, 2) : replies
for (const [i, reply] of entries.entries()) {
  if (conducting && i === 1) break
  host.answerBuffer().set(reply.packet)
  assert.ok(host.answer(i + 1, reply.packet.length / 16))
}
const pcm = new Float32Array(starts[16] + 1024)
let pos = 0
while (pos < starts[16]) {
  const n = Math.min(256, starts[16] - pos)
  if (conducting) {
    const crosses = (bar) => pos >= starts[bar - 1] && pos - 256 < starts[bar - 1]
    if (crosses(6)) {
      host.answerBuffer().set(replies[1].packet)
      assert.ok(host.answer(2, 4))
      assert.equal(host.stat(21), 9)
    }
    if (crosses(12)) {
      assert.ok(host.control(0, 125))
      assert.ok(host.control(1, 0.93))
    }
    if (crosses(14)) {
      assert.ok(host.control(0, -1))
      assert.ok(host.control(1, -1))
    }
    if (crosses(16)) assert.ok(host.cue(4, 0))
  } else if (pos % 2048 === 0) {
    const t = pos / starts[16]
    host.control(0, 170 + 900 * Math.sin(Math.PI * t) ** 2 + 70 * Math.sin(10 * Math.PI * t))
    host.control(1, 0.64 + 0.26 * Math.sin(3 * Math.PI * t) ** 2)
    host.control(4, 0.55 + 0.35 * Math.sin(5 * Math.PI * t) ** 2)
  }
  host.render(n)
  pcm.set(block.subarray(0, n), pos)
  pos += n
}
host.stop()
while (!host.stat(11)) {
  host.render(128)
  pcm.set(block.subarray(0, 128), pos)
  pos += 128
}
const raw = host.take()
const performed = JSON.parse(new TextDecoder().decode(raw)).score
for (const [i, reply] of entries.entries()) {
  for (let j = 0; j < 4; j++) {
    const bar = performed.performance[1 + (conducting ? 7 : 5) * i + j]
    assert.deepEqual(performed.patterns[bar.pattern - 1].steps, reply.bars[j])
  }
}
const replay = engine(module)
replay.input(raw, 1)
const frames = replay.info().frames
const out = replay.start(48000, false)
for (let i = 0; i < frames; i += 509) {
  const n = Math.min(509, frames - i)
  replay.render(n)
  assert.deepEqual(out.subarray(0, n), pcm.subarray(i, i + n))
}
const document = JSON.stringify({
  format: 'acid-pal/chain-project/1',
  name: conducting ? 'Conductor' : 'Recorded Jam',
  score: book.version().score,
  take: new TextDecoder().decode(raw),
  alternate: null,
  sideB: false,
  review: null,
  phrase: null,
  first: conducting ? 1 : 2,
  last: conducting ? 16 : 15,
  bar: 2,
  step: 1,
  pattern: 1,
  lane: 0,
  seed: 303,
  held: [null, null, null, null, null],
  curve: 'ease_in',
  eco: false,
  small: true,
})
book.change(
  book.state,
  { kind: 'capture', document },
  { kind: 'promote', first: conducting ? 1 : 2, last: conducting ? 16 : 15 },
)
const bundle = book.bundle()
assert.equal(songHistory(module, bundle, true).state.head, book.state.head)
assert.ok(pcm.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
writeFileSync(path + '.history.json', bundle, { flag: 'wx' })
writeFileSync(path + '.take.json', raw, { flag: 'wx' })
writeFileSync(path + '.f32', pcm.subarray(0, frames), { flag: 'wx' })
console.log('Verified', frames, 'samples,', replay.info().moves, 'movements')
