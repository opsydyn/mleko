// Scripted listening choices in a fresh demo journal, never a user's song.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { songHistory } from './song-history.ts'
import { format, serialize } from './chain-project.ts'
import { keepMoments } from './moments.ts'

const module = new WebAssembly.Module(readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'))
const read = name => readFileSync(join(process.env.ACID_PAL_AFTERIMAGE, name), 'utf8')
const score = read('Starter.json')
const take = read('Afterimage.take.json')
const book = songHistory(module, new TextEncoder().encode(score), false, 'demo')
const project = serialize({
  format, name: 'Countercurrent · Sources', score, take, alternate: null, phrase: null,
  review: null, sideB: false, first: 1, last: 1, bar: 1,
  pattern: JSON.parse(score).performance[0].pattern, step: 1, lane: 0,
  seed: 303, held: Array(5).fill(null), curve: 'linear', eco: false, small: false,
})
keepMoments(book, new TextDecoder().decode(project),
  [34, 21, 49, 1, 9].map(first => ({ first, last: first })))
const id = bar => book.state.versions.find(v => v.moment?.first === bar).id
for (const bar of [34, 21, 49, 9]) {
  book.change(book.state, {
    kind: 'preference', a: id(1), b: id(bar), preferred: id(bar), tip: book.state.tip,
  })
}
const bytes = book.bundle()
assert.deepEqual(songHistory(module, bytes, true).bundle(), bytes)
assert.equal(book.state.favourite.bar, 9)
writeFileSync(join(process.env.ACID_PAL_REPERTOIRE, 'Repertoire.history.json'), bytes, { flag: 'wx' })
