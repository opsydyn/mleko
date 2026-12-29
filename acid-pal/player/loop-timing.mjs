// Compare the same 12 two-bar passes with and without saved filter outputs.
// The measured calls run unpaced. No device underruns can be inferred here.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const module = new WebAssembly.Module(readFileSync('../target/wasm32-unknown-unknown/release/acid_pal.wasm'))
const start = 2271549
const span = 162254
const samples = 12 * span
function test(cache) {
  const p = new WebAssembly.Instance(module).exports
  const address = p.init(1, cache)
  const pcm = new Float32Array(p.memory.buffer, address, 128)
  const out = new Float32Array(128)
  const times = new Float64Array(Math.ceil(samples/128))
  p.cue(28)
  p.repeat(3)
  p.play(1)
  const render = n => {
    p.render(n)
    out.set(pcm)
  }
  // Warm the filters once and begin both timed runs on B.
  for (let i = 0; i < span; i += 128) render(Math.min(128, span-i))
  assert.equal(p.frame(), start)
  assert.equal(p.revised(), 1)
  assert.equal(p.reused_frames(), 0)
  const before = process.threadCpuUsage?.()
  for (let i = 0; i < times.length; i++) {
    const n = Math.min(128, samples - i*128)
    const then = performance.now()
    render(n)
    times[i] = performance.now() - then
  }
  const cpu = process.threadCpuUsage?.(before)
  assert.equal(p.frame(), start)
  assert.equal(p.revised(), 1)
  assert.equal(p.reused_frames(), cache ? samples : 0)
  assert.equal(p.memory.buffer, pcm.buffer)
  const late = batch => {
    let count = 0
    for (let i = 0; i + batch <= times.length; i += batch) {
      let total = 0
      for (let j = 0; j < batch; j++) total += times[i+j]
      if (total > 1000 * 128 * batch / 48000) count++
    }
    return count
  }
  const over128 = late(1), over256 = late(2), over512 = late(4)
  times.sort()
  const us = q => +(times[Math.ceil(q * times.length)-1] * 1000).toFixed(2)
  return { cache, samples, calls: times.length, memory: pcm.buffer.byteLength,
    threadMs: cpu ? (cpu.user + cpu.system)/1000 : null,
    medianUs: us(.5), p99Us: us(.99), maxUs: us(1), over128, over256, over512 }
}
for (let i = 0; i < 4; i++) {
  for (const cache of (i % 2 ? [true, false] : [false, true])) {
    console.log(JSON.stringify({ pass: i+1, ...test(cache) }))
  }
}
