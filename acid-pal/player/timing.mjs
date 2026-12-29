// Time the same 128-frame render and copy as the worklet. No device or
// pacing. Supply an old Wasm build for paired passes in alternating order.
import { readFileSync } from 'node:fs'

function load(path) {
  return new WebAssembly.Module(readFileSync(path))
}
const current = load('../target/wasm32-unknown-unknown/release/acid_pal.wasm')
const before = process.argv[2] && load(process.argv[2])
const quantum = 128
const rate = 48000

function run(module) {
  const p = new WebAssembly.Instance(module).exports
  const address = p.init()
  const pcm = new Float32Array(p.memory.buffer, address, quantum)
  const out = new Float32Array(quantum)
  const times = new Float64Array(Math.ceil(p.frames() / quantum))
  p.play(1)
  const startCpu = process.threadCpuUsage?.()
  for (let i = 0; i < times.length; i++) {
    if (i % 375 === 0) p.select((i / 375) % 2, (i / 750 | 0) % 2)
    if (i % 16 === 0) p.control(0, 320 * Math.exp(1.6 * Math.sin(i * 0.0025)))
    const start = performance.now()
    p.render(quantum)
    out.set(pcm)
    times[i] = performance.now() - start
  }
  const cpu = process.threadCpuUsage?.(startCpu)
  const stats = {
    blocks: times.length,
    thread_ms: cpu ? (cpu.user + cpu.system) / 1000 : null,
    total_ms: +times.reduce((sum, x) => sum + x, 0).toFixed(2),
  }
  // Group adjacent calls *before* sorting. A long interrupted render does
  // not imply a device underrun, and a fast render cannot rule one out.
  for (const batch of [1, 2, 4]) {
    const budget = quantum * batch * 1000 / rate
    let late = 0
    for (let i = 0; i < times.length; i += batch) {
      let cost = 0
      for (let j = i; j < Math.min(i + batch, times.length); j++) cost += times[j]
      if (cost > budget) late++
    }
    stats['over_' + quantum * batch] = late
  }
  times.sort()
  const nth = q => +times[Math.ceil(times.length * q) - 1].toFixed(4)
  return { ...stats, median_ms: nth(.5), p99_ms: nth(.99), worst_ms: nth(1) }
}

console.log(process.version, process.platform, process.arch)
for (let i = 0; i < (before ? 4 : 1); i++) {
  const passes = before ? [['reference', before], ['current', current]] : [['current', current]]
  if (i % 2) passes.reverse()
  for (const [name, module] of passes) {
    console.log(JSON.stringify({ pass: i + 1, name, ...run(module) }))
  }
}
