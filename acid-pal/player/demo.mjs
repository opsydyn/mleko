// A reproducible set of movements for the original Pressure score, bars 17–40.
// Render through the same path as A/B ZIP. No recorded instrument audio.
import { readFileSync, writeFileSync } from 'node:fs'
import { demo } from './gestures.mjs'
import { renderPair } from './render.js'
const module = new WebAssembly.Module(readFileSync('../target/wasm32-unknown-unknown/release/acid_pal.wasm'))
const api = new WebAssembly.Instance(module).exports
api.init()
const take = demo(api)
writeFileSync('dist/Pressure.take.json', JSON.stringify(take))
writeFileSync('dist/Pressure-Sweep-AB.zip', renderPair({ module, take, accent: true, square: false }))
console.log(take.frames, 'frames with', take.moves.length, 'moves')
