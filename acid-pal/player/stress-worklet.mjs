// Exercise the production processor without a browser or a sound device.
import { packetSize } from './chain-engine.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

let Processor
globalThis.sampleRate = 48000
globalThis.AudioWorkletProcessor = class {
  constructor() {
    this.port = { postMessage: (message) => (this.last = message) }
  }
}
globalThis.registerProcessor = (name, processor) => {
  assert.equal(name, 'acid-pal-chain')
  Processor = processor
}
const bundle = await build({
  entryPoints: ['chain-worklet.js'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  minify: true,
})
await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const module = new WebAssembly.Module(
  readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
)
const bytes = readFileSync('../compositions/ap-001/the-harmonica.json')
const frames = 96 * 8192
const develop = process.argv.includes('--develop')
const memory = develop || process.argv.includes('--memory')
const space = process.argv.includes('--space')
const direct = memory || space || process.argv.includes('--direct')
function rehearse(size) {
  globalThis.currentFrame = 0
  const processor = new Processor({ processorOptions: { module, bytes, mode: 'record', held: [] } })
  const send = (data) => processor.port.onmessage({ data })
  assert.equal(processor.last, 'ready')
  const heap = processor.pcm.buffer
  const samples = new Float32Array(frames)
  const block = new Float32Array(size)
  const inputs = []
  const outputs = [[block]]
  const times = new Float64Array(frames / size)
  send('start')
  const packet = new Float64Array(packetSize)
  send(direct ? { kind: 'cue', mode: 6, pattern: 134 } : { kind: 'cue', mode: 5, pattern: 0 })
  assert.ok(processor.last.ok)
  if (direct) send({ kind: 'midiMode', mode: 3 + Number(space) + 2 * Number(memory) + 2 * Number(develop) })
  for (let frame = 0; frame < frames; frame += size) {
    if (frame % 8192 === 0) {
      const pulse = frame / 8192
      for (let index = 0; index < 5; index++) {
        for (let i = 0; i < 16; i++) {
          const t = ((pulse + i + index) % 17) / 16
          const value = pulse % 4 === 3 ? null : index === 0 ? 150 + 900 * t : index === 3 ? 90 + 600 * t : 0.1 + 0.8 * t
          send({ kind: 'set', index, value })
        }
      }
      if (space) {
        for (let index = 0; index < 11; index++) {
          for (let i = 0; i < 16; i++) {
            const t = ((pulse + i + index) % 17) / 16
            const value = index === 0 ? 150 + 900 * t : index === 3 ? 90 + 600 * t :
              index < 7 ? 0.1 + 0.8 * t : +(pulse % 12 === index)
            send({ kind: 'mix', index, value })
          }
        }
      }
      if (direct) {
        // Hold a note through the next strike. Alternate releases so the
        // square voice stays active across each personality change.
        const key = i => [38, 41, 45, 50, 48][i % 5]
        send({ kind: 'midi', frame, status: 144, pitch: key(pulse), velocity: pulse % 3 ? 78 : 118 })
        if (pulse) send({ kind: 'midi', frame, status: 128, pitch: key(pulse - 1), velocity: 0 })
      }
      send(packet)
      assert.equal(processor.last, packet)
      assert.equal(packet[13], frame)
      assert.equal(packet[60], 0)
      assert.equal(packet[77], Number(memory))
      assert.equal(packet[82], Number(develop))
      if (direct) assert.equal(packet[57], [38, 41, 45, 50, 48][pulse % 5])
    }
    const start = performance.now()
    const running = processor.process(inputs, outputs)
    times[frame / size] = performance.now() - start
    globalThis.currentFrame += size
    assert.ok(running)
    samples.set(block, frame)
  }
  assert.equal(heap.byteLength > 0, true)
  assert.ok(samples.every(Number.isFinite) && samples.some((v) => v !== 0))
  send('stop')
  for (let i = 0; !processor.done && i < 100; i++) {
    processor.process(inputs, outputs)
    globalThis.currentFrame += size
  }
  send(packet)
  assert.equal(processor.last.frameJumps, 0)
  assert.ok(processor.last.done && processor.last.take?.length && !processor.last.overflow)
  assert.equal(processor.last.merged, 96 * (space ? 16 : 5) * 15)
  if (direct) assert.equal(JSON.parse(new TextDecoder().decode(processor.last.take)).monitor.length, 192)
  times.sort()
  const budget = size / 48
  return {
    samples,
    take: processor.last.take,
    metrics: {
      size,
      blocks: times.length,
      budget_ms: budget,
      median_ms: times[times.length / 2],
      p99_ms: times[Math.floor(times.length * 0.99)],
      max_ms: times.at(-1),
      over_budget: times.filter((ms) => ms > budget).length,
    },
  }
}
const reference = rehearse(128)
const results = [reference.metrics]
for (const size of [256, 512]) {
  const pass = rehearse(size)
  assert.ok(Buffer.from(pass.samples.buffer).equals(Buffer.from(reference.samples.buffer)), 'PCM mismatch')
  assert.ok(Buffer.from(pass.take).equals(Buffer.from(reference.take)), 'take mismatch')
  results.push(pass.metrics)
}
console.log(JSON.stringify({ node: process.version, direct, space, memory, develop, frames, take_bytes: reference.take.length, results }, null, 2))
