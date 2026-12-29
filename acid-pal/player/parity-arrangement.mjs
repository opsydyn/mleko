// Feed the production native JavaScript bundle snapshots from the Rust
// editor. This test harness has no AppKit, browser or device dependencies.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { engine } from './chain-engine.ts'
import { historyView } from './history-model.ts'
import { songHistory } from './song-history.ts'
import assert from 'node:assert/strict'

const dist = process.env.ACID_PAL_DIST || 'dist'
export const send = runInNewContext(
  readFileSync(join(dist, 'Dials.js'), 'utf8') + '\nAcidDials.arrangement',
  {},
)
export function nativeChain(state, input = {}) {
  return JSON.parse(send(JSON.stringify({ state, ...input })))
}

export function arrangement(notes, patch = {}) {
  return {
    revision: '9007199254740993',
    alternateUnsaved: false,
    confirm: '',
    mode: '',
    exporting: false,
    loading: false,
    review: '',
    patterns: 4,
    pattern: 1,
    step: 1,
    notes,
    bankPage: 0,
    chainPage: 0,
    order: [1, 3, 2, 4, 2, 1],
    bar: 1,
    first: 1,
    last: 3,
    lane: 0,
    held: Array(5).fill(null),
    values: [490, 0, 0.5, 300, 0.1],
    pending: 0,
    latched: 0,
    latch: false,
    bpm: 144,
    swing: 52,
    wave: 'saw',
    small: false,
    eco: false,
    hasTiming: false,
    recoverable: false,
    undo: false,
    redo: false,
    locked: false,
    dirty: false,
    seed: 303,
    take: false,
    compare: false,
    demoB: false,
    sideB: false,
    heard: 0,
    completeBars: 0,
    takeRate: 0,
    punchDone: false,
    unsaved: false,
    sections: [
      { first: 1, last: 3, name: 'Intro' },
      { first: 5, last: 6, name: 'Peak' },
    ],
    expanded: true,
    sectionName: 'Intro',
    curve: 'linear',
    phraseLabel: '',
    ...patch,
  }
}

export function trace() {
  const wasm = readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm')
  const module = new WebAssembly.Module(wasm)
  const h = engine(module)
  h.input(readFileSync('../compositions/ap-001/pressure-evolution.json'), 0)
  const info = h.info()
  const journal = historyView(songHistory(module, h.score()), false, false)
  let cursor = { bar: 1, step: 1, pattern: info.order[0], seed: 303 }
  let held = Array(5).fill(null)
  const steps = []
  let stale
  for (const id of [
    'copy',
    'step4',
    'raise',
    'longer',
    'accent',
    'assign',
    'insert',
    'remove',
    'vary',
    'square',
    'faster',
    'more',
    'Cutoff',
    'Resonance',
    'ramp',
    'score',
  ]) {
    const meta = h.info()
    const song = JSON.parse(new TextDecoder().decode(h.score()))
    const state = arrangement(song.patterns[cursor.pattern - 1].steps, {
      ...cursor,
      journal,
      held,
      revision: meta.revision,
      order: meta.order,
      patterns: song.patterns.length,
      last: meta.order.length,
      bankPage: Math.floor((cursor.pattern - 1) / 16),
      wave: meta.wave,
      bpm: song.bpm,
      swing: song.swing,
      values: meta.points[cursor.bar - 1],
      sections: meta.sections,
      expanded: false,
      recoverable: !!stale,
      undo: !!stale,
      dirty: !!stale,
    })
    const lane = ['Cutoff', 'Resonance'].indexOf(id)
    const input =
      lane < 0 ? { press: id } : { gesture: { _tag: 'Turn', index: lane, value: lane === 0 ? 6000 : 1 } }
    const { keys, command } = nativeChain(state, input)
    assert.ok(command, id)
    steps.push({ id, lane, keys })
    switch (command.kind) {
      case 'voice':
        held[command.index] = command.value
        break
      case 'select':
        assert.equal(command.target, 'step')
        cursor.step = command.index
        break
      case 'edit':
        h.edit(command.revision, command.action)
        stale ??= command
        cursor = command.cursor
        if (command.release) held = Array(5).fill(null)
        break
      default:
        assert.deepEqual(command, { kind: 'key', id: 'score' })
    }
  }
  const bytes = h.score()
  assert.throws(() => h.edit(stale.revision, stale.action), /revision/)
  assert.deepEqual(h.score(), bytes)
  return { steps, score: Buffer.from(bytes).toString('base64') }
}
