import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const module = new WebAssembly.Module(readFileSync('../target/wasm32-unknown-unknown/release/acid_pal.wasm'))
function player(fitted = false, loops = false) {
  const api = new WebAssembly.Instance(module).exports
  const address = api.init(fitted, loops)
  const pcm = new Float32Array(api.memory.buffer, address, 512)
  const audio = n => {
    const out = new Float32Array(n)
    for (let i = 0; i < n; i += 128) {
      const size = Math.min(n - i, 128)
      api.render(size)
      out.set(pcm.subarray(0, size), i)
    }
    return out
  }
  return { ...api, pcm, audio }
}
const frame = bar => Math.round(bar * 240 * 48000 / 142)
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected)

test('Pressure downbeats, limits and stopped transport', () => {
  const p = player()
  assert.equal(p.frames(), frame(48))
  assert.deepEqual([0, 1, 2, 3, 4].map(i => Math.round(p.panel(i)*100)), [9000, 34, 28, 21000, 24])
  for (const [i, value] of [[5, 1], [0, 0], [0, NaN], [1, 1.1], [2, -2], [3, 20], [4, Infinity]]) {
    assert.equal(p.control(i, value), 0)
  }
  for (let bar = 0; bar < 48; bar++) {
    assert.equal(p.cue(bar), 1)
    assert.equal(p.frame(), frame(bar))
  }
  assert.equal(p.cue(48), 0)
  assert.ok(p.audio(256).every(x => x === 0))
  assert.equal(p.frame(), frame(47))
  p.play(1)
  const end = p.audio(frame(48) - frame(47) + 256)
  assert.equal(p.running(), 0)
  assert.ok(end.slice(-257).every(x => x === 0))
  p.play(1)
  assert.equal(p.frame(), 0)
})

test('each panel control changes the four signals on a phrase with both note types', () => {
  function phrase(index) {
    const p = player()
    p.cue(16)
    if (index !== null) assert.equal(p.control(index, [1063, .36, .74, 65, 0][index]), 1)
    p.play(1)
    const output = new Float32Array(4 * 16384)
    for (let i = 0; i < 16384; i += 128) {
      p.render_stems(128)
      output.set(p.pcm, i * 4)
    }
    assert.ok(output.every(x => Math.abs(x) < 1))
    return output
  }
  const auto = phrase(null)
  for (let index = 0; index < 5; index++) {
    const edit = phrase(index)
    const energy = [0, 0, 0, 0]
    for (let i = 0; i < edit.length; i++) energy[i % 4] += (auto[i] - edit[i]) ** 2
    assert.ok(energy.every(x => x > .001), 'control ' + index + ' differences ' + energy)
  }
})

test('five millisecond capture and hand-back follow continuing automation', () => {
  const p = player()
  const auto = player()
  p.play(1)
  auto.play(1)
  const targets = [750, .94, .84, 1200, .56]
  targets.forEach((v, i) => assert.equal(p.control(i, v), 1))
  p.audio(120)
  close(p.panel(0), 420)
  p.audio(120)
  targets.forEach((v, i) => close(p.panel(i), v))
  p.cue(16)
  auto.audio(240)
  auto.cue(16)
  p.audio(1024)
  targets.forEach((v, i) => close(p.panel(i), v))
  targets.forEach((_, i) => p.control(i, -1))
  p.audio(240)
  auto.audio(1024 + 240)
  targets.forEach((_, i) => close(p.panel(i), auto.panel(i)))
  assert.equal(p.frame(), auto.frame())
})

test('A/B and wave changes fade to already running voices over 384 samples', () => {
  const p = player()
  const reference = player()
  for (const voice of [p, reference]) {
    voice.cue(36)
    voice.play(1)
    voice.audio(12800)
  }
  p.select(1, 1)
  const out = p.audio(1024)
  for (let i = 0; i < out.length; i++) {
    reference.render_stems(1)
    const [a, b, c, d] = reference.pcm
    const t = Math.min((i + 1) / 384, 1)
    close(out[i], (1 - t) ** 2 * a + t * (1 - t) * (b + c) + t ** 2 * d)
  }
  assert.equal(p.frame(), reference.frame())
  assert.ok(p.peak() > 0)
  assert.equal(p.peak(), 0)
})

