// Exercise the shared contract in a DOM-free renderer, then compare it
// with the production Effect Knobs bundle. check_parity.py drives real DOM
// clicks against that same bundle using the Rust session protocol.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { arrangement, nativeChain } from './parity-arrangement.mjs'
import { chainPress } from './chain-commands.ts'
import { historyView, historyName, heardChange, reviewAnchor } from './history-model.ts'
import { songHistory } from './song-history.ts'
import { stepValue, voiceChange } from './instrument.ts'

const bundle = await build({
  entryPoints: ['studio-session.ts'],
  bundle: true,
  write: false,
  platform: 'browser',
  globalName: 'Session',
  format: 'iife',
  preserveSymlinks: true,
  conditions: ['@pleat/source', '@effect-knobs/source'],
})
const { receive, panel, press } = runInNewContext(bundle.outputFiles[0].text + '\nSession', {
  TextEncoder,
  TextDecoder,
})
const plain = (x) => JSON.parse(JSON.stringify(x))
const snapshot = () => {
  const notes = Array(16).fill('rest')
  notes[0] = { note: { pitch: 12, gate: 1, accent: true, slide: false } }
  notes[1] = 'tie'
  notes[15] = { note: { pitch: 96, gate: 11, accent: false, slide: true } }
  return {
    serial: 12,
    name: 'Pressure',
    phase: 'ready',
    mode: 'live',
    take: null,
    unsaved: false,
    dirty: false,
    rate: 48000,
    requested: 512,
    period: 512,
    revision: '18446744073709551614',
    locked: false,
    wave: 'saw',
    exporting: false,
    loaded: false,
    bpm: 140,
    bars: 2,
    swing: 50,
    controls: { held: Array(5).fill(null), epoch: 4, version: 30 },
    position: { bar: 1, step: 1, pattern: 13, notes },
    meter: { frame: 0, callbacks: 0, moves: 0, peak: 0, values: [100, 0, 0.2, 100, 0.1] },
  }
}

test('pad selection is local, serials are monotonic, epoch changes retire a cursor', () => {
  const r = snapshot()
  const initial = receive(r)
  const { selection, command } = press(panel(initial), 'step2')
  assert.equal(command, undefined)
  assert.equal(selection.cursor, 2)
  assert.equal(initial.cursor, 0)
  assert.equal(receive({ ...r, serial: 11, loaded: true }, selection), selection)
  assert.equal(receive({ ...r, locked: true }, selection), selection)
  assert.equal(receive({ ...r, serial: 13 }, selection).cursor, 2)
  assert.equal(receive({ ...r, serial: 13, controls: { ...r.controls, epoch: 5 } }, selection).cursor, 0)
  assert.equal(receive({ ...r, serial: 13, position: { ...r.position, bar: 2 } }, selection).cursor, 0)
  assert.deepEqual(plain(press(panel(selection), 'rest').command), {
    kind: 'write_step',
    epoch: 4,
    revision: '18446744073709551614',
    bar: 1,
    step: 3,
    value: { note: { pitch: 12, gate: 7, accent: false, slide: false } },
  })
  for (const id of ['step-1', 'step16', 'step01', 'constructor', '__proto__', 'approve', 'unknown']) {
    assert.deepEqual(plain(press(panel(initial), id)), {})
  }
})

test('step commands preserve articulation, reject boundaries and respect a score lock', () => {
  const {
    position: { notes },
  } = snapshot()
  const old = structuredClone(notes)
  for (const [index, ids] of [
    [1, ['lower', 'shorter', 'tie']],
    [2, ['raise', 'slide', 'tie']],
    [4, ['tie', 'accent']],
    [16, ['raise', 'longer']],
  ]) {
    for (const id of ids) assert.equal(stepValue(notes, index, id, false), undefined)
  }
  for (const step of [0, 17, 1.5, NaN]) assert.equal(stepValue(notes, step, 'rest', false), undefined)
  assert.equal(stepValue(notes, 1, 'raise', true), undefined)
  assert.deepEqual(stepValue(notes, 16, 'lower', false), { note: { ...notes[15].note, pitch: 95 } })
  assert.equal(stepValue(notes, 3, 'tie', false), 'tie')
  assert.deepEqual(notes, old)
})

