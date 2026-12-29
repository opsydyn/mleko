// Replay the built panel's starter export in native Rust. Only a disposable
// project under the OS temp directory ever receives the test merge.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, unzipSync } from 'fflate'
import { readProject } from './variation-engine.js'
import { verifyAudio } from './verify-audio.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const target = join(here, '../target')
const long = process.argv.includes('--evolution')
const example = readFileSync(
  join(process.env.ACID_PAL_DIST || join(here, 'dist'), long ? 'Pressure-Evolution-Variations.zip' : 'Variations-Example.zip'),
)
const { archive, panel } = readProject(example)
const files = unzipSync(example)
const meta = JSON.parse(new TextDecoder().decode(files['comparison.json']))
const wasm = readFileSync(join(target, 'variations/wasm32-unknown-unknown/release/acid_pal.wasm'))
const api = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports
const dir = mkdtempSync(join(tmpdir(), 'acid-pal-review-'))
const cli = (...args) =>
  execFileSync(join(target, 'release/acid-pal'), args, {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
const pal = (...args) => cli('branch', dir, ...args)
const history = join(dir, 'history')

function verify(label, score, i) {
  const textPath = join(dir, label + '.json')
  const wavPath = join(dir, label + '.wav')
  pal('export', 'main', textPath)
  const serialized = readFileSync(textPath, 'utf8')
  assert.deepEqual(strToU8(serialized), files['scores/' + score + '.json'])
  const loops = long ? '1' : '2'
  const midi = join(dir, label + '.mid')
  cli('midi', 'export', textPath, midi, '--channel', '1', '--loops', loops)
  assert.ok(readFileSync(midi).equals(files[label + '.mid']), label + ' native MIDI differs')
  pal('render', 'main', wavPath, '--loops', loops, '--evolution')
  verifyAudio(api, files, meta, label, serialized, readFileSync(wavPath), i)
}

try {
  assert.equal(panel.name, 'take-303')
  assert.equal(meta.conflict, null)
  assert.equal(archive.history.length, 6)
  writeFileSync(join(dir, 'base.json'), archive.base)
  mkdirSync(history)
  archive.history.forEach((text, i) =>
    writeFileSync(join(history, String(i + 1).padStart(8, '0') + '.json'), text),
  )
  const merge = ['merge', panel.name, '--expect', '0', '--source-rev', '1']
  pal(...merge)
  verify('A-main', 'main', 0)
  pal(...merge, '--approve')
  verify('B-preview', 'preview', 1)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