test('two-bar and full loops wrap on the exact sample with no growing heap', () => {
  const p = player()
  p.cue(28)
  p.repeat(2)
  p.play(1)
  const n = frame(30) - frame(28)
  const first = p.audio(n)
  assert.equal(p.frame(), frame(28))
  const second = p.audio(n)
  assert.equal(first.findIndex((v, i) => v !== second[i]), -1)
  p.audio(1024)
  p.cue(47)
  p.audio(240)
  p.repeat(1)
  p.audio(frame(48) - frame(47))
  assert.equal(p.frame(), 0)
  assert.equal(p.running(), 1)
  p.audio(512)
  p.play(0)
  assert.ok(p.audio(512).slice(240).every(x => x === 0))
  assert.equal(p.frame(), 752)
  assert.ok(p.memory.buffer === p.pcm.buffer)
})

import { readTake, loadTake } from './take.js'
import { renderPair, measure } from './render.js'
import { unzipSync, strFromU8 } from 'fflate'

test('the sample clock survives JSON and both export paths share the exact performance', () => {
  const source = player()
  source.cue(28)
  source.record()
  source.audio(512)
  source.control(4, 1)
  source.audio(13952)
  source.control(0, 1144)
  source.audio(11952)
  source.control(0, -1)
  source.audio(5731)
  source.play(0)
  const doc = readTake(source)
  const p = player()
  assert.equal(doc.bar, 29)
  assert.equal(doc.moves[0][0], frame(28) + 512)
  assert.equal(doc.moves[2][2], null)
  assert.equal(loadTake(p, doc), true)
  for (const corrupt of [
    { bar: 0 }, { format: 'bad file' }, { frames: 1 }, { initial: [null] },
    { rate: 44100 }, { moves: [...doc.moves].reverse() }, { moves: [[frame(28), 1, 1.1]] },
    { moves: [[frame(28), 1, -1]] }, { moves: [[frame(28), 1.1, 0]] },
  ]) {
    assert.equal(loadTake(p, { ...doc, ...corrupt }), false)
    assert.deepEqual(readTake(p), doc)
  }
  assert.throws(() => measure(new Float32Array(19000)), /0.4 seconds/)
  assert.throws(() => measure(new Float32Array(24000)), /silent/)
  for (const [accent, fitted] of [[true, false], [false, false], [false, true]]) {
    const files = unzipSync(renderPair({module, take: doc, accent, fitted, square: !accent}))
    if (fitted) assert.ok(files['Pressure-B-Fitted-Square.wav'])
    assert.deepEqual(JSON.parse(strFromU8(files['Pressure.take.json'])), doc)
    const { levels, targetLUFS } = JSON.parse(strFromU8(files['levels.json']))
    assert.equal(levels.length, 2)
    for (const {name} of levels) {
      const wav = Buffer.from(files[name])
      assert.equal(wav.readUInt16LE(22), 1)
      assert.equal(wav.readUInt32LE(24), 48000)
      assert.equal(wav.readUInt16LE(34), 24)
      assert.equal(wav.readUInt32LE(40), 3 * doc.frames)
      assert.equal(wav.readUInt32LE(4) + 8, wav.length)
      const track = Float32Array.from({length: doc.frames}, (_, i) => wav.readIntLE(44 + i*3, 3) / 8388608)
      const { lufs, peakDbfs } = measure(track)
      assert.ok(Math.abs(lufs - targetLUFS) < 0.001)
      assert.ok(peakDbfs <= -1.499)
    }
  }
})

test('editing the second step starts on its swung boundary and keeps the storage fixed', () => {
  const p = player()
  const memory = p.memory.buffer
  assert.equal(p.edit_bar(16), 1)
  p.play(1)
  assert.equal(p.edit_cell(0, -1, 0, 0, 7), 0)
  assert.equal(p.edit_cell(1, 41, 1, 1, 7), 1)
  assert.ok(p.audio(5273).every(x => x === 0))
  assert.ok(p.audio(256).some(x => x !== 0))
  assert.equal(p.step_index(), 1)
  p.audio(80000)
  assert.ok(p.frame() >= frame(16) && p.frame() < frame(17))
  assert.equal(memory, p.memory.buffer)
})

test('the fitted pair replays the same gestures with continuous A/B and exact loop boundaries', () => {
  const p = player(true)
  const reference = player(false)
  for (const api of [p, reference]) {
    api.compare_accent(1)
    api.cue(28)
    api.repeat(2)
    api.play(1)
    api.control(1, .95)
    api.control(4, .98)
  }
  const n = frame(30) - frame(28)
  const original = reference.audio(n)
  assert.deepEqual(p.audio(n), original)
  p.select(1, 0)
  const crossfade = p.audio(n)
  const fitted = p.audio(n)
  assert.equal(p.frame(), frame(28))
  assert.deepEqual(fitted.slice(384), crossfade.slice(384))
  assert.ok(fitted.some((v, i) => Math.abs(v - original[i]) > .02))
  assert.ok(fitted.every(v => Number.isFinite(v) && Math.abs(v) < 1))
  assert.equal(p.memory.buffer, p.pcm.buffer)
})

