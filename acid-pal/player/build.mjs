import { panel } from './panel.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { demoMotion } from './motion.ts'
import { demo } from './gestures.mjs'
import { measure } from './measure.mjs'

const read = path => readFileSync(path, 'utf8')
const target = 'wasm32-unknown-unknown'
function compile(features) {
  execFileSync('cargo', ['rustc', '--locked', '--release', '--lib', '--target', target,
    '--features', 'player', '--', '-C', 'target-feature=' + features], { cwd: '..', stdio: 'inherit' })
  return readFileSync('../target/' + target + '/release/acid_pal.wasm')
}
// Build from a single source. Keep the optimized module in target/ for the
// timing, export and verification scripts. Only the selected module is run.
const scalar = compile('-simd128')
const wasm = compile('+simd128')
const module = new WebAssembly.Module(wasm)
const api = new WebAssembly.Instance(module).exports
api.init()
const score = JSON.parse(read('../compositions/ap-001/pressure.json'))
// Use real downbeats and automation values even before the first user gesture.
const bars = score.performance.map(({ pattern }, bar) => {
  if (!api.cue(bar)) throw new Error('Invalid cue')
  const steps = score.patterns[pattern - 1].steps
  return {
    frame: api.frame(), values: [0, 1, 2, 3, 4].map(i => api.panel(i)),
    cells: steps.map(step => ({
      kind: step.note ? 'note' : step, pitch: step.note?.pitch ?? 38, gate: step.note?.gate ?? 7,
      accent: step.note?.accent ?? false, slide: step.note?.slide ?? false,
    })),
    accented: steps.some(step => step.note?.accent),
    ordinary: steps.some(step => step.note && !step.note.accent),
  }
})
mkdirSync('dist', { recursive: true })
writeFileSync('dist/scalar.wasm', scalar)
const cache = 'dist/envelopes.json'
const binary = wasm.toString('base64')
const cached = existsSync(cache) && JSON.parse(read(cache))
const renderer = read('./measure.mjs') + '/pairs-2'
const waves = cached.binary === binary && cached.renderer === renderer
  ? cached.waves : [...measure(module).waves, ...measure(module, undefined, true).waves,
    ...measure(module, undefined, false, true).waves]
writeFileSync(cache, JSON.stringify({ binary, waves, renderer }))
async function script(entry) {
  const result = await build({ entryPoints: [entry], bundle: true, write: false,
    target: 'es2022', format: 'iife', minify: true, platform: 'browser' })
  return JSON.stringify(result.outputFiles[0].text)
}
const processor = await script('processor.js')
const worker = await script('worker.js')
const take = demo(api)
async function bundle(entry, title, path, fitted = false) {
  return panel(entry, title, path, {
    __WASM__: JSON.stringify(binary),
    __SCALAR__: JSON.stringify(scalar.toString('base64')),
    __DEMO__: JSON.stringify(take),
    __CHECK_STEPS__: JSON.stringify(fitted && entry === 'check.ts' ? demoMotion({ ...score, bars }) : null),
    __PROCESSOR__: processor,
    __WORKER__: worker,
    __SCORE__: JSON.stringify({ frames: api.frames(), bars, fitted,
      waves: fitted ? waves.slice(8) : waves.slice(0, 8), bpm: score.bpm, swing: score.swing, drive: score.patch.drive }),
  })
}
await bundle('main.ts', 'Pressure', 'dist/Pressure-Live.html')
await bundle('main.ts', 'Pressure · Direct vs Fitted', 'dist/Pressure-Fit.html', true)
await bundle('check.ts', 'Output check', 'dist/Pressure-Check.html')
await bundle('check.ts', 'Motion output check', 'dist/Pressure-Motion-Check.html', true)
