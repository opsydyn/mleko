// Headless counterpart of Chain Studio's Live ZIP with exclusive file creation.
import { readFileSync, openSync, writeFileSync, closeSync } from 'node:fs'
import { pack } from './chain-pack.js'

const [input, output] = process.argv.slice(2)
if (!input || !output)
  throw Error('Use node chain-export.mjs score.json song.zip from player after npm run chain.')
const module = new WebAssembly.Module(
  readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
)
const bytes = readFileSync(input)
const take = JSON.parse(bytes.toString()).format === 'acid-pal/studio-take/1'
const sink = openSync(output, 'wx')
let last = -1,
  done = false
try {
  pack({ module, bytes, take, live: true }, ({ data, progress, final }) => {
    if (data) writeFileSync(sink, data)
    if (final) done = true
    if (progress !== undefined && progress >= last + 5) {
      last = progress
      console.log(progress + '%')
    }
  })
  if (!done) throw Error('Export did not finish.')
} finally {
  closeSync(sink)
}
