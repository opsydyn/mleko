import { readFileSync } from 'node:fs'
import { makeEngine } from '../../apps/conductor/src/engine.mjs'

const read = file => readFileSync(new URL(file, import.meta.url))
const engine = await makeEngine(read('../../apps/conductor/dist/mleko.wasm'), { events: [], kicks: [] })
const plan = engine.compile(read('AcidMan.mleko').toString())
if (!plan.ok) throw Error(JSON.stringify(plan))
export const glsl = plan.milkRuntime.comp.glsl

// Adapt only the scalar, texture-free composite emitted for this score.
// Reject new instructions rather than silently dropping a sampler or an input.
export function scalarComposite(source) {
  const lines = source.trim().split('\n')
  if (lines[1] !== 'uniform highp float milkInputs[85];' ||
      lines[2] !== 'vec3 milkShader(vec2 uv, vec2 uv_orig) {' || lines.at(-1) !== '}')
    throw Error('Unexpected Conductor composite ABI')
  return lines.slice(3,-1).map(line => {
    if (!/^  (float s\d+ = |return vec3\()/.test(line)) throw Error('Unsupported instruction: ' + line)
    return line.replace('float ', 'let ').replace('vec3(', 'vec3f(')
      .replace(/milkInputs\[(\d+)\]/g, (_, slot) => {
        if (![0,9,10,11,12,13,14,15,16,17,77,78].includes(+slot)) throw Error('Unbound Milk input ' + slot)
        return 'inputs[' + Math.floor(slot/4) + '][' + slot%4 + ']'
      })
  }).join('\n')
}
export const composite = scalarComposite(glsl)