test('Auto A/B changes only at exact loop boundaries, even across a block', () => {
  const auto = player(true, true)
  const a = player(true)
  const b = player(true)
  for (const p of [auto, a, b]) {
    p.cue(28)
    p.repeat(p === auto ? 3 : 2)
    p.select(p === b, false)
    p.play(1)
  }
  const n = frame(30) - frame(28)
  const first = a.audio(n)
  const second = b.audio(n)
  assert.notDeepEqual(first, second)
  const pair = auto.audio(2*n - 1)
  assert.deepEqual(pair.subarray(0, n), first)
  assert.deepEqual(pair.subarray(n), second.subarray(0, n-1))
  assert.equal(auto.revised(), 1)
  assert.equal(auto.audio(1)[0], second.at(-1))
  assert.equal(auto.revised(), 0)
  assert.equal(auto.frame(), frame(28))
  assert.equal(auto.reused_frames(), n)
  // Changing the comparison in the second bar keeps the same pair.
  auto.audio(n-512)
  auto.repeat(2)
  auto.audio(513)
  assert.equal(auto.revised(), 0)
  assert.equal(auto.frame(), frame(28)+1)
  assert.equal(auto.pcm.buffer, auto.memory.buffer)
})

test('live pattern launches are quantised, immutable and phase continuous inside a render quantum', () => {
  const bank = player(true, true)
  const scratch = player(true)
  const memory = bank.memory.buffer
  const order = new Uint8Array(memory, bank.order_ptr(), 16)
  for (const p of [bank, scratch]) {
    for (const [step, pitch] of [[0, 38], [3, 43], [15, 50]]) {
      for (const slot of [0, 1, 2]) assert.equal(p.pattern_cell(slot, step, pitch, 1, step === 15, 7), 1)
    }
    assert.equal(p.edit_bar(0), 1)
    p.select(1, 0)
    p.play(true)
  }
  const compare = n => assert.deepEqual(bank.audio(n), scratch.audio(n))
  compare(3333)
  order.set([2, 1, 1])
  assert.equal(bank.launch(3), 1)
  order.fill(9)
  for (const n of [0, 17, 1]) assert.equal(bank.launch(n), 0)
  compare(frame(1) - 3334)
  assert.equal(bank.pattern_slot(), 0)
  assert.equal(bank.queued_slot(), 2)
  compare(128)
  assert.equal(bank.pattern_slot(), 2)
  assert.equal(bank.queued_slot(), 0)
  assert.equal(bank.chain_length(), 3)
  compare(frame(4) - frame(1) - 128)
  assert.equal(bank.pattern_slot(), 1)
  assert.equal(bank.chain_position(), 2)
  compare(1)
  assert.equal(bank.chain_position(), 0)
  assert.equal(bank.pattern_slot(), 2)
  assert.equal(bank.reused_frames(), 0)
  assert.equal(memory, bank.memory.buffer)
})

test('bank validation, immutable copies and contextual slide resolution in portable scores', async () => {
  const { factory, nativeLine, parseBank, writeSlot } = await import('./patterns.ts')
  const note = { kind: 'note', pitch: 38, gate: 7, accent: true, slide: false }
  const rest = { ...note, kind: 'rest' }
  const tie = { ...note, kind: 'tie' }
  const a = { source: 4, cells: [note, ...Array(13).fill(rest), { ...note, slide: true }, tie] }
  const b = { source: 0, cells: [rest, tie, ...Array(14).fill(note)] }
  const bank = factory(Array(48).fill(a))
  const copy = writeSlot(bank, 8, b)
  assert.equal(bank.slots[7], null)
  assert.deepEqual(parseBank(JSON.parse(JSON.stringify(copy)), 48), copy)
  for (const mutate of [
    x => { x.format = 'other' }, x => { x.slots.pop() }, x => { x.slots[0].cells.pop() },
    x => { x.slots[0].source = 48 }, x => { x.slots[0].cells[0] = tie },
    x => { x.slots[0].cells[0].accent = 'no' }, x => { x.slots[0].cells[0].pitch = 12.5 },
    x => { x.slots[0].cells[0].gate = 12 }, x => { x.slots[0].cells[0].pitch = 97 },
    x => { x.chain = [5, 8] }, x => { x.chain = [1] }, x => { x.chain = Array(17).fill(1) },
    x => { x.extra = true },
  ]) {
    const invalid = structuredClone(copy)
    mutate(invalid)
    assert.equal(parseBank(invalid, 48), undefined)
  }
  const line = nativeLine([a, b, a], [315.5, 1, .2, 240.1, .7], true, { bpm: 142, swing: 52, drive: .39 })
  assert.equal(line.patterns[0].steps[14].note.slide, false)
  assert.equal(line.patterns[1].steps[1], 'rest')
  assert.equal(line.patterns[2].steps[14].note.slide, true)
  assert.equal(line.patterns[0].cutoff_hz, 316)
  assert.equal(line.patch.decay_ms, 240)
  assert.equal(a.cells[14].slide, true)
  assert.equal(b.cells[1].kind, 'tie')
  const api = new WebAssembly.Instance(module).exports
  assert.equal(api.init_line(32769, 1), 0)
  assert.equal(api.init_line(50, 1), 0)
  const bytes = Buffer.from(JSON.stringify(line))
  new Uint8Array(api.memory.buffer, api.line_ptr(), bytes.length).set(bytes)
  assert.notEqual(api.init_line(bytes.length, 1), 0)
  assert.equal(api.frames(), frame(3))
})

