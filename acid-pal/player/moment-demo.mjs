// Build portable auditions from the printed performances, using the same
// capture and replay paths as the studio. IDs are fresh on each export.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { songHistory } from './song-history.ts'
import { format, serialize } from './chain-project.ts'
import { keepMoments, momentAudio, momentSelection } from './moments.ts'

const module = new WebAssembly.Module(readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'))
const countercurrent = process.env.ACID_PAL_COUNTERCURRENT
const afterimage = process.env.ACID_PAL_AFTERIMAGE
const source = countercurrent || afterimage || process.env.ACID_PAL_DEVELOP
const dist = process.env.ACID_PAL_DIST || 'dist'
if (!source) throw Error('Set ACID_PAL_DEVELOP, ACID_PAL_AFTERIMAGE or ACID_PAL_COUNTERCURRENT to a render folder.')
const read = name => readFileSync(join(source, name), 'utf8')
const score = read('Starter.json')
const cues = JSON.parse(read('Cues.json'))
const names = ['Literal', 'Echo', 'Glide', 'Octave']
const prefix = countercurrent ? 'Countercurrent' : afterimage ? 'Afterimage' : ''
const takes = prefix ? [prefix + '-A', prefix] : ['Literal', 'Second-Nature']
const passages = new Map([[5, 'Dialogue'], [9, 'Peak'], [17, 'Breakdown'], [21, 'Return'], [33, 'Octaves']])
const selected = cues.bars.filter(b => {
  if (countercurrent) return passages.has(b.bar)
  if (afterimage) return b.imported_status && b.motif_status[3] && b.motif_status[4] <= 4
  return b.development_status[1]
})
assert.equal(selected.length, countercurrent ? passages.size : afterimage ? 4 : 3)
for (const bar of selected) {
  const label = countercurrent ? passages.get(bar.bar) : names[bar.development_status[1]]
  const name = prefix ? prefix + '-' + label : label
  const first = bar.bar, last = first + 1
  const book = songHistory(module, new TextEncoder().encode(score))
  const head = book.state.head
  const inputs = takes.map(side => read(side + '.take.json'))
  for (const take of inputs) {
    const project = serialize({
      format, name: (prefix || 'Second Nature') + ' · ' + label, score, take,
      alternate: null, phrase: null, review: null, sideB: false, first, last,
      bar: first, pattern: JSON.parse(score).performance[first - 1].pattern,
      step: 1, lane: 0, seed: 303, held: Array(5).fill(null),
      curve: 'linear', eco: false, small: false,
    })
    keepMoments(book, new TextDecoder().decode(project), [{ first, last }])
  }
  const bytes = book.bundle()
  const restored = songHistory(module, bytes, true)
  assert.equal(restored.state.head, head)
  const { pair } = momentSelection().view(restored.state)
  const { a, b } = momentAudio(restored, pair)
  assert.equal(new TextDecoder().decode(a.bytes), inputs[0])
  assert.equal(new TextDecoder().decode(b.bytes), inputs[1])
  assert.deepEqual(bytes, restored.bundle())
  writeFileSync(join(dist, name + '.history.json'), bytes)
  console.log(name, first, last, bytes.length)
}