test('busy and out-of-order states cannot leak commands, Stop stays available', () => {
  const r = snapshot()
  const busy = panel(receive(r), true)
  for (const id of [...Object.keys(busy.keys), 'step1']) {
    if (id !== 'stop') assert.deepEqual(plain(press(busy, id, true)), {})
  }
  assert.deepEqual(plain(press(busy, 'stop')), { command: { kind: 'stop' } })
  const take = { rate: 48000, wave: 'square', moves: 1, frames: 42000 }
  const replay = panel(receive({ ...r, mode: 'replay', phase: 'playing', take, serial: 14 }))
  assert.equal(replay.keys.square.on, true)
  assert.equal(press(replay, 'discard', true).command, undefined)
  assert.equal(press(replay, 'rest').command, undefined)
  assert.equal(press(replay, 'reset').command.epoch, 4)
  assert.equal(replay.peak, 0)
  assert.equal(
    panel(receive({ ...r, meter: { ...r.meter, callbacks: 1, min_frames: 256, max_frames: 512 } })).timing,
    true,
  )
})

test('manual zero survives, only release writes null, invalid gestures never reach the host', () => {
  assert.deepEqual(voiceChange({ _tag: 'Hold', index: 4 }, 0, false), { index: 4, value: 0 })
  assert.deepEqual(voiceChange({ _tag: 'Hold', index: 4 }, 0, true), { index: 4, value: null })
  for (const [index, value] of [
    [5, 0],
    [0, 0],
    [1, -1],
    [2, 1.001],
    [3, 1501],
    [4, Infinity],
    [2, NaN],
    [0.2, 0],
  ]) {
    assert.equal(voiceChange({ _tag: 'Turn', index, value }, 100, false), undefined)
  }
})

const native = readFileSync(join(process.env.ACID_PAL_DIST || 'dist', 'Dials.js'), 'utf8')
const renderer = () => {
  const render = runInNewContext(native, {})
  return (input) => JSON.parse(render(JSON.stringify(input)))
}
test('native renderer agrees on every key across playback, stop, locks, take and export', () => {
  const send = renderer()
  const take = { wave: 'square', moves: 3, frames: 48000, rate: 48000 }
  const phases = [
    {},
    { dirty: true },
    { locked: true },
    { take },
    { take, unsaved: true },
    { take, exporting: true },
    { phase: 'playing' },
    { phase: 'playing', mode: 'record' },
    { phase: 'playing', mode: 'replay', take },
    { phase: 'stopping', mode: 'record' },
    { phase: 'complete' },
    { phase: 'fault', error: 'Device disconnected' },
  ]
  let previous
  for (const [i, patch] of phases.entries()) {
    const reply = { ...snapshot(), ...patch, serial: 50 + i, loaded: true }
    const view = panel(receive(reply, previous))
    previous = view.session
    const response = send({ studio: true, reply })
    assert.equal(response.status, view.status)
    assert.equal(response.message, view.message)
    assert.equal(response.take, view.takeLabel)
    assert.equal(response.info, view.takeInfo)
    assert.equal(response.keys.length, 42)
    assert.deepEqual(
      response.keys.map((k) => k.id).sort(),
      [...Object.keys(view.keys), ...view.pads.map((p) => p.id)].sort(),
    )
    for (const k of response.keys) {
      const expected = view.keys[k.id] ?? view.pads.find((p) => p.id === k.id)
      assert.deepEqual([k.disabled, k.on], [expected.disabled, expected.on])
      if (k.pad) {
        for (const field of Object.keys(k.pad)) assert.equal(k.pad[field], expected[field])
        continue
      }
      const result = send({ studio: true, press: k.id })
      const wanted = plain(press(view, k.id))
      assert.equal(result.confirm, !!wanted.confirm)
      assert.deepEqual(result.command, wanted.command)
      if (k.disabled) assert.equal(result.command, undefined)
    }
  }
})
test('native hold, release and endpoint commands carry the same epoch and units on all lanes', () => {
  const send = renderer()
  for (const [index, value] of [40, 0, 0, 60, 0].entries()) {
    const input = { index, value, epoch: 18, held: false }
    const hold = { kind: 'edit', epoch: 18, index, value }
    assert.deepEqual(send({ ...input, gesture: 'hold' }).edit, hold)
    assert.deepEqual(send({ ...input, held: true, gesture: 'hold' }).edit, { ...hold, value: null })
    const max = [6000, 1, 1, 1500, 1][index]
    assert.deepEqual(send({ ...input, gesture: { _tag: 'Jumped', position: 1 } }).edit, {
      ...hold,
      value: max,
    })
  }
})