test('the live chain and standalone score produce the same attacks, accents and glides', async () => {
  const { nativeLine } = await import('./patterns.ts')
  const note = { kind: 'note', pitch: 38, gate: 7, accent: true, slide: false }
  const rest = { ...note, kind: 'rest' }
  const a = { source: 0, cells: [note, note, ...Array(13).fill(rest), { ...note, slide: true }] }
  const b = { source: 0, cells: [{ ...note, pitch: 50 }, { ...note, kind: 'tie' }, ...Array(14).fill(rest)] }
  const values = [192, .94, .11, 210, 1]
  const line = nativeLine([a, b, a, b], values, false, { bpm: 142, swing: 52, drive: .39 })
  const bytes = Buffer.from(JSON.stringify(line))
  const offline = new WebAssembly.Instance(module).exports
  new Uint8Array(offline.memory.buffer, offline.line_ptr(), bytes.length).set(bytes)
  const ptr = offline.init_line(bytes.length, true)
  assert.ok(ptr)
  const out = new Float32Array(offline.memory.buffer, ptr, 512)
  const live = player(true, true)
  for (const [i, pattern] of [a, b].entries()) {
    for (const [j, c] of pattern.cells.entries()) {
      const pitch = c.kind === 'tie' ? -1 : c.kind === 'rest' ? 0 : c.pitch
      assert.equal(live.pattern_cell(i+1, j, pitch, c.accent, c.slide, c.gate), 1)
    }
  }
  live.edit_bar(0)
  new Uint8Array(live.memory.buffer, live.order_ptr(), 16).set([1, 2])
  assert.equal(live.launch(2), 1)
  values.forEach((v, i) => live.control(i, v))
  live.play(1)
  offline.play(1)
  const end = offline.frames() - 240 // finite exports fade during the last 5 ms
  for (let i = 0; i < end; i += 128) {
    const n = Math.min(128, end-i)
    live.render_stems(n)
    offline.render_stems(n)
    assert.deepEqual(live.pcm.subarray(0, 4*n), out.subarray(0, 4*n))
  }
})

test('overwriting the sounding slot never substitutes the rest of the current bar', () => {
  const original = player(true), copy = player(true)
  for (const p of [original, copy]) {
    p.pattern_cell(2, 0, 38, 0, 0, 7)
    p.pattern_cell(2, 8, 45, 1, 0, 7)
    p.edit_bar(0)
    new Uint8Array(p.memory.buffer, p.order_ptr(), 16).set([2])
    p.launch(1)
    p.play(1)
    p.audio(2000)
  }
  for (const pitch of [41, 53]) {
    copy.begin_copy(2)
    copy.pattern_cell(2, 0, pitch, 1, 0, 7)
    copy.pattern_cell(2, 8, pitch, 1, 0, 7)
    copy.launch(1)
  }
  assert.deepEqual(copy.audio(frame(1)-2000), original.audio(frame(1)-2000))
  assert.notDeepEqual(copy.audio(1024), original.audio(1024))
})

