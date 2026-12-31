import { test } from 'node:test'
import assert from 'node:assert/strict'
import { archivedTakes, workspace, controlOwnsSpace, takeAction } from './workspace.ts'

test('an active score comparison cannot be hidden, favourite playback stays on the panel', () => {
  const ready = { desk: 'perform', review: '', journal: { visible: false } }
  assert.equal(workspace(ready), 'perform')
  assert.equal(workspace({ ...ready, review: 'Plan' }), 'review')
  assert.equal(workspace({ ...ready, journal: { merge: {} } }), 'review')
  assert.equal(workspace({ ...ready, desk: 'edit', review: 'Plan' }), 'edit')
  assert.equal(workspace({ ...ready, mode: 'loop' }), 'perform')
})

test('focused controls own Space, background and projection keep transport', () => {
  for (const target of ['button', 'slider']) assert.equal(controlOwnsSpace(target, false), true)
  assert.equal(controlOwnsSpace('button', true), false)
  assert.equal(controlOwnsSpace('', false), false)
})

test('clear names the affected sides before a new take', () => {
  assert.equal(takeAction(false, false), 'CLEAR')
  assert.equal(takeAction(true, false), 'CLEAR A?')
  assert.equal(takeAction(true, true), 'CLEAR A+B?')
})

test('clearing a restored A/B pair ignores harmless changes of selection, but never loses an alternate', () => {
  const stored = JSON.stringify({ bar: 43, step: 2, take: 'first', alternate: 'second' })
  assert.equal(archivedTakes(stored, 'first', 'second'), true)
  assert.equal(archivedTakes(stored, 'first', 'new'), false)
  assert.equal(archivedTakes(stored, 'new', 'second'), false)
  assert.equal(archivedTakes(null, 'first', null), false)
})
