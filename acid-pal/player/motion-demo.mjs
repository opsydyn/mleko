// Rehearse a performance through live Steps and compare it sample for sample
// to the offline export of its finite score, with switches inside blocks.
import { readFileSync, writeFileSync } from 'node:fs'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import assert from 'node:assert/strict'
import { demoMotion, motionLine, parseMotion } from './motion.ts'
import { bindGrid } from './grid.js'
import { loadTake, readTake } from './take.js'
import { renderPair, wave } from './render.js'

const module = new WebAssembly.Module(readFileSync('../target/wasm32-unknown-unknown/release/acid_pal.wasm'))
const api = new WebAssembly.Instance(module).exports
const address = api.init(1, 1)
const pcm = new Float32Array(api.memory.buffer, address, 512)
const grid = bindGrid(api)
const original = JSON.parse(readFileSync('../compositions/ap-001/pressure.json'))
const bars = original.performance.map(({ pattern }, i) => {
  api.cue(i)
  return { values: [0,1,2,3,4].map(k => api.panel(k)),
    cells: original.patterns[pattern - 1].steps.map(s => ({
      kind: s.note ? 'note' : s, pitch: s.note?.pitch ?? 38, gate: s.note?.gate ?? 7,
      accent: s.note?.accent ?? false, slide: s.note?.slide ?? false,
    })) }
})
const score = { bars, bpm: original.bpm, swing: original.swing, drive: original.patch.drive }
const demo = demoMotion(score)
assert.deepEqual(parseMotion(demo, score), demo)
const { bank, order, scratch, take } = demo
assert.ok(grid.enter(scratch.source, scratch.cells, bank.slots, order))
const { frames } = take
const tracks = Array.from({length: 4}, () => new Float32Array(frames))
function rehearse(record) {
  let move = 0
  if (record) {
    take.initial.forEach((v, i) => api.control(i, v))
    api.record()
  } else {
    assert.ok(loadTake(api, take))
    assert.ok(api.replay())
  }
  for (let i = 0; i < frames;) {
    while (record && take.moves[move]?.[0] === i) {
      const [, lane, target] = take.moves[move++]
      assert.equal(api.control(lane, target ?? -1), 1)
    }
    const n = Math.min(record ? 128 : 113, (record ? take.moves[move]?.[0] ?? frames : frames) - i)
    api.render_stems(n)
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < 4; k++) {
        if (record) tracks[k][i+j] = pcm[j*4+k]
        else assert.equal(pcm[j*4+k], tracks[k][i+j])
      }
    }
    i += n
  }
  assert.equal(api.running(), 0)
  assert.deepEqual(readTake(api), take)
}
rehearse(true)
rehearse(false)
const archive = {}
for (const square of [false, true]) {
  const name = square ? 'Square' : 'Saw'
  const motion = { ...demo, square }
  const line = motionLine(motion, score)
  const files = unzipSync(renderPair({module, square, fitted: true, line}))
  const { levels, targetLUFS } = JSON.parse(strFromU8(files['levels.json']))
  const ab = Buffer.alloc(44 + 6*frames)
  for (const [i, level] of levels.entries()) {
    const bytes = wave(tracks[2*Number(square)+i], level.gainDb)
    assert.ok(Buffer.from(bytes).equals(files[level.name]), 'Live take differs from exported '+level.name)
    if (i === 0) ab.set(bytes.subarray(0,44))
    ab.set(bytes.subarray(44, 44 + 3*frames), 44 + i*3*frames)
    console.log(level.name, targetLUFS, 'LUFS, peak', (level.peakDbfs+level.gainDb).toFixed(3), 'dBFS')
  }
  ab.writeUInt32LE(ab.length - 8, 4)
  ab.writeUInt32LE(ab.length - 44, 40)
  archive['Pressure-Motion-'+name+'-AB.wav'] = ab
  for (const [path, data] of Object.entries(files)) archive[name+'/'+path] = data
}
console.log(take.moves.length, 'moves,', frames, 'frames each. Live, replay and export agree.')
writeFileSync('dist/Pressure-Motion.zip', zipSync(archive, {level:0}))