const chain = (patch = {}) => arrangement(snapshot().position.notes, patch)
const action = (m, press) => nativeChain(m, { press }).command

test('arrangement selection, live fill, latch, return and cancellation use the current bank and bar', () => {
  const ready = chain()
  assert.deepEqual(action(ready, 'pad4'), { kind: 'select', target: 'pad', index: 4 })
  for (const id of [
    'pad0',
    'pad5',
    'bar7',
    'bar999',
    'step0',
    'step17',
    'step04',
    'page1',
    'span3',
    '__proto__',
  ]) {
    assert.equal(action(ready, id), undefined)
  }
  const live = chain({ mode: 'record' })
  const replies = { names: [], linked: false, answer: 0, offset: 0, next: 0, at: 0, count: 0, conductor: 0 }
  const guided = { ...live, replies }
  assert.deepEqual(action(guided, 'conduct'), { kind: 'cue', mode: 5, pattern: 0 })
  assert.deepEqual(action({ ...live, replies: { ...replies, conductor: 2 } }, 'conduct'), {
    kind: 'cue',
    mode: 4,
    pattern: 0,
  })
  for (const patch of [{ mode: 'replay' }, { locked: true }, { pending: 3 }, { latched: 2 }])
    assert.equal(action({ ...guided, ...patch }, 'conduct'), undefined)
  assert.deepEqual(action(live, 'pad3'), { kind: 'cue', mode: 1, pattern: 3 })
  assert.deepEqual(action({ ...live, latch: true }, 'pad3'), { kind: 'cue', mode: 2, pattern: 3 })
  assert.deepEqual(action(live, 'return'), { kind: 'cue', mode: 3, pattern: 0 })
  assert.equal(action(live, 'cancel'), undefined)
  assert.deepEqual(action({ ...live, pending: 67 }, 'cancel'), { kind: 'cue', mode: 0, pattern: 0 })
  for (const patch of [
    { bar: 6 },
    { locked: true },
    { mode: 'replay' },
    { mode: 'punch' },
    { loading: true },
    { mode: 'loop' },
  ]) {
    assert.equal(action({ ...live, ...patch }, 'pad2'), undefined)
  }
})

test('portable arrangement edits retain revisions, range, held zero and section lengths', () => {
  const m = chain({ held: [null, 0, null, 400, null] })
  for (const id of [
    'lower',
    'shorter',
    'longer',
    'raise',
    'mark',
    'unmark',
    'duplicate',
    'earlier',
    'later',
    'assign',
    'double',
    'insert',
    'remove',
    'solo',
    'copy',
    'vary',
    'ramp',
    'write',
    'saw',
    'faster',
  ]) {
    const cmd = action(m, id)
    assert.deepEqual(cmd, chainPress(m, id), id)
    if (cmd?.kind === 'edit') assert.equal(cmd.revision, '9007199254740993')
    for (const patch of [
      { locked: true },
      { exporting: true },
      { loading: true },
      { mode: 'play' },
      { take: true },
      { review: 'MCP' },
    ]) {
      assert.equal(action({ ...m, ...patch }, id), undefined, id)
    }
  }
  assert.deepEqual(action(m, 'ramp').action, {
    op: 'automate',
    first: 1,
    last: 3,
    target: m.held,
    curve: 'linear',
  })
  assert.equal(action(m, 'ramp').release, true)
  assert.equal(action({ ...m, last: 1 }, 'ramp'), undefined)
  assert.equal(action(chain(), 'write'), undefined)
  assert.deepEqual(action(m, 'later').range, { first: 4, last: 6 })
  assert.deepEqual(action({ ...m, first: 5, last: 6 }, 'earlier').range, { first: 1, last: 2 })
  assert.deepEqual(action(m, 'duplicate').range, { first: 4, last: 6 })
  assert.equal(action({ ...m, order: Array(256).fill(1) }, 'duplicate'), undefined)
  assert.deepEqual(action(m, 'vary').action, { op: 'vary', pattern: 1, seed: 303 })
  assert.equal(action(m, 'vary').cursor.seed, 304)
})

