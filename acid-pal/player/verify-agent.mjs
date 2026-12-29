// Compare the browser exports from check_agent.py with a fresh MCP client project.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { prepareLoop } from './variation-audio.ts'
import { measure } from './render.js'
import { readProject } from './variation-engine.js'
import { verifyAudio } from './verify-audio.mjs'

const root = process.argv[2]
const dist = process.env.ACID_PAL_DIST || 'dist'
if (!root) throw Error('Pass the project directory from tools/mcp_variations.py')
const read = (file) => readFileSync(join(root, 'agent-output', file))
const packet = read('review-9-3-6-9.acid.json')
assert.ok(packet.equals(readFileSync(join(dist, 'Agent-Review.acid.json'))))
const { archive, review } = readProject(packet)
const wasm = readFileSync('../target/variations/wasm32-unknown-unknown/release/acid_pal.wasm')
const api = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports
const reference = read('audio-9-0.wav')
const offset = reference.indexOf('data') + 8
const first = 28 * 80000
const end = 36 * 80000
for (const [index, { branch }] of review.proposals.entries()) {
  const zip = readFileSync(join(dist, 'agent', branch + '.zip'))
  const project = readProject(zip)
  assert.deepEqual(project.archive, archive)
  assert.equal(project.panel.name, branch)
  const files = unzipSync(zip)
  const meta = JSON.parse(strFromU8(files['comparison.json']))
  assert.equal(meta.branch, branch)
  assert.equal(meta.mainRevision, 0)
  assert.equal(meta.sourceRevision, 2)
  assert.equal(meta.conflict, null)
  assert.equal(meta.frames, end)
  assert.equal(meta.loop.first, first)
  assert.equal(meta.loop.end, end)
  assert.equal(meta.loop.target, -22)
  const nativeB = read('audio-9-' + 3 * (index + 1) + '.wav')
  assert.ok(
    nativeB.subarray(offset, offset + first * 3).equals(reference.subarray(offset, offset + first * 3)),
  )
  assert.ok(!nativeB.subarray(offset + first * 3).equals(reference.subarray(offset + first * 3)))
  for (const [i, native] of [reference, nativeB].entries()) {
    const score = strFromU8(files[i ? 'scores/preview.json' : 'scores/main.json'])
    const full = verifyAudio(api, files, meta, i ? 'B-preview' : 'A-main', score, native, i)
    const cut = full.slice(first, end)
    prepareLoop(cut, meta.loop.levels[i].gainDb)
    assert.ok(cut[0] === 0)
    assert.ok(cut.at(-1) === 0)
    for (const window of [full, cut]) {
      const { lufs, peakDbfs } = measure(window)
      assert.ok(Math.abs(lufs + 22) < 0.01, 'Unexpected loudness ' + lufs)
      assert.ok(peakDbfs <= -1.49)
    }
  }
}
console.log('Three review ZIPs agree with MCP. Bars 1–28 unchanged. Loops and full takes matched.')
