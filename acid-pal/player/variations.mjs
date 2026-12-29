// Independent build so the existing live processor never has to load the project engine.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { panel } from './panel.mjs'
const [option, input] = process.argv.slice(2)
if (option && (option !== '--review' || !input)) throw Error('Use --review FILE.acid.json')
const review = input ? readFileSync(input, 'utf8') : ''
if (input && JSON.parse(review).format !== 'acid-pal-review-v1')
  throw Error('Expected an MCP proposal file')
const target = 'wasm32-unknown-unknown'
execFileSync(
  'cargo',
  [
    'build',
    '--locked',
    '--release',
    '--lib',
    '--target',
    target,
    '--target-dir',
    'target/variations',
    '--features',
    'variations',
  ],
  { cwd: '..', stdio: 'inherit' },
)
const wasm = readFileSync('../target/variations/' + target + '/release/acid_pal.wasm')
const worker = await build({
  entryPoints: ['variation-worker.js'],
  bundle: true,
  write: false,
  target: 'es2022',
  format: 'iife',
  minify: true,
})
const dist = process.env.ACID_PAL_DIST || 'dist'
mkdirSync(dist, { recursive: true })
await panel(
  'variations.ts',
  review ? 'Agent review' : 'Variations',
  join(dist, review ? 'ACID-PAL-Agent-Review.html' : 'ACID-PAL-Variations.html'),
  {
    __STUDIO_REVIEW__: JSON.stringify(review),
    __STUDIO_KEY__: JSON.stringify(review ? createHash('sha256').update(review).digest('hex') : ''),
    __STUDIO_WASM__: JSON.stringify(wasm.toString('base64')),
    __STUDIO_WORKER__: JSON.stringify(worker.outputFiles[0].text),
    __STUDIO_BASE__: JSON.stringify(readFileSync('../compositions/ap-001/line.json', 'utf8')),
  },
  'variations.css',
)
if (review) writeFileSync(join(dist, 'Agent-Review.acid.json'), review)