test('punch writes one armed lane and approval requires both sides plus a stopped review', () => {
  const m = chain({ take: true, takeRate: 48000, completeBars: 3, lane: 1 })
  assert.deepEqual(action(m, 'punch'), {
    kind: 'launch',
    mode: 'punch',
    frames: 512,
    punch: { first: 1, last: 3, lane: 1 },
  })
  for (const patch of [{ takeRate: 44100 }, { completeBars: 2 }, { compare: true }, { locked: true }]) {
    assert.equal(action({ ...m, ...patch }, 'punch'), undefined)
  }
  const gesture = { _tag: 'Hold', index: 1 }
  const recording = { ...m, mode: 'punch' }
  assert.deepEqual(nativeChain(recording, { gesture }).command, { kind: 'voice', index: 1, value: 0 })
  assert.equal(nativeChain(recording, { gesture: { ...gesture, index: 0 } }).command, undefined)
  assert.equal(nativeChain({ ...recording, punchDone: true }, { gesture }).command, undefined)
  const review = chain({ review: 'MCP', heard: 3 })
  for (const patch of [
    { review: '' },
    { heard: 1 },
    { heard: 2 },
    { mode: 'loop' },
    { loading: true },
    { locked: true },
  ]) {
    assert.equal(action({ ...review, ...patch }, 'approve'), undefined)
  }
  assert.equal(nativeChain(review, { gesture }).command, undefined)
  assert.deepEqual(action(review, 'approve'), { kind: 'review', approve: true, revision: review.revision })
  assert.deepEqual(action(review, 'reject'), { kind: 'review', approve: false, revision: review.revision })
  assert.equal(action(review, 'record'), undefined)
  assert.equal(action(review, 'liveZip'), undefined)
})

test('confirmation protects both sides and cannot be reused for a different action', () => {
  const pair = chain({ take: true, compare: true, alternateUnsaved: true })
  for (const id of ['keep', 'clear', 'demo', 'open', 'song', 'agent']) {
    assert.equal(action(pair, id).kind, 'confirm')
    assert.deepEqual(action({ ...pair, confirm: id }, id), { kind: 'key', id })
    assert.equal(action({ ...pair, confirm: 'example' }, id).kind, 'confirm')
  }
  assert.equal(action({ ...pair, loading: true, confirm: 'clear' }, 'clear'), undefined)
  assert.deepEqual(action(chain({ small: true }), 'play'), { kind: 'launch', mode: 'play', frames: 256 })
  assert.deepEqual(action(chain({ bar: 6 }), 'inPoint').values, { first: 6, last: 6 })
  assert.deepEqual(action(chain({ bar: 1, first: 2 }), 'outPoint').values, { first: 1, last: 1 })
})

