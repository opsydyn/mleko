import { test } from 'node:test'
import assert from 'node:assert/strict'
import { glsl, composite, scalarComposite } from './acid-man.mjs'

test('Conductor compiles Acid Man with peak, cutoff, resonance, accent and keyboard input', () => {
  for (const slot of [9,10,11,12,13]) assert.ok(glsl.includes('milkInputs[' + slot + ']'))
  assert.ok(composite.includes('return vec3f('))
  assert.throws(() => scalarComposite(glsl.replace('milkInputs[9]', 'milkInputs[14]')), /Unbound/)
})