test('an armed Steps take snapshots the last valid order, preserves Auto and rejects an oversized take atomically', async () => {
  const { bindGrid } = await import('./grid.js')
  const { loadTake, readTake } = await import('./take.js')
  const p = player(true, true)
  const grid = bindGrid(p)
  const memory = p.memory.buffer
  const no = { kind: 'rest', pitch: 38, gate: 7, slide: false, accent: false }
  const note = { ...no, kind: 'note', accent: true }
  const cells = [note, note, ...Array(13).fill(no), { ...note, slide: true }]
  assert.ok(grid.enter(47, cells, [{ cells }, { cells }], [1,2]))
  p.play(1)
  p.audio(4417)
  assert.ok(grid.launch([2,1,2]))
  p.record()
  assert.equal(p.steps_waiting(), 1)
  p.audio(frame(48)-frame(47)-4417)
  assert.equal(p.frame(), 0)
  assert.equal(p.pattern_slot(), 2)
  const heard = p.audio(frame(1) - 1)
  p.control(0, 699)
  const across = p.audio(2)
  p.control(0, -1)
  const rest = p.audio(frame(3)-frame(1)-1)
  const take = readTake(p)
  assert.deepEqual(take.moves, [[frame(1)-1,0,699],[frame(1)+1,0,null]])
  assert.equal(take.frames, frame(3))
  assert.equal(loadTake(p, {...take,frames:frame(3)+1}), false)
  assert.equal(loadTake(p, {...take,bar:2}), false)
  assert.deepEqual(readTake(p), take)
  assert.ok(loadTake(p,take))
  assert.ok(p.replay())
  assert.deepEqual(p.audio(heard.length), heard)
  assert.deepEqual(p.audio(2), across)
  assert.deepEqual(p.audio(rest.length), rest)
  assert.equal(memory, p.memory.buffer)
  assert.equal(p.reused_frames(),0)
})

test('variations retain the first attack, note classes, timing skeleton and glide intervals across seeds', async () => {
  const { vary } = await import('./motion.ts')
  const doc = JSON.parse(readFileSync('../compositions/ap-001/pressure.json'))
  for (const { steps } of doc.patterns) {
    const cells = steps.map(s => Object.freeze({ kind: s.note ? 'note' : s, pitch: s.note?.pitch ?? 38,
      gate: s.note?.gate ?? 7, accent: s.note?.accent ?? false, slide: s.note?.slide ?? false }))
    const base = Object.freeze({ source: 8, cells: Object.freeze(cells) })
    for (let seed=1; seed<=100; seed++) {
      const changed = vary(base, seed)
      assert.deepEqual(changed,vary(base,seed))
      const edits = changed.cells.filter((c,i) => cells[i] !== c).length
      assert.ok(edits > 0 && edits <= 4)
      assert.equal(changed.cells.find(s=>s.kind==='note'),cells.find(s=>s.kind==='note'))
      let slide = false
      changed.cells.forEach((s,i) => {
        const prev = cells[i]
        assert.equal(s.kind, prev.kind)
        assert.equal(s.slide, prev.slide)
        assert.equal(s.pitch % 12, prev.pitch % 12)
        assert.ok(s.pitch >= 12 && s.pitch <= 96 && s.gate >= 1 && s.gate <= 11)
        if (slide || s.slide) assert.equal(s.pitch, prev.pitch)
        if (s.kind !== 'tie') slide = s.slide
      })
    }
  }
})

test('motion import validates the saved scene and every frame and knob before replacement', async () => {
  const { demoMotion, parseMotion } = await import('./motion.ts')
  const note = { kind: 'note', pitch: 42, gate: 7, accent: true, slide: false }
  const score = { bpm: 142, bars: Array(48).fill({cells:Array(16).fill(note)}) }
  const source = demoMotion(score)
  const fresh = () => JSON.parse(JSON.stringify(source))
  assert.deepEqual(parseMotion(fresh(), score), source)
  for (const breakIt of [
    x => { x.format = 'unknown' }, x => { x.order = [1, 8] }, x => { x.order = [1, 0] },
    x => { x.order = Array(17).fill(1) }, x => { x.take.rate = 44100 }, x => { x.scratch.source = 48 },
    x => { x.take.frames++ }, x => { x.take.moves.reverse() }, x => { x.take.initial[0] = 6700 },
    x => { x.take.moves[0][1] = 5 }, x => { x.take.moves[0][0] = .1 },
    x => { x.take.moves[0][2] = 12 }, x => { x.take.moves[0][2] = NaN },
    x => { x.take.moves = Array(32769).fill([0,1,1]) }, x => { x.take.bar = 4 },
  ]) {
    const doc = fresh()
    breakIt(doc)
    assert.equal(parseMotion(doc, score), undefined)
  }
})