test('both renderers bind checkpoint, comparison and restoration to the same full identities', () => {
  const wasm = new WebAssembly.Module(
    readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
  )
  const book = songHistory(wasm, readFileSync('../compositions/ap-001/the-harmonica.json'))
  const original = book.state.head
  const packet = readFileSync('../compositions/ap-001/the-harmonica.review.json', 'utf8')
  const { tip: proposal } = book.change(book.state, { kind: 'stage', packet })
  const m = chain({ journal: historyView(book, true, true) })
  const same = (model, key) => {
    const native = nativeChain(model, { press: key })
    assert.deepEqual(native.journal, model.journal)
    assert.deepEqual(native.command, chainPress(model, key))
    return native.command
  }
  const recorded = { ...m, take: true, completeBars: 3 }
  assert.deepEqual(same(recorded, 'promote'), {
    kind: 'promote',
    first: 1,
    last: 3,
    pin: { head: original, tip: proposal },
  })
  for (const patch of [{ completeBars: 2 }, { locked: true }, { mode: 'replay' }])
    assert.equal(same({ ...recorded, ...patch }, 'promote'), undefined)
  assert.equal(m.journal.status, 'pending')
  assert.match(m.journal.detail, /81–120.*Mirage → Signals.*Signals → Mirage/)
  assert.match(m.journal.changes, /Cutoff.*Accent/)
  assert.equal(same(m, 'comparePlan').target, proposal)
  for (const key of [
    'versions',
    'proposals',
    'item0',
    'older',
    'newer',
    'checkpoint',
    'saveHistory',
    'importPlan',
  ])
    same(m, key)
  for (const patch of [{ mode: 'play' }, { mode: 'loop' }, { loading: true }, { exporting: true }]) {
    const busy = { ...m, ...patch }
    for (const key of ['history', 'comparePlan', 'item0', 'saveHistory', 'importPlan'])
      assert.equal(same(busy, key), undefined)
    assert.deepEqual(nativeChain(busy, { name: 'Live' }).journal, m.journal)
  }
  for (const name of ['bad label', 'x'.repeat(65), 'start']) {
    const patch = historyName(m, name)
    const native = nativeChain(m, { name, press: 'checkpoint' })
    assert.deepEqual(native.journal, patch.journal)
    assert.deepEqual(native.command, chainPress({ ...m, ...patch }, 'checkpoint'))
    assert.equal(!!native.command, name === 'start')
  }
  const hearing = () =>
    chain({ review: 'A/B', journal: historyView(book, true, true, proposal, '', proposal) })
  assert.equal(same({ ...hearing(), heard: 3 }, 'approve'), undefined)
  // Synthetic ledger entry. The browser test records both real playback buffers.
  const { tip } = book.change(book.state, {
    kind: 'audition',
    proposal,
    render: {
      format: 'evolution-mono-f32le/1',
      first: 81,
      last: 120,
      frames: 3245070,
      rate: 48000,
      edge_frames: 96,
      crossfade_ms: 8,
      a: 'a'.repeat(64),
      b: 'b'.repeat(64),
    },
  })
  const preview = hearing()
  for (const patch of [
    { heard: 1 },
    { heard: 2 },
    { heard: 3, mode: 'loop' },
    { heard: 3, take: true },
    { heard: 3, locked: true },
  ]) {
    assert.equal(same({ ...preview, ...patch }, 'approve'), undefined)
  }
  const approve = same({ ...preview, heard: 3 }, 'approve')
  assert.deepEqual(approve.pin, { head: original, tip, proposal })
  const marked = chain({ journal: historyView(book, true, true) })
  const mark = nativeChain(marked, { name: 'start', press: 'checkpoint' }).command
  book.change(mark, { kind: 'checkpoint', name: mark.name })
  assert.throws(() => book.change(approve.pin, { kind: 'accept', proposal }))
  const accepted = same({ ...hearing(), heard: 3 }, 'approve')
  book.change(accepted.pin, { kind: 'accept', proposal })
  assert.equal(hearing().journal.status, 'accepted')
  assert.equal(same({ ...hearing(), heard: 3 }, 'approve'), undefined)
  assert.equal(same(hearing(), 'reject'), undefined)
  const old = chain({ journal: historyView(book, true, false, original) })
  const first = same(old, 'restoreVersion')
  assert.equal(first.kind, 'confirm')
  assert.equal(same({ ...old, confirm: first.id, take: true }, 'restoreVersion').target, original)
  const restore = same({ ...old, confirm: first.id }, 'restoreVersion')
  const nativeCopy = songHistory(wasm, book.bundle(), true)
  const webRestore = chainPress({ ...old, confirm: first.id }, 'restoreVersion')
  book.change(webRestore, { kind: 'restore', target: webRestore.target })
  nativeCopy.change(restore, { kind: 'restore', target: restore.target })
  assert.deepEqual(book.version(), nativeCopy.version())
  assert.equal(book.version().score, book.pair(proposal).base)
  assert.notEqual(book.state.head, original)
  const selected = chain({ journal: historyView(book, true, false, original), confirm: first.id })
  assert.equal(same(selected, 'restoreVersion').kind, 'confirm')
  assert.throws(() => book.change(restore, { kind: 'restore', target: original }))
  const pending = book.change(book.state, { kind: 'stage', packet }).tip
  book.change(book.state, { kind: 'edit', edit: { op: 'vary', pattern: 1, seed: 10 } })
  const stale = chain({
    review: 'A/B',
    heard: 3,
    journal: historyView(book, true, true, pending, '', pending),
  })
  assert.equal(stale.journal.status, 'stale')
  assert.equal(same(stale, 'approve'), undefined)
  assert.equal(same(stale, 'reject'), undefined)
  assert.equal(same(stale, 'closePlan').target, pending)
})

