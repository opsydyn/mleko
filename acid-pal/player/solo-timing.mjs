// Offline CPU profile. Use stress_solo.py for actual browser underruns.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Session } from 'node:inspector/promises'

const score = readFileSync('../compositions/ap-001/pressure-evolution.json')
const load = path => new WebAssembly.Module(readFileSync(path))
const paired = load('../target/wasm32-unknown-unknown/release/acid_pal.wasm')
const single = load('dist/scalar.wasm')
const frameCount = 2880000
const n = 128
const blocks = frameCount/n
function run(solo) {
  const p = new WebAssembly.Instance(solo ? single : paired).exports
  let address
  if (solo) address = p.solo_init(0,1)
  else {
    const start = p.line_ptr()
    assert.ok(score.length <= 32768)
    new Uint8Array(p.memory.buffer,start,score.length).set(score)
    address = p.init_line(score.length,1)
    p.select(1,0)
    p.play(1)
  }
  assert.ok(address)
  const data = new Float32Array(p.memory.buffer,address,n)
  const copy = new Float32Array(n)
  const times = new Float64Array(blocks)
  const render = solo ? p.solo_render : p.render
  const control = solo ? p.solo_control : p.control
  let position = 0
  const cpu = process.threadCpuUsage()
  for (let i=0;i<blocks;i++) {
    if (i%15 === 0) {
      const t = i*n/48000
      control(0,340*Math.exp(1.2*Math.sin(t*1.7)))
      control(1,.79+.205*Math.sin(1.9*t))
      control(2,.48+.27*Math.sin(2.1*t))
      control(3,277+170*Math.cos(.95*t))
      control(4,.78+.22*Math.cos(3.5*t))
    }
    const before = performance.now()
    position = render(n)
    copy.set(data)
    times[i] = performance.now()-before
  }
  const cost = process.threadCpuUsage(cpu)
  if (solo) assert.equal(position,frameCount)
  else assert.equal(p.running(),0)
  assert.equal(p.memory.buffer,data.buffer)
  times.sort()
  const ms = x => +x.toFixed(4)
  return { path:solo ? 'solo' : 'comparison', threadMs:(cost.user+cost.system)/1000,
    medianMs:ms(times[blocks/2]), p99Ms:ms(times[.99*blocks]), maxMs:ms(times.at(-1)) }
}

if (process.argv.includes('--profile')) {
  const session = new Session()
  session.connect()
  await session.post('Profiler.enable')
  await session.post('Profiler.setSamplingInterval',{interval:250})
  await session.post('Profiler.start')
  run(true)
  const {profile} = await session.post('Profiler.stop')
  session.disconnect()
  const total = profile.samples.length
  const top = profile.nodes.filter(n=>n.hitCount).sort((a,b)=>b.hitCount-a.hitCount).slice(0,14)
  console.log(JSON.stringify({total, top:top.map(n=>[n.callFrame.functionName,n.hitCount])}))
} else {
  console.log(process.version,process.arch)
  for (let pass=1;pass<=3;pass++) {
    for (const solo of pass%2 ? [false,true] : [true,false]) {
      console.log(JSON.stringify({pass,...run(solo)}))
    }
  }
}
