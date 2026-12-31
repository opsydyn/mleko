import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expression } from './acid-expression.mjs'
import { glsl, composite, compileComposite } from './acid-man.mjs'

test('Conductor compiles Acid Man with peak, cutoff, resonance, accent and keyboard input', () => {
  for (const slot of [9,10,11,12,13,14,15,16,17]) assert.ok(glsl.includes('milkInputs[' + slot + ']'))
  assert.ok(composite.includes('return vec3f('))
  assert.throws(() => compileComposite(glsl.replace('milkInputs[9]', 'milkInputs[20]')), /Unbound/)
})

test('Conductor binds transport beats and translates only the polar angle overload', () => {
  assert.ok(glsl.includes('milkInputs[18]'))
  assert.ok(composite.includes('inputs[4][2]'))
  assert.match(glsl, /atan\(s\d+,s\d+\)/)
  assert.match(composite, /atan2\(s\d+,s\d+\)/)
  assert.doesNotMatch(composite, /atan\([^()]+,[^()]+\)/)
})

test('only the previous frame can feed the score', () => {
  assert.ok(glsl.includes('milkInputs[19]'))
  assert.equal(composite.match(/textureSampleLevel/g)?.length, 1)
  assert.throws(() => compileComposite(glsl.replace('texture(uMain,', 'texture(uBlur1,')), /Unsupported/)
})

test('Acid Man listens through a pickup, answers once and yields to the player again', () => {
  const face = role => expression({ mode: 'record', replies: { midi: { armed: true, role } } })
  assert.deepEqual([0, 2, 0].map(face), ['listening', 'answering', 'listening'])
})

test('live faces reflect Astra, including overlapping signals and stop', () => {
  const face = (replies, mode='record') => expression({ mode, replies })
  assert.equal(face({midi:{armed:true,role:1}}), 'listening')
  assert.equal(face({midi:{armed:true,role:2},conductor:2}), 'answering')
  assert.equal(face({midi:{recall:49,part:2}}), 'answering')
  assert.equal(face({answer:1}), 'answering')
  assert.equal(face({evolution:{reason:2},midi:{armed:true}}), 'building')
  assert.equal(face({conductor:2},'play'), 'building')
  assert.equal(face({evolution:{reason:4},answer:1}), 'breakdown')
  assert.equal(face({midi:{recall:21,part:3}}), 'breakdown')
  assert.equal(face({conductor:3},''), 'ready')
  assert.equal(face({conductor:3},'replay'), 'ready')
})