test('the first changed attack must pass on both sides, including after a loop wrap', () => {
  const d = (3 * 240) / 142
  const focus = 240 / 142 + (9.04 * 15) / 142
  assert.equal(heardChange(1, 1, focus, d), false)
  assert.equal(heardChange(focus + 0.05, 0.05, focus, d), false)
  assert.equal(heardChange(focus + 0.09, 0.15, focus, d), true)
  assert.equal(heardChange(0.07, 1, focus, d), false)
  assert.equal(heardChange(focus - 0.1, d, focus, d), true)
  assert.equal(heardChange(0.1, 0.1, 0, d), true)
  assert.equal(heardChange(0.09, 0.09, null, d), true)
})

test('the headless native adapter shows actual pattern scope, notes and lane changes', () => {
  const wasm = new WebAssembly.Module(
    readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
  )
  const source = readFileSync('../compositions/ap-001/the-harmonica.json')
  const book = songHistory(wasm, source)
  const base = book.version().score
  const plans = JSON.parse(readFileSync('../compositions/ap-001/the-harmonica.plans.json'))
  for (const plan of plans) {
    const packet = JSON.stringify({ ...plan, base })
    const { tip } = book.change(book.state, { kind: 'stage', packet })
    const journal = historyView(book, true, true, tip)
    const m = chain({ journal })
    const { command, journal: shown } = nativeChain(m, { press: 'comparePlan' })
    assert.deepEqual(shown, journal)
    assert.deepEqual(command, chainPress(m, 'comparePlan'))
    assert.equal(command.target, tip)
    const { change } = plan.recipe
    if (change.kind === 'automation') {
      assert.equal(reviewAnchor(book.pair(tip)), 82, 'bar 81 still plays the original settings')
      assert.match(shown.changes, /Cutoff · Resonance · Env Mod · Decay · Accent/)
    } else {
      assert.equal(reviewAnchor(book.pair(tip)), change.bar)
      assert.match(shown.detail, change.scope === 'shared' ? /All 10 uses/ : /only · Copy 13 → 21/)
      assert.match(shown.changes, /81, 82, 83, 85, 86, 89, 90, 93, 97, 99/)
      if (change.kind === 'step') assert.match(shown.detail, /A♯2 10\/12 → D3 10\/12 acc/)
    }
  }
  assert.equal(book.version().score, base)
  assert.equal(book.state.proposals.length, 5)
})

test('jam listening credit spans the complete phrase on one side, even after wrap', () => {
  const cue = { start: 2, end: 10 }
  assert.equal(heardChange(9.9, 9.9, cue, 12), false)
  assert.equal(heardChange(10.2, 8.3, cue, 12), true)
  assert.equal(heardChange(10.2, 8.1, cue, 12), false)
  assert.equal(heardChange(0.1, 10.2, cue, 12), true)
  assert.equal(heardChange(0.1, 9.9, cue, 12), false)
  assert.equal(heardChange(0.1, 8.1, { start: 0, end: 8 }, 8), true)
})

test('Jam 01 matches native commands, unsaved guards, local steps and dial lanes', () => {
  const wasm = new WebAssembly.Module(
    readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
  )
  const book = songHistory(wasm, readFileSync('../compositions/ap-001/the-harmonica.json'))
  const base = book.version().score
  const plans = JSON.parse(readFileSync('../compositions/ap-001/the-harmonica.jam.json'))
  const clean = chain({})
  for (const model of [clean, { ...clean, mode: 'play' }, { ...clean, dirty: true }]) {
    const view = nativeChain(model, { press: 'jam' })
    assert.deepEqual(view.command, chainPress(model, 'jam'))
  }
  assert.equal(chainPress({ ...clean, dirty: true }, 'jam').kind, 'confirm')
  assert.equal(chainPress({ ...clean, mode: 'play' }, 'jam'), undefined)
  for (const plan of plans) {
    const packet = JSON.stringify({ ...plan, base })
    const { tip } = book.change(book.state, { kind: 'stage', packet })
    const journal = historyView(book, true, true, tip)
    const m = chain({ journal })
    const { command, journal: shown } = nativeChain(m, { press: 'comparePlan' })
    assert.deepEqual(shown, journal)
    assert.equal(command.target, tip)
    assert.equal(chainPress(m, 'jam').kind, 'confirm')
    const compare = nativeChain(m, { press: 'compareBars' }).command
    assert.deepEqual(compare, chainPress(m, 'compareBars'))
    assert.deepEqual(compare.range, [m.first, m.last])
    assert.equal(compare.left, book.state.head)
    assert.equal(compare.target, tip)
    const passage = book.passage(compare.left, compare.target, [82, 83])
    assert.deepEqual([passage.first, passage.last], [82, 83])
    assert.ok(passage.changes.some((x) => x.detail.some((d) => d.includes('Cutoff'))))
    assert.match(shown.prompt, /81–84 in full/)
    assert.match(shown.detail, /Local steps/)
    assert.match(shown.changes, /Cutoff · Resonance/)
    const pair = book.pair(tip)
    const b = JSON.parse(pair.candidate)
    const a = JSON.parse(base)
    assert.equal(b.revision, a.revision + 1)
    assert.deepEqual(b.patterns.slice(0, a.patterns.length), a.patterns)
    for (const edit of plan.recipe.change.edits) {
      const row = pair.impact.phrase.find((p) => p.bar === edit.bar)
      assert.ok(row.steps.includes(edit.step))
      assert.deepEqual(b.patterns[row.to - 1].steps[edit.step - 1], edit.value)
    }
  }
  assert.equal(book.version().score, base)
  assert.equal(book.state.proposals.length, 3)
})

