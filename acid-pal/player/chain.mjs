import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { glsl, composite } from './acid-man.mjs'
import { panel } from './panel.mjs'
const dir = process.env.ACID_PAL_DIST || 'dist'
mkdirSync(dir, { recursive: true })
const evolution = process.env.ACID_PAL_EVOLUTION
const exchange = process.env.ACID_PAL_MIDI_DEMO
const mac = process.env.ACID_PAL_MAC === '1'
const countercurrent = process.env.ACID_PAL_COUNTERCURRENT || mac
const afterimage = process.env.ACID_PAL_AFTERIMAGE
const develop = process.env.ACID_PAL_DEVELOP
const recall = process.env.ACID_PAL_RECALL
const room = process.env.ACID_PAL_ROOM
const duet = process.env.ACID_PAL_DUET
const liveDemo = countercurrent || afterimage || develop || recall || room || duet || exchange || process.env.ACID_PAL_LIVE_DEMO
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
    'target/arrangement',
    '--features',
    'arrangement',
  ],
  { cwd: '..', stdio: 'inherit' },
)
const wasm = readFileSync('../target/arrangement/' + target + '/release/acid_pal.wasm')
const bundle = async (file) =>
  (
    await build({
      entryPoints: [file],
      bundle: true,
      write: false,
      target: 'es2022',
      format: 'iife',
      minify: true,
    })
  ).outputFiles[0].text
execFileSync(process.execPath, ['chain-demo.mjs'], { stdio: 'inherit' })
await panel(
  'chain.ts',
  'Chain Studio',
  join(dir, 'ACID-PAL-Chain.html'),
  {
    __ACID_GLSL__: JSON.stringify(glsl),
    __ACID_WGSL__: JSON.stringify(composite),
    __CHAIN_WASM__: JSON.stringify(wasm.toString('base64')),
    __CHAIN_WORKLET__: JSON.stringify(await bundle('chain-worklet.js')),
    __CHAIN_WORKER__: JSON.stringify(await bundle('chain-worker.js')),
    __CHAIN_LIVE_NAME__: JSON.stringify(countercurrent ? 'Countercurrent · Astra 6.3' : afterimage ? 'Afterimage · Astra 6.3' : develop ? 'Second Nature · Astra 6.3' : recall ? 'Long Memory · Astra 6.3' : room ? 'Room to Play · Astra 6.3' : duet ? 'Direct Duet · Astra 6.3' : exchange ? 'MIDI Exchange · Astra 6.3' : 'Live Evolution · Astra 6.3'),
    __CHAIN_LIVE_DEMO__: JSON.stringify(liveDemo ? readFileSync(liveDemo === true ? '../compositions/ap-001/countercurrent.json' : join(liveDemo, 'Starter.json'), 'utf8') : ''),
    __CHAIN_EVOLUTION__: JSON.stringify(evolution ? readFileSync(join(evolution, 'Evolution.json'), 'utf8') : ''),
    __CHAIN_DEMO__: JSON.stringify(readFileSync('../compositions/ap-001/pressure-evolution.json', 'utf8')),
    __CHAIN_TAKE__: JSON.stringify(readFileSync(join(dir, 'Pressure-Chain.take.json'), 'utf8')),
    __CHAIN_PUNCH__: JSON.stringify(readFileSync(join(dir, 'Pressure-Punch.take.json'), 'utf8')),
    __CHAIN_REVIEW__: JSON.stringify(readFileSync('../compositions/ap-001/pressure.review.json', 'utf8')),
    __CHAIN_JAM__: JSON.stringify(
      JSON.parse(readFileSync('../compositions/ap-001/the-harmonica.jam.json', 'utf8')),
    ),
    __CHAIN_PLANS__: JSON.stringify(
      JSON.parse(readFileSync('../compositions/ap-001/the-harmonica.plans.json', 'utf8')),
    ),
    __CHAIN_SIGNALS__: JSON.stringify(
      readFileSync('../compositions/ap-001/the-harmonica.review.json', 'utf8'),
    ),
    __CHAIN_EP__: JSON.stringify(readFileSync('../compositions/ap-001/the-harmonica.json', 'utf8')),
    __CHAIN_SECTIONS__: JSON.stringify(readFileSync(join(dir, 'Pressure-Sections.json'), 'utf8')),
  },
  ['panel.css', 'studio.css', 'chain.css', 'workspace.css'],
  mac && 'chain',
)
