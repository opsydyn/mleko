// Exercise the same DOM-free entry point as JSValue.callWithArguments in AppKit.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const js = readFileSync(join(process.env.ACID_PAL_DIST || 'dist', 'Dials.js'), 'utf8')
const ranges = [
  ['Cutoff', 40, 6000, Math.sqrt(40 * 6000), 'Hz', ['40', '490', '6k']],
  ['Resonance', 0, 1, 0.5, '%', ['0', '50', '100']],
  ['Env Mod', 0, 1, 0.5, '%', ['0', '50', '100']],
  ['Decay', 60, 1500, 300, 'ms', ['60', '300', '1.5k']],
  ['Accent', 0, 1, 0.5, '%', ['0', '50', '100']],
]
function bank() {
  const render = runInNewContext(js, {})
  return (index, value, gesture = null, held = false, epoch = 1) =>
    JSON.parse(render(JSON.stringify({ index, epoch, value, held, gesture })))
}
const pressed = { _tag: 'Pressed', at: 0 }
const move = (at, fine = false) => ({ _tag: 'Moved', at, fine })

test('all five readouts, endpoints, tapers and labels follow Rust without edits', () => {
  const dial = bank()
  ranges.forEach(([label, min, max, mid, unit, legends], index) => {
    for (const [value, angle] of [[min, -135], [mid, 0], [max, 135]]) {
      const face = dial(index, value, null, true)
      assert.deepEqual([face.label, face.min, face.max, face.unit, face.legends], [label, min, max, unit, legends])
      assert.equal(face.value, value)
      assert.equal(face.held, true)
      assert.ok(Math.abs(face.angle - angle) < 1e-10)
      assert.equal(face.marks.length, 21)
      face.marks.forEach((mark, i) => assert.ok(Math.abs(mark - (i * 13.5 - 135)) < 1e-7))
      assert.ok(!('edit' in face))
    }
  })
  assert.deepEqual(dial(0, 1360).digits, ['bc', 'abcdg', 'acdefg', 'abcdef'])
  assert.deepEqual(dial(1, 0.555).digits, ['', '', 'acdfg', 'acdefg'])
  assert.equal(dial(2, 0.275).valueText, '28 %')
  assert.equal(dial(3, 400.45).valueText, '400 ms')
  assert.equal(dial(4, 0).valueText, '0 %')
  assert.throws(() => dial(5, 0), /Unknown voice control/)
})

test('drag, Shift, detent, clamps, hold, release and reset on both tapers', () => {
  const dial = bank()
  ranges.forEach(([, min, max, mid], i) => {
    assert.ok(!dial(i, min, pressed).edit)
    const half = dial(i, min, move(100)).edit.value
    assert.ok(Math.abs(half - mid) < 1e-10)
    const fine = dial(i, half, move(116, true)).edit.value
    assert.ok(Math.abs(fine - (min === 0 ? 0.51 : min * Math.pow(max / min, 0.51))) < 1e-10)
    assert.equal(dial(i, fine, move(16)).edit.value, min)
    assert.equal(dial(i, min, move(260)).edit.value, max)
    assert.ok(!dial(i, max, { _tag: 'Released' }).edit)
    assert.equal(dial(i, mid, 'hold').edit.value, mid)
    assert.equal(dial(i, mid, 'hold', true).edit.value, null)
    assert.equal(dial(i, mid, { _tag: 'Reset' }).edit.value, min)
  })
})

test('interleaved moves keep independent positions across web updates and stale drags expire', () => {
  const dial = bank()
  dial(3, 60, pressed)
  dial(4, 0.1, pressed)
  assert.ok(!dial(2, 0.3, move(30)).edit)
  assert.ok(!dial(0, 899, null, true).edit)
  assert.equal(dial(3, 60, move(100)).edit.value, 300)
  assert.equal(dial(4, 0.1, move(60)).edit.value, 0.4)
  for (const i of [3, 4]) {
    const value = ranges[i][3]
    assert.ok(!dial(i, value, move(150), false, 2).edit)
    assert.equal(dial(i, value, null, false, 2).value, value)
  }
})

function panel() {
  const render = runInNewContext(js, {})
  const send = input => JSON.parse(render(JSON.stringify({ studio: true, ...input })))
  const notes = Array(16).fill('rest')
  notes[0] = { note: { pitch: 38, gate: 7, accent: true, slide: false } }
  notes[1] = 'tie'
  notes[15] = { note: { pitch: 96, gate: 11, accent: false, slide: true } }
  const reply = {
    serial: 1, phase: 'ready', mode: 'live', name: 'Local score', controls: { epoch: 2 },
    revision: '9007199254740993', bars: 3, bpm: 144, swing: 52, rate: 48000,
    position: { bar: 1, step: 1, pattern: 13, notes }, wave: 'saw', period: 512,
    meter: { frame: 0, moves: 0, callbacks: 0, peak: 0 },
  }
  return { reply, send, press: (press, confirmed = false) => send({ press, confirmed }) }
}
const key = (deck, id) => deck.keys.find(k => k.id === id)

