// Build a blind listening copy and a separate, single-voice live instrument.
// Refer to the exact PCM after the independent EBU R128 measurement.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { panel } from './panel.mjs'
import { measure } from './render.js'

const dir = process.argv[2] ?? 'dist/evolution'
const take = process.argv[3] === '--take'
const levels = JSON.parse(readFileSync(join(dir, 'levels.json'), 'utf8'))
const wasm = take ? null : readFileSync('dist/scalar.wasm')
const synth = wasm && new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports
const gains = []
const frames = 2880000
const tracks = []
const waves = []
let initial

function read(path) {
  const file = readFileSync(path)
  assert.equal(file.toString('ascii',0,4), 'RIFF')
  assert.equal(file.toString('ascii',8,12), 'WAVE')
  let valid = false
  for (let i = 12; i+8 <= file.length;) {
    const type = file.toString('ascii',i,i+4)
    const n = file.readUInt32LE(i+4)
    const start = i+8
    assert.ok(start+n <= file.length)
    if (type === 'fmt ') {
      const tag = file.readUInt16LE(start)
      assert.ok(tag === 1 || (tag === 65534 && n >= 40 && file.readUInt32LE(start+24) === 1))
      assert.equal(file.readUInt16LE(start+2), 1)
      assert.equal(file.readUInt32LE(start+4), 48000)
      assert.equal(file.readUInt16LE(start+14), 24)
      valid = true
    }
    if (type === 'data') {
      assert.ok(valid)
      assert.equal(n, 3*frames)
      return file.subarray(start, start+n)
    }
    i = start+n+(n&1)
  }
  throw Error('Missing WAV audio in '+path)
}

for (const wave of ['saw','square']) {
  for (const voice of take ? ['score','take'] : ['fitted','evolution']) {
    const name = wave+'-'+voice+'.wav'
    const data = read(join(dir,name))
    const pcm = new Float32Array(frames)
    const low = Array(1200).fill(0)
    const high = Array(1200).fill(0)
    for (let i=0;i<frames;i++) {
      const v = pcm[i] = data.readIntLE(i*3,3)/8388608
      const k = Math.floor(i*low.length/frames)
      low[k] = Math.min(low[k],v)
      high[k] = Math.max(high[k],v)
    }
    const {lufs,peakDbfs} = measure(pcm)
    assert.ok(Math.abs(lufs+22)<.05 && peakDbfs<-1)
    assert.equal(levels[name].frames,frames)
    tracks.push(data.toString('base64'))
    const height = v => +(v/.76).toFixed(4)
    waves.push({low:low.map(height),high:high.map(height)})
    if (voice === 'evolution') {
      const gain = 10**(levels[name].gain_db/20)
      gains.push(gain)
      const ptr = synth.solo_init(wave==='square',1)
      assert.ok(ptr)
      initial = [0,1,2,3,4].map(i=>synth.solo_panel(i))
      const block = new Float32Array(synth.memory.buffer,ptr,128)
      let max = 0
      for (let i=0;i<frames;i+=128) {
        assert.equal(synth.solo_render(128),i+128)
        for (let j=0;j<128;j++) max = Math.max(max, Math.abs(block[j]*gain-pcm[i+j]))
      }
      console.log('Evolution',wave,'maximum live/WAV error in 24-bit steps',max*8388608)
      assert.ok(max*8388608 < 3)
    }
  }
  assert.notEqual(tracks.at(-1) === tracks.at(-2), true)
}

if (!take) await panel('evolution.ts','Pressure Evolution · Live','dist/Pressure-Evolution-Live.html',{
  __SOLO_WASM__: JSON.stringify(wasm.toString('base64')),
  __SOLO_JS__: JSON.stringify(readFileSync('solo.js','utf8')),
  __SOLO_INITIAL__: JSON.stringify(initial), __SOLO_GAINS__: JSON.stringify(gains),
})
const name = take ? 'Pressure Take 01' : 'Pressure Evolution'
const file = take ? join(dir, 'Pressure-Take-01.html') : 'dist/Pressure-Evolution.html'
await panel('audition.ts', name + ' · Blind A/B', file, {
  __EVOLUTION__: 'true', __STUDIO_TAKE__: String(take), __FRAMES__: String(frames),
  __WAVES__: JSON.stringify(waves), __PCM__: JSON.stringify(tracks),
})