test('Buffer requires one 48 kHz take and keeps gestures exclusive to live replay', () => {
  const ready = chain({ take: true, takeRate: 48000 })
  assert.deepEqual(action(ready, 'buffer'), { kind: 'key', id: 'buffer' })
  for (const patch of [{ take: false }, { takeRate: 44100 }, { compare: true }, { mode: 'record' }, { review: 'MCP' }])
    assert.equal(action({ ...ready, ...patch }, 'buffer'), undefined)
  const playing = { ...ready, mode: 'buffer' }
  for (const key of ['buffer', 'punch', 'record', 'replay', 'listen', 'pad0', 'clear'])
    assert.equal(action(playing, key), undefined)
  assert.ok(action(playing, 'stop'))
  const gesture = { _tag: 'Hold', index: 1 }
  assert.equal(nativeChain(playing, { gesture }).command, undefined)
  assert.equal(nativeChain({ ...ready, mode: 'replay' }, { gesture }).command.kind, 'voice')
})

test('the keyboard jam shortcut and device-rate punch share the native and web eligibility rules', () => {
  const ready = chain({ small: true })
  const expected = { kind: 'launch', mode: 'record', frames: 256, jamKeys: true }
  assert.deepEqual(action(ready, 'jamKeys'), expected)
  assert.deepEqual(chainPress(ready, 'jamKeys'), expected)
  for (const patch of [{ locked: true }, { order: [1] }, { take: true }, { loading: true }, { mode: 'play' }]) {
    assert.equal(action(chain(patch), 'jamKeys'), undefined)
  }
  const take = chain({ take: true, takeRate: 44100, completeBars: 6 })
  assert.equal(action(take, 'punch'), undefined)
  assert.equal(action({ ...take, nativeAudio: true }, 'punch').mode, 'punch')
})

test('the native arrangement adapter uses the studio route, personality and live mix state', () => {
  const wasm = new WebAssembly.Module(
    readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
  )
  const book = songHistory(wasm, readFileSync('../compositions/ap-001/countercurrent.json'))
  const model = chain({
    route: { from: 'hypnotic', via: 'psychedelic', to: 'peak_time' },
    mixOpen: true, mix: [520,0.74,0.58,215,0.78,1,1,0,0,0,1],
    order: Array(72).fill(1), last: 8, journal: historyView(book, false, false),
  })
  const draft = action(model, 'styleIndustrial')
  assert.equal(draft.draft.personality, 'industrial')
  assert.equal(draft.draft.head, book.state.head)
  assert.equal(action(model, 'arcDraft').draft.evolution.via, 'psychedelic')
  assert.equal(action(model, 'duetMix').values.mixOpen, false)
  const live = { ...model, mode: 'record', replies: {
    names: [], linked: false, answer: 0, offset: 0, next: 0, at: 0, count: 0,
  }}
  assert.deepEqual(action(live, 'liveEvolve'), { kind: 'cue', mode: 6, pattern: 134 })
  assert.equal(action(live, 'styleIndustrial'), undefined)
  assert.deepEqual(action(live, 'playerSolo'), { kind: 'mix', index: 10, value: 0 })
  assert.equal(action({ ...live, loading: true }, 'playerSolo'), undefined)
})