test('transport and recorder use host state, respect take protection and require confirmation', () => {
  const { reply, send, press } = panel()
  const initial = send({ reply })
  assert.equal(new Set(initial.keys.map(k => k.id)).size, 42)
  for (const { rect: [x, y, w, h] } of initial.keys) {
    assert.ok(x >= 0 && x + w <= 800 && y >= 0 && y + h <= 616)
  }
  assert.deepEqual(press('play').command, { kind: 'play', mode: 'live' })
  assert.deepEqual(press('record').command, { kind: 'play', mode: 'record' })
  assert.deepEqual(press('small').command, { kind: 'period', frames: 256 })
  assert.deepEqual(press('square').command, { kind: 'oscillator', wave: 'square' })
  for (const k of ['save', 'replay', 'discard', 'wav', 'undo', 'previous']) assert.ok(!press(k).command)
  const take = { wave: 'square', rate: 48000, frames: 48000, moves: 8 }
  send({ reply: { ...reply, serial: 2, unsaved: true, take } })
  for (const k of ['raise', 'open', 'demo', 'record']) assert.ok(!press(k).command)
  assert.ok(press('discard').confirm && !press('discard').command)
  assert.deepEqual(press('discard', true).command, { kind: 'discard', confirmed: true })
  assert.deepEqual(press('replay').command, { kind: 'play', mode: 'replay' })
  for (const k of ['save', 'wav']) assert.equal(press(k).command.kind, k)
  const replay = send({ reply: { ...reply, serial: 3, phase: 'playing', mode: 'replay', take } })
  assert.ok(key(replay, 'square').on && key(replay, 'square').disabled)
  send({ reply: { ...reply, serial: 4, exporting: true, take } })
  for (const k of ['play', 'record', 'wav', 'discard']) assert.ok(!press(k, true).command)
  assert.deepEqual(press('stop').command, { kind: 'stop' })
})

test('step selection never writes and edit commands preserve articulation, epoch and revision', () => {
  const { reply, send, press } = panel()
  send({ reply })
  const meta = { kind: 'write_step', epoch: 2, revision: reply.revision, bar: 1, step: 1 }
  for (const [id, patch] of [['raise', { pitch: 39 }], ['shorter', { gate: 6 }],
    ['slide', { slide: true }], ['accent', { accent: false }]]) {
    assert.deepEqual(press(id).command, { ...meta, value: { note: { ...reply.position.notes[0].note, ...patch } } })
  }
  assert.deepEqual(press('rest').command, { ...meta, value: 'rest' })
  assert.ok(!press('tie').command)
  assert.ok(!press('step2').command)
  assert.equal(press('tie').command.value, 'tie')
  assert.equal(press('rest').command.value.note.pitch, 38)
  assert.equal(press('rest').command.step, 3)
  assert.ok(!press('raise').command)
  assert.ok(key(press('step15'), 'step15').pad.selected)
  assert.ok(!press('raise').command && !press('longer').command)
  send({ reply: { ...reply, serial: 2, dirty: true } })
  assert.equal(press('undo').command.revision, reply.revision)
  assert.equal(press('score').command.kind, 'save_score')
  assert.ok(!press('open').command)
  send({ reply: { ...reply, serial: 3, locked: true } })
  assert.ok(!press('lower').command && !press('rest').command)
})

test('the playhead and articulation follow the same step and ignore stale snapshots', () => {
  const { reply, send, press } = panel()
  send({ reply })
  for (let step = 1; step <= 16; step++) {
    const d = send({ reply: { ...reply, serial: 1 + step, phase: 'playing', mode: 'record',
      position: { ...reply.position, step } } })
    assert.deepEqual(d.keys.filter(k => k.pad?.playing).map(k => k.id), ['step' + (step - 1)])
    assert.equal(key(d, 'accent').on, step === 1)
    assert.equal(key(d, 'slide').on, step === 16)
    assert.equal(key(d, 'tie').on, step === 2)
    assert.ok(key(d, 'record').on && !press('rest').command)
  }
  assert.equal(send({ reply }).status, 'RECORD')
  assert.ok(!press('play').command)
})
