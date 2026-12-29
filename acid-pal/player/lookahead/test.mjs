import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { allocate, reader, READ, WRITE, EMPTY, DONE, END, STOP, TURN, STOP_AT, FAULT } from './queue.mjs'
import { voice, verify } from './render.mjs'

const module = new WebAssembly.Module(
  readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
)
const bytes = readFileSync('../compositions/ap-001/the-harmonica.json')

test('queue caps, single ownership and recovery after a producer stall', () => {
  for (const [size, ahead] of [
    [256, 128],
    [512, 1024],
    [256, -256],
    [96, 192],
  ])
    assert.throws(() => allocate(size, ahead, 24), RangeError)
  for (const size of [128, 256, 512]) {
    const q = allocate(size, 512, 24)
    const { produce } = voice({ module, bytes, q })
    const consume = reader(q)
    const block = new Float32Array(size)
    for (let i = 0; i < q.slots; i++) assert.ok(produce())
    const full = q.ring.slice()
    assert.equal(produce(), false)
    assert.deepEqual(full, q.ring)
    for (let i = 0; i < q.slots; i++) assert.ok(consume(block))
    block.fill(42)
    assert.equal(consume(block), false)
    assert.ok(block.every((x) => x === 0))
    assert.equal(q.state[EMPTY], 1)
    assert.equal(q.state[READ], q.slots)
    assert.ok(produce() && consume(block))
    assert.equal(q.state[READ], q.slots + 1)
    assert.equal(consume(new Float32Array(size + 1)), false)
    assert.equal(q.state[FAULT], 1)
  }
})

function run(size, ahead) {
  const stop = 409600
  const q = allocate(size, ahead, stop / size + 4)
  const { state: s } = q
  const { produce, host } = voice({ module, bytes, q })
  const consume = reader(q)
  const block = new Float32Array(size)
  while (!s[DONE]) {
    if (ahead) {
      while (!s[END] && s[WRITE] - s[READ] < q.slots) assert.ok(produce())
    }
    const frame = s[WRITE] * size
    if (!s[STOP] && frame === stop) {
      s[STOP] = 1
      assert.equal(frame - s[READ] * size, ahead)
    } else if (!s[STOP] && frame > 0 && frame % 8192 === 0) {
      s[TURN]++
      assert.equal(frame - s[READ] * size, ahead)
    }
    if (!ahead) assert.ok(produce())
    assert.ok(consume(block))
  }
  assert.equal(s[READ], s[WRITE])
  assert.equal(s[EMPTY], 0)
  assert.equal((s[STOP_AT] - 1) * size, stop)
  for (let i = 1; i <= s[TURN]; i++) assert.equal((q.applied[i] - 1) * size, i * 8192)
  const take = host.take()
  const frames = verify(module, q, take)
  assert.equal(frames, stop + 240)
  const doc = JSON.parse(new TextDecoder().decode(take))
  assert.equal(doc.stop_frame, stop)
  const notes = doc.score.performance.slice(0, 4).flatMap((bar) => doc.score.patterns[bar.pattern - 1].steps)
  assert.ok(notes.some((s) => s.note?.slide) && notes.some((s) => s.note?.accent))
  return { take, pcm: Buffer.from(q.heard.buffer, 0, frames * 4) }
}

test('aligned five-lane turns, releases, accents, slides and stop fade survive all queue depths', () => {
  const direct = run(256, 0)
  for (const [size, ahead] of [
    [128, 512],
    [256, 256],
    [256, 512],
    [512, 512],
  ]) {
    const trial = run(size, ahead)
    assert.ok(trial.pcm.equals(direct.pcm), 'PCM mismatch')
    assert.ok(Buffer.from(trial.take).equals(direct.take), 'take mismatch')
  }
})
