// Render Jam 01 from Chain Studio's actual tapered buffers. No sound device.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pack } from './chain-pack.js'
import { songHistory, fingerprint } from './song-history.ts'

const [input, output, mode] = process.argv.slice(2)
if (!input || !output) throw Error('Usage: node player/render-jam.mjs Jam-01.history.json NEW_DIRECTORY')
const wasm = fileURLToPath(
  new URL('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm', import.meta.url),
)
const module = new WebAssembly.Module(readFileSync(wasm))
const book = songHistory(module, readFileSync(input), true)
// Render a continuous passage, independent of the focused approval window.
const exchange = { names: ['Fresh', 'Recall'], prefixes: ['Echo-92-', 'Echo-jam-92-'], focus: [92,97] }
const follow = { names: ['Density', 'SameRole', 'Gesture'] }
const arc = { names: ['Dusk', 'Flare'], focus: [40,49], omitBase: true }
const fixtures = {
  default: { range: [80,85], names: ['Ghost', 'Slingshot', 'Rattler'], frames: 486761 },
  '--response': { range: [80,85], names: ['Echo', 'Build', 'Release'], prefix: true, frames: 486761 },
  '--direction': { range: [1,16], names: ['Hush', 'Surge'], focus: [4,9] },
  '--afterglow': { range: [13,22], names: ['Pulse', 'Rise'], prefix: true, focus: [13,16] },
  '--follow8': { ...follow, range: [8,13], prefixes: ['Release-8-', 'Echo-8-', 'Echo-take-8-'] },
  '--follow12': { ...follow, range: [12,17], prefixes: ['Echo-12-', 'Release-12-', 'Release-take-12-'] },
  '--exchange': { ...exchange, range: [81,96] },
  '--endings': { ...exchange, range: [93,96], omitBase: true },
  '--long-arc': { ...arc, range: [1,64], frames: 5192113 },
  '--merge': { ...arc, names: ['Nightfall'], range: [1,64], frames: 5192113 },
  '--return': { ...arc, names: ['Flare','Nightfall'], range: [55,64] },
  '--drop': { ...arc, range: [45,52], frames: 649015 },
}
const fixture = fixtures[mode ?? 'default']
assert.ok(fixture, 'Unknown jam fixture')
const { range, names, focus = range } = fixture
const pairs = names.map((name, i) => {
  const prefix = fixture.prefixes?.[i] ?? (fixture.prefix ? name + '-' : null)
  const item = book.state.proposals.find(p => p.agent === 'jam-demo' &&
    (prefix ? p.operation.startsWith(prefix) : p.operation === name))
  assert.ok(item, 'Missing jam proposal for ' + name)
  return book.pair(item.id)
})
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const paths = {}
function render(name, bytes) {
  let side
  const args = {
    module, bytes: Buffer.from(bytes), take: false, preview: true,
    pair: true, bounded: true, range,
  }
  pack(args, (msg) => {
    if (msg.error) throw Error(msg.error)
    if (msg.pcm) side = msg
  })
  const { pcm, rate, trace } = side
  const bars = [...new Set(trace.map((t) => t.bar))]
  assert.deepEqual(bars, Array.from({length:range[1]-range[0]+1},(_,i)=>range[0]+i))
  if (fixture.frames) assert.equal(pcm.length, fixture.frames)
  if (paths.Original) assert.equal(pcm.length, paths.Original.frames)
  assert.equal(rate, 48000)
  const hash = fingerprint(module, pcm)
  assert.equal(hash, sha(pcm))
  const raw = Buffer.alloc(pcm.length * 3)
  for (let i = 0; i < pcm.length; i++) {
    assert.ok(Math.abs(pcm[i]) < 1)
    raw.writeIntLE(Math.trunc(pcm[i] * 8388608), 3 * i, 3)
  }
  writeFileSync(join(output, name + '.pcm'), raw)
  paths[name] = { rate, frames: pcm.length, bars, mono_f32le_sha256: hash, pcm24_sha256: sha(raw) }
}
mkdirSync(output)
if (!fixture.omitBase) render('Original', pairs[0].base)
pairs.forEach((pair, i) => {
  assert.equal(pair.base, pairs[0].base)
  assert.deepEqual([pair.first, pair.last], focus)
  render(names[i], pair.candidate)
})
writeFileSync(join(output, 'Audition.json'), JSON.stringify(paths, null, 2) + '\n')
