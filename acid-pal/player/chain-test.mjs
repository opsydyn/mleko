// Build once with npm run chain. Exercise the same module, worklet and
// export worker without a sound device or a browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { unzipSync } from 'fflate'
import { observePlayback, panelBudget, RenderTimeline } from './chain-timing.ts'
import { momentSelection } from './moments.ts'
import { songHistory } from './song-history.ts'
import { engine, packetSize, statusDecoder } from './chain-engine.ts'
import { playedStep } from './personality.ts'
import { pack } from './chain-pack.js'
import { stemPlan, stemWriter } from './chain-stems.js'

const module = new WebAssembly.Module(
  readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
)
const bytes = readFileSync('../compositions/ap-001/pressure-evolution.json')
const raw = bytes.toString()
const host = () => {
  const h = engine(module)
  h.input(bytes, 0)
  return h
}

test('slot, chain and clock edits are atomic, revision checked and lock aware', () => {
  const h = host()
  const initial = h.score()
  for (const edit of [
    { op: 'order', order: [] },
    { op: 'order', order: [0] },
    { op: 'order', order: [20] },
    { op: 'setup', bpm: 301, swing: 52, wave: 'saw' },
    { op: 'write', pattern: 13, step: 1, value: 'tie' },
  ]) {
    assert.throws(() => h.edit('0', edit))
    assert.deepEqual(h.score(), initial)
  }
  h.edit('0', { op: 'copy', pattern: 13 })
  const current = h.score()
  assert.throws(() => h.edit('0', { op: 'order', order: [1] }), /revision/)
  assert.deepEqual(h.score(), current)
  assert.equal(JSON.parse(new TextDecoder().decode(current)).patterns.length, 20)
  const doc = JSON.parse(raw)
  h.input(Buffer.from(JSON.stringify({ ...doc, locked: true })), 0)
  assert.throws(() => h.edit('0', { op: 'copy', pattern: 1 }), /locked/)
  h.start(48000, true)
  assert.ok(!h.cue(1, 5))
})

test('revisions over 2^53 survive a web round trip and a generated variation is repeatable', () => {
  const h = host()
  const input = Buffer.from(raw.replace(/"revision"\s*:\s*0/, '"revision":9007199254740993'))
  const apply = () => {
    h.input(input, 0)
    assert.equal(h.info().revision, '9007199254740993')
    h.edit(h.info().revision, { op: 'vary', seed: 303, pattern: 13 })
    assert.equal(h.info().revision, '9007199254740994')
    return h.score()
  }
  assert.deepEqual(apply(), apply())
})

async function processorClass(clock) {
  const bundle = await build({
    entryPoints: ['chain-worklet.js'],
    bundle: true,
    format: 'iife',
    write: false,
  })
  let Processor
  const messages = []
  class Base {
    port = { postMessage: (value) => messages.push(value) }
  }
  runInNewContext(bundle.outputFiles[0].text, {
    AudioWorkletProcessor: Base,
    get currentFrame() { return clock?.frame },
    sampleRate: 48000,
    registerProcessor: (_, klass) => {
      Processor = klass
    },
  })
  return { Processor, messages }
}

test('no music before connection and a stopped worklet hands back one replayable take', async () => {
  const { Processor, messages } = await processorClass()
  const processor = new Processor({
    processorOptions: {
      module,
      bytes,
      held: [null, null, null, 300, null],
      mode: 'record',
    },
  })
  assert.equal(messages.pop(), 'ready')
  const block = new Float32Array(128)
  const send = (data) => processor.port.onmessage({ data })
  const render = () => processor.process([], [[block]])
  assert.ok(render())
  assert.ok(block.every((v) => v === 0))
  send('read')
  const idle = messages.pop()
  assert.equal(idle.frame, 0)
  assert.equal(idle.blocks, 0)
  assert.equal(idle.minSize, 0)
  send('start')
  send({ kind: 'cue', mode: 1, pattern: 4 })
  for (let i = 0; i < 630; i++) assert.ok(render())
  send('read')
  const playing = messages.pop()
  assert.equal(playing.pattern, 4)
  assert.ok(playing.peak > 0 && playing.peak < 1)
  send('read')
  assert.equal(messages.pop().peak, 0)
  send('stop')
  render()
  render()
  send('read')
  const result = messages.pop()
  assert.ok(result.done)
  assert.equal(result.blocks, 632)
  assert.equal(result.minSize, 128)
  assert.equal(result.maxSize, 128)
  assert.equal(result.frame, 630 * 128 + 240)
  const doc = JSON.parse(new TextDecoder().decode(result.take))
  assert.equal(doc.moves[0].frame, 0)
  assert.equal(doc.score.performance[1].pattern, 4)
  assert.equal(doc.stop_frame, 630 * 128)
  send('read')
  assert.ok(!messages.pop().take)
  send('close')
  assert.ok(!render())
})

test('live evolution reports played notes once per bar and Cut lets that row finish', async () => {
  const { Processor, messages } = await processorClass()
  const processor = new Processor({
    processorOptions: { module, bytes, mode: 'record', held: Array(5).fill(null) },
  })
  const send = (data) => processor.port.onmessage({ data })
  const read = () => { send('read'); return messages.pop() }
  const block = new Float32Array(512)
  const render = () => processor.process([], [[block]])
  send('start')
  render()
  assert.equal(read().evolution, undefined)
  send({ kind: 'cue', mode: 6, pattern: 231 })
  assert.ok(messages.pop().ok)
  let state = read()
  assert.equal(state.evolution.from, 2)
  assert.ok(state.evolution.reason > 0)
  for (let i = 0; !state.generated && i < 200; i++) {
    for (let j = 0; j < 12; j++) render()
    state = read()
  }
  assert.equal(state.evolution.source, 1)
  assert.equal(state.generated.length, 16)
  assert.ok(state.evolution.target > 0 && state.evolution.blend >= 0 && state.evolution.blend <= 100)
  assert.equal(read().generated, undefined)
  send({ kind: 'cue', mode: 4, pattern: 0 })
  const cut = read()
  assert.equal(cut.evolution.from, 0)
  assert.equal(cut.evolution.source, 1)
  assert.equal(cut.generated, undefined)
  do { render() } while (processor.host.stat(5) === state.bar && !processor.done)
  assert.equal(read().evolution, undefined)
  send('stop')
  render()
  const { score } = JSON.parse(new TextDecoder().decode(read().take))
  const slot = score.performance[state.bar - 1].pattern
  assert.deepEqual(score.patterns[slot - 1].steps, Array.from(state.generated, playedStep))
})

test('a short early stop exports its exact fade and a complete MIDI arrangement', () => {
  const h = host()
  h.start(48000, true)
  h.render(17)
  h.stop()
  h.render(256)
  const take = h.take()
  const chunks = []
  pack({ module, bytes: take, take: true }, (msg) => {
    if (msg.data) chunks.push(msg.data)
  })
  const files = unzipSync(Buffer.concat(chunks))
  assert.deepEqual(files['Performance.take.json'], take)
  assert.deepEqual(files['Chain.mid'], h.midi())
  assert.equal(new DataView(files['Performance.wav'].buffer).getUint32(40, true), 257 * 3)
  const markers = new TextDecoder().decode(files['Bars.csv']).trim().split('\n')
  assert.equal(markers.length, 37)
  assert.ok(markers[1].endsWith(',257') && markers[2].endsWith(',0'))
})

function archive(input, take, range, stems = false) {
  const chunks = []
  pack({ module, bytes: input, take, range, stems }, (msg) => {
    if (msg.data) chunks.push(msg.data)
  })
  return unzipSync(Buffer.concat(chunks))
}
const json = (bytes) => JSON.parse(new TextDecoder().decode(bytes))

test('typed automation respects log travel, successive occurrences and locks', () => {
  const h = host()
  const original = h.info()
  h.edit('0', { op: 'automate', first: 2, last: 2, target: [100, 0.3, null, 100, 0.2] })
  h.edit('1', { op: 'automate', first: 2, last: 4, target: [1600, 0.9, null, 900, 0.8] })
  const p = h.info().points
  assert.ok(Math.abs(p[2][1] - 0.6) < 1e-12)
  assert.deepEqual(p[2], [400, p[2][1], original.points[2][2], 300, 0.5])
  assert.deepEqual(p[4], original.points[4])
  const prior = h.score()
  assert.throws(() =>
    h.edit('2', { op: 'automate', first: 1, last: 3, target: [null, null, null, 45, null] }),
  )
  assert.deepEqual(h.score(), prior)
  assert.deepEqual(json(h.clip(2, 4)).performance, json(prior).performance.slice(1, 4))
  assert.throws(() => h.clip(0, 2))
  const locked = { ...json(prior), locked: true }
  h.input(Buffer.from(JSON.stringify(locked)), 0)
  assert.throws(
    () => h.edit('2', { op: 'automate', first: 1, last: 2, target: [null, 0, null, null, null] }),
    /locked/,
  )
  assert.equal(json(h.clip(2, 4)).locked, true)
})

test('in-memory loop and ZIP contain the same 24-bit values at fractional bar boundaries', () => {
  const h = host()
  h.edit('0', { op: 'order', order: [13, 4, 10, 13] })
  h.edit('1', { op: 'setup', bpm: 143, swing: 65, wave: 'square' })
  h.edit('2', { op: 'automate', first: 1, last: 4, target: [221, 0.86, 0.38, 455, 0.87] })
  const score = h.score()
  const range = [2, 3]
  const full = archive(score, false)
  const loop = archive(score, false, range)
  const meta = json(loop['Range.json'])
  const { starts } = h.info()
  const n = starts[3] - starts[1]
  assert.equal(meta.start_frame, starts[1])
  assert.equal(meta.frames, n)
  assert.equal(meta.edge_frames, 96)
  const wav = Buffer.from(loop['Loop.wav'])
  assert.equal(wav.readUInt32LE(40), 3 * n)
  assert.equal(wav.readUInt32LE(4), wav.length - 8)
  const samples = wav.subarray(44, 44 + 3 * n)
  assert.ok(
    samples
      .subarray(3 * 96, -3 * 96)
      .equals(full['Chain.wav'].slice(44 + 3 * (starts[1] + 96), 44 + 3 * (starts[3] - 96))),
  )
  assert.equal(samples.readIntLE(0, 3), 0)
  assert.equal(samples.readIntLE(3 * n - 3, 3), 0)
  const clip = engine(module)
  clip.input(loop['Loop.json'], 0)
  assert.deepEqual(clip.info().order, [4, 10])
  assert.deepEqual(loop['Loop.mid'], clip.midi())
  assert.deepEqual(loop['Source.json'], score)
  let result
  pack({ module, bytes: score, take: false, range, preview: true }, (msg) => {
    if (msg.pcm) result = msg
  })
  assert.equal(result.pcm.length, n)
  assert.equal(result.trace.length, Math.ceil(n / result.stride))
  assert.ok(result.pcm.every((x, i) => x === samples.readIntLE(i * 3, 3) / 8388608))
  assert.equal(result.trace[0].bar, 2)
  assert.equal(result.trace.at(-1).bar, 3)
})

test('first favourite renders its backing score on the recorded clock at 44.1, 48 and 96 kHz', () => {
  for (const rate of [44100, 48000, 96000]) {
    const h = host()
    h.edit('0', { op: 'setup', bpm: 137, swing: 56, wave: 'saw' })
    const score = h.score()
    h.start(rate, true)
    // Stop part way through bar three, leaving the second bar complete.
    for (let i = 0; i < rate * 4; i += 1024) h.render(1024)
    h.stop()
    h.render(1024)
    const take = h.take()
    h.input(take, 1)
    const { starts } = h.info()
    const scoreClock = { rate, starts }
    const request = { module, range: [2, 2], moment: true, preview: true, pair: true }
    const render = side => {
      let result
      pack({ ...request, ...side }, message => { if (message.pcm) result = message })
      return result
    }
    const a = render({ bytes: score, take: false, scoreClock })
    const b = render({ bytes: take, take: true })
    assert.equal(a.rate, rate)
    assert.equal(b.rate, rate)
    assert.equal(a.pcm.length, starts[2] - starts[1])
    assert.equal(a.trace[0].bar, 2)
    assert.ok(a.pcm.some(value => value !== 0))
    // With no gestures, matching the original clock and warmup gives
    // identical audio down to the first and last tapered samples.
    assert.deepEqual(a.pcm, b.pcm)
    assert.throws(() => render({ bytes: take, take: true, scoreClock }), /backing score/)
  }
})

test('take export keeps actual cue order, earlier gestures and rejects an unfinished last bar', () => {
  const h = host()
  h.start(48000, true)
  h.control(1, 0.98)
  assert.ok(h.cue(1, 10))
  for (let i = 0; i < 160; i++) h.render(1024)
  h.stop()
  h.render(256)
  const take = h.take()
  const files = archive(take, true, [2, 2])
  assert.deepEqual(files['Source.take.json'], take)
  assert.equal(json(files['Loop.json']).performance[0].pattern, 10)
  const source = archive(take, true)['Performance.wav']
  assert.deepEqual(
    files['Loop.wav'].slice(44 + 3 * 96, 44 + 3 * (80000 - 96)),
    source.slice(44 + 3 * (80000 + 96), 44 + 3 * (160000 - 96)),
  )
  assert.throws(() => archive(take, true, [2, 3]), /complete recorded bars/)
  assert.throws(() => archive(take, true, [5, 3]), /valid bar range/)
})

test('the worklet punches only the armed lane and saved playback matches every sample', async () => {
  const { Processor, messages } = await processorClass()
  const h = host()
  h.edit('0', { op: 'order', order: [13, 4, 10, 13] })
  const frames = h.info().frames
  h.start(48000, true)
  h.control(1, 0.82)
  h.control(4, 0.75)
  for (let f = 0; f < frames; f += 128) {
    if (f === 100096) h.control(1, 0.72)
    if (f === 140032) h.control(4, 0.91)
    h.render(128)
  }
  const source = h.take()
  const processor = new Processor({
    processorOptions: {
      module,
      bytes: source,
      held: [null, 0.96, null, null, null],
      mode: 'punch',
      punch: { first: 2, last: 2, lane: 1 },
    },
  })
  const send = (data) => processor.port.onmessage({ data })
  send('start')
  const heard = new Float32Array(frames)
  for (let pos = 0; pos < frames; pos += 128) {
    if (pos === 96000) send({ kind: 'set', index: 0, value: 2300 })
    if (pos === 112000) send({ kind: 'set', index: 1, value: 0.44 })
    processor.process([], [[heard.subarray(pos, pos + 128)]])
  }
  send('read')
  const result = messages.pop()
  assert.ok(result.done && result.complete && result.take)
  assert.equal(result.written, 2)
  const doc = json(result.take)
  assert.deepEqual(
    doc.moves.filter((m) => m.index !== 1),
    json(source).moves.filter((m) => m.index !== 1),
  )
  assert.deepEqual(
    doc.moves.filter((m) => m.index === 1).map((m) => [m.frame, m.value]),
    [
      [0, 0.82],
      [80000, 0.96],
      [112000, 0.44],
      [160000, 0.72],
    ],
  )
  const b = engine(module)
  b.input(result.take, 1)
  assert.equal(b.info().points[1][1], 0.96)
  assert.equal(b.info().points[2][1], 0.72)
  const printed = json(b.takeScore(2, 2))
  assert.equal(printed.revision, 2)
  assert.equal(printed.performance[1].resonance, 0.96)
  assert.equal(printed.performance[1].accent, 0.75)
  assert.deepEqual(printed.performance[2], doc.score.performance[2])
  assert.throws(() => b.takeScore(0, 4))
  assert.throws(() => b.punch(44100, 1, 1, 1))
  const pcm = b.start(48000, false)
  for (let f = 0; f < frames; f += 537) {
    const n = Math.min(frames - f, 537)
    b.render(n)
    assert.ok(pcm.subarray(0, n).every((v, i) => Object.is(v, heard[f + i])))
  }
})

test('a cancelled or untouched punch returns no replacement', async () => {
  const { Processor, messages } = await processorClass()
  const h = host()
  h.edit('0', { op: 'order', order: [13, 13] })
  h.start(48000, true)
  for (let i = 0; i < 1250; i++) h.render(128)
  const bytes = h.take()
  for (const cancelled of [true, false]) {
    const p = new Processor({
      processorOptions: {
        module,
        bytes,
        mode: 'punch',
        held: [cancelled ? 410 : null, null, null, null, null],
        punch: { first: 1, last: 1, lane: 0 },
      },
    })
    const send = (data) => p.port.onmessage({ data })
    const render = () => p.process([], [[new Float32Array(128)]])
    send('start')
    render()
    if (cancelled) send('stop')
    for (let i = 0; i < 1250; i++) render()
    send('read')
    const result = messages.pop()
    assert.ok(result.done && !result.take)
    assert.equal(result.complete, !cancelled)
    assert.equal(result.written, +cancelled)
  }
})

test('section copy, phrase import and paste round-trip with the Rust editor', () => {
  const h = host()
  h.edit('0', { op: 'section', first: 2, last: 3, name: 'Build' })
  const saved = h.score()
  assert.throws(() => h.edit('1', { op: 'section', first: 1, last: 2, name: 'Overlap' }))
  assert.throws(() => h.readPhrase(bytes))
  const text = h.readPhrase(h.phrase(2, 3, 1))
  assert.deepEqual(h.score(), saved)
  h.edit('1', { op: 'duplicate', first: 2 })
  assert.deepEqual(
    h.info().sections.map((s) => s.first),
    [2, 4],
  )
  assert.deepEqual(h.info().points.slice(1, 3), h.info().points.slice(3, 5))
  assert.deepEqual(json(h.clip(3, 4)).sections, [
    { name: 'Build', first: 1, last: 1 },
    { name: 'Build', first: 2, last: 2 },
  ])
  h.edit('2', { op: 'splice', bar: 1, insert: 13 })
  assert.deepEqual(
    h.info().sections.map((s) => s.first),
    [3, 5],
  )
  const before = h.info()
  h.edit('3', { op: 'paste', phrase: new TextDecoder().decode(text), first: 6, last: 10 })
  for (let i = 5; i < 10; i++) {
    const expected = [...before.points[i]]
    expected[1] = json(text).points[(i - 5) % 2][1]
    assert.deepEqual(h.info().points[i], expected)
  }
  assert.throws(() => h.edit('4', { op: 'paste', phrase: '{}', first: 1, last: 1 }))
  assert.equal(h.info().revision, '4')
})

function checkStems(source, take) {
  const files = archive(source, take, undefined, true)
  const plan = json(files['Stems.json'])
  const master = Buffer.from(files[plan.master])
  assert.deepEqual(files[plan.master], archive(source, take)[plan.master])
  const sum = new Int32Array(plan.frames)
  let start = 0
  for (const [i, part] of plan.parts.entries()) {
    const data = Buffer.from(files[part.file])
    assert.equal(data.length, master.length)
    assert.equal(data.readUInt32LE(40), 3 * plan.frames)
    assert.deepEqual(data.subarray(0, 44), master.subarray(0, 44))
    assert.equal(part.start_frame, start)
    const end = part.end_frame_exclusive
    const tail = plan.parts[i + 1]?.fade_in_frames ?? 0
    assert.ok(data.subarray(44, 44 + 3 * start).every((x) => !x))
    assert.ok(data.subarray(44 + 3 * (end + tail)).every((x) => !x))
    for (let j = start; j < end + tail; j++) sum[j] += data.readIntLE(44 + 3 * j, 3)
    start = end
  }
  assert.equal(start, plan.frames)
  assert.ok(sum.every((v, i) => v === master.readIntLE(44 + 3 * i, 3)))
  return plan
}

test('section stems null against the continuous master including gaps and fractional downbeats', () => {
  const h = host()
  h.edit('0', { op: 'order', order: [13, 4, 10, 13, 13] })
  h.edit('1', { op: 'setup', bpm: 143, swing: 66, wave: 'saw' })
  h.edit('2', { op: 'section', first: 2, last: 2, name: 'A' })
  h.edit('3', { op: 'section', first: 4, last: 4, name: 'A' })
  const plan = checkStems(h.score(), false)
  assert.deepEqual(
    plan.parts.map((p) => p.name),
    ['Unmarked', 'A', 'Unmarked', 'A', 'Unmarked'],
  )
  assert.deepEqual(
    plan.parts.map((p) => p.start_frame),
    h.info().starts.slice(0, -1),
  )
})

test('stopped takes keep control moves, the final partial span and the actual sample rate', () => {
  for (const hz of [44100, 96000]) {
    const h = host()
    h.edit('0', { op: 'order', order: [13, 4, 10, 13, 13, 10] })
    if (hz === 96000) h.edit('1', { op: 'section', first: 1, last: 4, name: 'Intro' })
    h.start(hz, true)
    assert.ok(h.cue(1, 13))
    h.control(1, 0.91)
    const n = Math.round((4 * hz * 240) / 144) + 132
    for (let i = 0; i < n; i += 1024) h.render(Math.min(1024, n - i))
    h.stop()
    h.render(1024)
    const plan = checkStems(h.take(), true)
    assert.equal(plan.rate, hz)
    assert.equal(plan.parts.length, 2)
    assert.equal(plan.parts[1].last_bar, 5)
    assert.equal(plan.parts[1].fade_in_frames, Math.round(hz * 0.002))
    assert.equal(plan.group_bars, hz === 44100 ? 4 : null)
  }
})

test('stem planning rejects an oversized archive before producing any audio', () => {
  const h = host()
  h.edit('0', { op: 'order', order: Array(256).fill(13) })
  h.edit('1', { op: 'setup', bpm: 40, swing: 51, wave: 'square' })
  let sent = false
  assert.throws(
    () =>
      pack({ module, bytes: h.score(), take: false, stems: true }, () => {
        sent = true
      }),
    /512 MiB/,
  )
  assert.equal(sent, false)
})

test('crossfades span worker chunks and preserve a short trailing part at full scale', () => {
  const samples = [1, -8388607, 8388607, -8388607, 2, -3, 5, 6, 8, 77, -101]
  const pcm = Buffer.alloc(samples.length * 3)
  samples.forEach((v, i) => pcm.writeIntLE(v, 3 * i, 3))
  const plan = stemPlan(
    {
      starts: [0, 2, 8, 48, 65],
      frames: samples.length,
      order: [1, 2, 3, 4],
      rate: 48000,
      sections: [1, 2, 3, 4].map((first) => ({ first, last: first, name: 'Peak' })),
    },
    true,
  )
  assert.deepEqual(
    plan.parts.map((p) => p.fade_in_frames),
    [0, 6, 3],
  )
  const entries = []
  const writer = stemWriter(
    plan,
    () => {
      const blocks = []
      entries.push(blocks)
      return { push: (b) => blocks.push(Buffer.from(b)) }
    },
    () => new Uint8Array(0),
  )
  for (let i = 0; i < pcm.length; i += 3) writer.push(pcm.subarray(i, i + 3))
  writer.finish()
  const buffers = entries.map((blocks) => Buffer.concat(blocks))
  assert.ok(buffers.every((b) => b.length === pcm.length + 1 && b.at(-1) === 0))
  for (let i = 0; i < samples.length; i++) {
    const [a, b, c] = buffers.map((buf) => buf.readIntLE(i * 3, 3))
    assert.equal(a + b + c, samples[i])
    if (i < 2) assert.equal(a, samples[i])
    if (i >= 8) assert.equal(a, 0)
    if (i < 8) assert.equal(c, 0)
  }
})

test('the worklet coalesces same-frame gestures without losing turns on subsequent quanta', async () => {
  const { Processor, messages } = await processorClass()
  const p = new Processor({ processorOptions: { module, bytes, mode: 'record', held: Array(5).fill(null) } })
  const send = (data) => p.port.onmessage({ data })
  const block = new Float32Array(128)
  const render = () => p.process([], [[block]])
  send('start')
  for (let i = 0; i < 1000; i++) send({ kind: 'set', index: 0, value: 100 + i })
  send({ kind: 'set', index: 1, value: 0.93 })
  render()
  send({ kind: 'set', index: 0, value: null })
  render()
  send('stop')
  render()
  render()
  send('read')
  const result = messages.pop()
  assert.equal(result.merged, 999)
  assert.deepEqual(
    json(result.take).moves.map((m) => [m.frame, m.index, m.value]),
    [
      [0, 0, 1099],
      [0, 1, 0.93],
      [128, 0, null],
    ],
  )
})

test('moving an unequal section carries its curved downbeats to its new start', () => {
  const h = host()
  const apply = (edit) => h.edit(h.info().revision, edit)
  apply({ op: 'section', first: 1, last: 3, name: 'Lift' })
  apply({ op: 'section', first: 4, last: 5, name: 'Fall' })
  apply({ op: 'automate', first: 1, last: 3, curve: 'ease_in', target: [null, 0.98, null, null, null] })
  const a = h.info()
  assert.equal(a.points[1][1], a.points[0][1] + (0.98 - a.points[0][1]) / 4)
  apply({ op: 'move', first: 1, later: true })
  const b = h.info()
  assert.deepEqual(b.sections, [
    { name: 'Fall', first: 1, last: 2 },
    { name: 'Lift', first: 3, last: 5 },
  ])
  assert.deepEqual(b.points.slice(2, 5), a.points.slice(0, 3))
  assert.throws(() => apply({ op: 'move', first: 3, later: true }))
  assert.deepEqual(h.info(), b)
})

test('a pinned MCP proposal is previewed read-only and approval recomputes it', () => {
  const h = host()
  const packet = readFileSync('../compositions/ap-001/pressure.review.json')
  const raw = json(packet)
  assert.throws(() => h.review(packet), /review base/)
  h.input(Buffer.from(raw.base), 0)
  const before = h.score()
  const b = h.review(packet)
  assert.deepEqual(h.score(), before)
  assert.equal(json(b).sections[2].name, 'Break')
  assert.deepEqual(json(b).patterns, json(before).patterns)
  const fake = { ...raw, replacement: raw.base }
  assert.throws(() => h.review(Buffer.from(JSON.stringify(fake))))
  h.edit(h.info().revision, { op: 'approve', review: packet.toString() })
  assert.deepEqual(h.score(), b)
  assert.throws(() => h.review(packet), /review base/)
})

test('projects keep the exact score, related takes and reject incompatible members', async () => {
  const { format, serialize, validate } = await import('./chain-project.ts')
  const dir = process.env.ACID_PAL_DIST || 'dist'
  const take = readFileSync(dir + '/Pressure-Chain.take.json', 'utf8')
  const alternate = readFileSync(dir + '/Pressure-Punch.take.json', 'utf8')
  const project = {
    format,
    name: 'Session',
    score: readFileSync(dir + '/Pressure-Chain.json', 'utf8'),
    take,
    alternate,
    phrase: null,
    review: null,
    sideB: true,
    first: 2,
    last: 10,
    bar: 3,
    step: 5,
    pattern: 1,
    lane: 1,
    seed: 303,
    held: [null, 0.8, null, null, 0],
    curve: 'ease_in',
    eco: true,
    small: false,
  }
  const parsed = validate(module, serialize(project))
  assert.equal(parsed.a.info.frames, parsed.b.info.frames)
  assert.deepEqual(parsed.p, project)
  for (const bad of [
    { format: 'bad' },
    { score: raw },
    { alternate: '{}' },
    { phrase: 'bad' },
    { first: 0 },
    { last: 25 },
    { step: 17 },
    { curve: 'x' },
    { held: [0, 1, 1, 1, 1] },
    { review: '{}' },
  ])
    assert.throws(() => validate(module, serialize({ ...project, ...bad })))
  const score = project.score.replace(/"revision":\s*[0-9]+/, '"revision": 9007199254740993')
  const high = validate(module, serialize({ ...project, score, take: null, alternate: null, sideB: false }))
  assert.match(new TextDecoder().decode(high.score), /9007199254740993/)
})

test('Live ZIP validates tick order, tempo, velocities, slide releases and independent section lengths', async () => {
  const { checkMidi } = await import('./chain-live.js')
  const h = host()
  const apply = (e) => h.edit(h.info().revision, e)
  apply({ op: 'order', order: [1, 4, 8] })
  apply({ op: 'setup', bpm: 143, swing: 63, wave: 'saw' })
  apply({ op: 'write', pattern: 1, step: 16, value: { note: { pitch: 36, gate: 11 } } })
  apply({ op: 'section', first: 2, last: 3, name: 'Field' })
  const doc = json(h.score())
  const midi = h.midi()
  assert.equal(checkMidi(midi, doc).markers, 1)
  for (const i of [1, 13, 26, midi.indexOf(144) + 2, midi.lastIndexOf(128) + 1, midi.length - 2]) {
    const bad = midi.slice()
    bad[i] ^= 1
    assert.throws(() => checkMidi(bad, doc))
  }
  assert.throws(() => checkMidi(midi.slice(0, -1), doc))
  const chunks = []
  pack({ module, bytes: h.score(), take: false, live: true }, (msg) => {
    if (msg.data) chunks.push(structuredClone(msg.data, { transfer: [msg.data.buffer] }))
  })
  const files = unzipSync(Buffer.concat(chunks))
  const plan = json(files['Live.json'])
  assert.deepEqual(files['Chain.mid'], midi)
  assert.equal(plan.clips.length, 2)
  const master = files['Chain.wav']
  for (const c of plan.clips) {
    const wav = files[c.file + '.wav']
    const length = 3 * c.frames
    assert.equal(wav.length, 44 + length + (c.frames & 1))
    assert.deepEqual(wav.slice(44, 47), new Uint8Array(3))
    assert.deepEqual(wav.slice(44 + length - 3, 44 + length), new Uint8Array(3))
    assert.deepEqual(
      wav.slice(44 + 3 * plan.edge, 44 + length - 3 * plan.edge),
      master.slice(44 + (c.start + plan.edge) * 3, 44 + 3 * (c.start - plan.edge) + length),
    )
    assert.equal(
      checkMidi(files[c.file + '.mid'], json(h.clip(c.first, c.last))).ticks,
      (c.last - c.first + 1) * 19200,
    )
  }
  h.start(48000, true)
  h.render(128)
  h.stop()
  h.render(256)
  assert.throws(() => pack({ module, bytes: h.take(), take: true, live: true }, () => {}), /complete pass/)
})

test('timing distinguishes slow telemetry, cumulative XR deltas and unavailable counters', () => {
  const stats = { underrunEvents: 3, underrunDuration: 0.125 }
  const monitor = observePlayback(stats, 100)
  assert.equal(monitor.read(stats, 400), 0)
  assert.equal(monitor.summary().first_xrun_observed_ms, null)
  stats.underrunEvents += 2
  stats.underrunDuration += 0.0625
  assert.equal(monitor.read(stats, 450), 2)
  assert.equal(monitor.read(stats, 500), 2)
  stats.underrunEvents++
  assert.equal(monitor.read(stats, 550), 3)
  assert.deepEqual(monitor.summary(), {
    underruns_before_start: 3,
    underrun_seconds: 0.0625,
    first_xrun_observed_ms: 350,
    last_xrun_observed_ms: 450,
    max_status_gap_ms: 300,
  })
  assert.equal(monitor.read({ underrunEvents: 2 }, 600), null)
  assert.equal(monitor.read(stats, 700), null)
  assert.equal(monitor.summary().underrun_seconds, null)
  assert.equal(observePlayback(undefined, 0).read(stats, 50), null)
  const missing = observePlayback(stats, 0)
  assert.equal(missing.read(undefined, 50), null)
  assert.equal(missing.read(stats, 100), null)
})

test('dashboard backs off on missed output or delayed telemetry and recovers after a quiet interval', () => {
  for (const eco of [false, true]) {
    const budget = panelBudget(eco)
    const normal = eco ? 300 : 200
    assert.equal(budget.read(500, 0), normal)
    assert.equal(budget.read(625, 0), normal)
    assert.equal(budget.read(750, 2), 2 * normal)
    for (let i = 1; i < 20; i++) assert.equal(budget.read(750 + 125 * i, 2), 2 * normal)
    assert.equal(budget.read(3250, 2), normal)
    assert.equal(budget.reducedReads(), 20)
    assert.equal(budget.read(3375, null), normal)
    assert.equal(budget.read(3675, null), 2 * normal)
    assert.equal(panelBudget(eco).read(4000, null), normal)
  }
})

test('graph mapping collapses holes, prefers the latest overlap and bounds its history', () => {
  const clock = new RenderTimeline()
  assert.equal(clock.position(1000), 0)
  clock.advance(1000, 256)
  clock.advance(1256, 512)
  clock.advance(2200, 256)
  assert.equal(clock.position(1650), 650)
  assert.equal(clock.position(2199), 768)
  assert.equal(clock.position(2201), 769)
  assert.equal(clock.position(3000), 1024)
  clock.advance(2328, 128)
  assert.equal(clock.position(2330), 1026)
  assert.equal(clock.jumps, 2)
  assert.equal(clock.skipped, 432)
  assert.equal(clock.repeated, 128)
  for (let i = 0; i < 20; i++) clock.advance(3000 + 200 * i, 128)
  assert.equal(clock.position(2330), 0)
  assert.equal(clock.position(6802), 1152 + 19 * 128 + 2)
})

test('a delayed attack from before a graph skip stays on its swung step', async () => {
  const clock = { frame: 1000 }
  const { Processor, messages } = await processorClass(clock)
  const processor = new Processor({ processorOptions: { module, bytes, held: [], mode: 'play' } })
  const send = data => processor.port.onmessage({ data })
  send('start')
  send({ kind: 'cue', mode: 6, pattern: 134 })
  send({ kind: 'midiMode', mode: 1 })
  const block = new Float32Array(512)
  for (let i = 0; i < 157; i++) {
    if (i === 10) clock.frame += 4096
    processor.process([], [[block]])
    clock.frame += 512
    if (i === 11) {
      send({ kind: 'midi', status: 144, frame: 5800, pitch: 47, velocity: 110 })
      send({ kind: 'midi', status: 128, frame: 6050, pitch: 47, velocity: 0 })
    }
  }
  send('read')
  const result = messages.pop()
  assert.equal(result.frame, 157 * 512)
  assert.equal(result.skippedFrames, 4096)
  const row = Array.from(result.generated, playedStep)
  assert.equal(row[0], 'rest')
  assert.equal(row[1].note.pitch, 47)
})

test('graph clock tracks mixed quanta without moving the Rust transport on a discontinuity', async () => {
  const clock = { frame: 2304 }
  const { Processor, messages } = await processorClass(clock)
  const processor = new Processor({ processorOptions: { module, bytes, held: [], mode: 'play' } })
  const send = (data) => processor.port.onmessage({ data })
  send('start')
  let total = 0
  for (const n of [256, 512, 128, 509]) {
    processor.process([], [[new Float32Array(n)]])
    total += n
    clock.frame += n
  }
  send('read')
  assert.equal(messages.pop().frameJumps, 0)
  clock.frame += 256
  processor.process([], [[new Float32Array(256)]])
  send('read')
  const status = messages.pop()
  assert.equal(status.frameJumps, 1)
  assert.equal(status.skippedFrames, 256)
  assert.equal(status.repeatedFrames, 0)
  assert.equal(status.frame, total + 256)
})

test('Buffer preserves every float of a take through the final partial block', async () => {
  const fallback = (process.env.ACID_PAL_DIST || 'dist') + '/Pressure-Chain.take.json'
  const take = readFileSync(process.env.ACID_PAL_REPLAY || fallback)
  const request = { module, bytes: take, take: true, exact: true, preview: true }
  for (const invalid of [{ take: false }, { preview: false }, { range: [1, 2] }, { pair: true }]) {
    assert.throws(() => pack({ ...request, ...invalid }, () => {}), /one complete take/)
  }
  let preview
  pack(request, (msg) => {
    if (msg.pcm) preview = msg
  })
  const { pcm, rate, trace, stride } = preview
  assert.equal(rate, 48000)
  assert.equal(trace.length, Math.ceil(pcm.length / stride))
  assert.ok(pcm.some((v) => v !== 0) && pcm.every(Number.isFinite))
  const { Processor } = await processorClass()
  for (const size of [256, 512]) {
    const player = new Processor({ processorOptions: { module, bytes: take, held: [], mode: 'replay' } })
    player.port.onmessage({ data: 'start' })
    const block = new Float32Array(size)
    const outputs = [[block]]
    const live = new Float32Array(pcm.length)
    for (let pos = 0; pos < pcm.length; pos += size) {
      assert.ok(!player.done)
      player.process([], outputs)
      live.set(block.subarray(0, Math.min(size, pcm.length - pos)), pos)
    }
    assert.ok(player.done)
    assert.ok(Buffer.from(live.buffer).equals(Buffer.from(pcm.buffer)), 'Replay and Buffer differ')
  }
  const reference = engine(module)
  reference.input(take, 1)
  assert.equal(pcm.length, reference.info().frames)
})

const liveDemo = process.env.ACID_PAL_LIVE_DEMO
if (liveDemo) test('the native live take replays in Wasm at 512 frames through the last 24-bit sample', () => {
  const h = engine(module)
  const { frames, rate, wav_gain_db } = JSON.parse(readFileSync(liveDemo + '/Cues.json'))
  const wav = readFileSync(liveDemo + '/Live-Evolution.wav')
  const data = wav.indexOf('data') + 8
  assert.ok(data >= 8)
  assert.equal(wav.length - data, frames * 3)
  h.input(readFileSync(liveDemo + '/Live-Evolution.take.json'), 1)
  assert.equal(h.info().frames, frames)
  const pcm = h.start(rate, false)
  const gain = Math.fround(10 ** (wav_gain_db / 20))
  for (let i = 0; i < frames; i += 512) {
    const n = Math.min(frames - i, 512)
    h.render(n)
    for (let j = 0; j < n; j++) {
      // The listening print uses f32 gain and rounds halfway away from zero.
      const scaled = Math.fround(Math.fround(pcm[j] * gain) * 8388607)
      const sample = Math.sign(scaled) * Math.round(Math.abs(scaled))
      if (sample !== wav.readIntLE(data + 3 * (i + j), 3)) assert.fail('Sample mismatch at ' + (i + j))
    }
  }
})

test('MIDI timestamps follow graph time across a delayed delivery, an early downbeat and Cut', async () => {
  const origin = 96000
  const clock = { frame: origin }
  const { Processor, messages } = await processorClass(clock)
  const processor = new Processor({
    processorOptions: { module, bytes, mode: 'record', held: Array(5).fill(null) },
  })
  const send = data => processor.port.onmessage({ data })
  const read = () => { send('read'); return messages.pop() }
  const block = new Float32Array(512)
  const through = frame => {
    while (clock.frame < origin + frame) {
      processor.process([], [[block]])
      clock.frame += block.length
    }
  }
  const note = (frame, pitch, velocity) =>
    send({ kind: 'midi', status: 0x9f, pitch, velocity, frame: frame + origin })
  send('start')
  send({ kind: 'midiMode', mode: 1 })
  assert.equal(read().midi.armed, false)
  send({ kind: 'cue', mode: 6, pattern: 134 })
  assert.ok(messages.pop().ok)
  through(4000)
  send({ kind: 'midiMode', mode: 1 })
  // The player's clock lags the rendered graph. A strike near the start
  // should land on step 1 even if received after the swing midpoint.
  note(2400, 49, 117)
  through(7000)
  note(3900, 49, 0)
  note(5200, 57, 83)
  note(5600, 57, 0)
  assert.equal(read().midi.notes, 2)
  through(80512)
  const call = read()
  assert.equal(call.midi.role, 1)
  assert.equal(call.midi.bars, 1)
  assert.equal(call.midi.accent, 50)
  const row = Array.from(call.generated, playedStep)
  assert.equal(row[0].note.pitch, 49)
  assert.equal(row[1].note.pitch, 57)
  assert.equal(row[2], 'rest')
  note(8001, 39, 120)
  assert.equal(read().midi.dropped, 1)
  through(160512)
  const response = read()
  assert.equal(response.midi.role, 2)
  assert.equal(response.midi.bars, 1)
  assert.notDeepEqual(response.generated, call.generated)
  // A slightly early downbeat is the pickup to bar 4. Cutting disarms it.
  through(239000)
  note(238900, 50, 110)
  assert.equal(read().midi.notes, 1)
  send({kind: 'cue', mode: 4, pattern: 0})
  through(241000)
  assert.equal(read().midi.armed, false)
  assert.equal(read().midi.bars, 0)
  assert.equal(read().generated, undefined)
  send('stop')
  through(242000)
  const { score } = JSON.parse(new TextDecoder().decode(read().take))
  assert.deepEqual(score.patterns[score.performance[1].pattern - 1].steps, row)
  assert.deepEqual(score.patterns[score.performance[2].pattern - 1].steps, Array.from(response.generated, playedStep))
})

test('Direct monitors the next quantum and answers without needing a status poll', async () => {
  const clock = { frame: 0 }
  const { Processor, messages } = await processorClass(clock)
  const processor = new Processor({
    processorOptions: { module, bytes, mode: 'record', held: Array(5).fill(null) },
  })
  const send = data => processor.port.onmessage({ data })
  const block = new Float32Array(128)
  const audio = new Float32Array(81920)
  const through = frame => {
    while (clock.frame < frame) {
      // AudioWorklet supplies a fresh zeroed output, including after Stop.
      block.fill(0)
      processor.process([], [[block]])
      audio.set(block, clock.frame)
      clock.frame += block.length
    }
  }
  const decode = statusDecoder()
  const packet = new Float64Array(packetSize)
  const read = () => {
    send(packet)
    assert.equal(messages.pop(), packet)
    assert.equal(packet[58], 128)
    assert.equal(packet[59] * 128, clock.frame)
    assert.equal(packet[60], 0)
    return decode(packet)
  }
  assert.equal(messages.pop(), 'ready')
  send('start')
  send({ kind: 'cue', mode: 6, pattern: 134 })
  assert.ok(messages.pop().ok)
  send({ kind: 'midiMode', mode: 3 })
  through(4096)
  send({ kind: 'midi', frame: 1800, status: 144, pitch: 43, velocity: 117 })
  through(4224)
  const backing = host()
  const reference = backing.start(48000, false)
  assert.ok(backing.cue(6, 134))
  for (let i = 0; i < 4096; i += 128) {
    backing.render(128)
    assert.deepEqual(audio.subarray(i, i + 128), reference.subarray(0, 128))
  }
  backing.render(128)
  assert.notDeepEqual(block, reference.subarray(0, 128))
  through(80384)
  const { midi, generated } = read()
  assert.ok(midi.direct && midi.armed)
  assert.equal(midi.key, 43)
  assert.equal(midi.role, 2)
  assert.equal(generated.length, 16)
  assert.equal(read().generated, undefined)
  send({ kind: 'midi', frame: 80200, status: 128, pitch: 43, velocity: 0 })
  through(80896)
  assert.equal(read().midi.key, 0)
  send('stop')
  through(audio.length)
  send(packet)
  const final = messages.pop()
  assert.ok(final.done && final.take)
  assert.equal(final.frame, 80896 + 240)
  const recorded = JSON.parse(new TextDecoder().decode(final.take))
  assert.deepEqual(recorded.monitor.map(m => [m.frame, m.status]), [[4096, 144], [80384, 128], [80896, 0]])
  const replay = engine(module)
  replay.input(final.take, 1)
  assert.equal(replay.info().monitor, recorded.monitor.length)
  const bundle = archive(final.take, true)
  assert.match(new TextDecoder().decode(bundle['Readme.txt']), /both voices/)
  assert.deepEqual(json(bundle['Performance.take.json']), recorded)
  const wave = Buffer.from(bundle['Performance.wav'])
  const pcm = replay.start(48000, false)
  for (let i = 0; i < audio.length; i += 512) {
    replay.render(512)
    assert.deepEqual(pcm.subarray(0, 512), audio.subarray(i, i + 512))
  }
  for (let i = 0; i < final.frame; i++) {
    const scaled = Math.fround(Math.abs(audio[i]) * 8388607)
    const sample = Math.sign(audio[i]) * Math.round(scaled)
    if (sample !== wave.readIntLE(44 + i * 3, 3)) assert.fail('DAW mix mismatch at ' + i)
  }
})

function jamSession(bars) {
  const h = host()
  h.edit('0', { op: 'order', order: Array(bars).fill(7) })
  h.start(48000, true)
  assert.ok(h.cue(6, 134))
  assert.ok(h.midiMode(8))
  const bar = 80000 // Pressure Evolution at 144 BPM
  let frame = 0
  const through = end => {
    while (frame < end) {
      const n = Math.min(509, end - frame)
      h.render(n)
      frame += n
    }
  }
  const tap = (tick, pitch, velocity) => {
    through(tick * bar / 16)
    assert.ok(h.midiEvent(frame, 144, pitch, velocity))
    through(frame + 2100)
    assert.ok(h.midiEvent(frame, 128, pitch, 0))
  }
  return { h, bar, through, tap }
}

test('Jam in WebAssembly listens across the downbeat and answers the whole phrase once', () => {
  const { h, bar, through, tap } = jamSession(3)
  tap(15, 36, 78)
  through(bar + 1)
  const listening = h.status().midi
  assert.deepEqual([listening.role, listening.bars], [0, 0])
  tap(19, 38, 116)
  tap(23, 39, 78)
  tap(27, 41, 78)
  through(2 * bar + 1)
  const reply = h.status().midi
  assert.deepEqual([reply.role, reply.bars, reply.dropped], [2, 1, 0])
  through(3 * bar)
  const { score, monitor } = json(h.take())
  assert.equal(monitor.length, 8)
  const row = number => score.patterns[score.performance[number - 1].pattern - 1].steps
  assert.deepEqual(row(2), Array(16).fill('rest'))
  assert.deepEqual(row(3).filter(s => s.note).map(({ note }) => [note.pitch, note.accent]),
    [[36, false], [38, true], [39, false], [41, false]])
})

test('Jam in WebAssembly shares a changed ending and plays it when the original motif returns', () => {
  const { h, bar, through, tap } = jamSession(7)
  const call = (number, ending) => {
    for (const [i, pitch] of [36, 38, 39, ending].entries())
      tap((number - 1) * 16 + i * 4, pitch, 78)
    through(number * bar + 1)
    return h.status().midi
  }
  const first = call(1, 41)
  assert.deepEqual([first.shared, first.sharedReply], [0, 0])
  const edited = call(3, 43)
  assert.deepEqual([edited.shared, edited.sharedReply], [3, 0])
  const reply = call(5, 41)
  assert.deepEqual([reply.role, reply.sharedReply, reply.dropped], [2, 3, 0])
  through(6 * bar + 1)
  assert.equal(h.status().midi.sharedReply, 0)
  assert.ok(h.midiMode(0))
  const off = h.status().midi
  assert.deepEqual([off.shared, off.sharedReply], [0, 0])
  through(7 * bar)
  const { score, monitor } = json(h.take())
  const attacks = monitor.filter(m => m.status === 144).map(m => m.pitch)
  assert.deepEqual(attacks, [36, 38, 39, 41, 36, 38, 39, 43, 36, 38, 39, 41])
  // Allow the new personality to move the player's edit to another octave.
  const row = score.patterns[score.performance[5].pattern - 1].steps
  const pitches = row.filter(s => s.note).map(s => s.note.pitch % 12)
  assert.ok(pitches.includes(43 % 12))
  assert.ok(!pitches.includes(41 % 12))
})

test('a transposed figure survives a clock jump and returns in the recorded row across block sizes', async () => {
  const arrangement = host()
  arrangement.edit('0', { op: 'order', order: Array(12).fill(7) })
  const score = arrangement.score()
  const clock = { frame: 0 }
  const { Processor, messages } = await processorClass(clock)
  const delayed = 332 * 512
  let reference
  for (const size of [128, 256, 512]) {
    const processor = new Processor({ processorOptions: { module, bytes: score, mode: 'record', held: [] } })
    const send = data => processor.port.onmessage({ data })
    const outputs = [[new Float32Array(size)]]
    send('start')
    send({ kind: 'cue', mode: 6, pattern: 134 })
    send({ kind: 'midiMode', mode: 6 })
    const events = new Map()
    for (const offset of [0, 313 * 512]) {
      for (const [tick, key] of [[0, 38], [19, 45], [78, 41]]) {
        const frame = offset + tick * 512
        const pitch = key + (offset ? 12 : 0)
        // The middle note of the repeat is struck before the skip, but
        // received after. The monitor must still start on delivery.
        events.set(frame === delayed ? frame + 1024 : frame, { frame, pitch, velocity: tick ? 80 : 116 })
        events.set(frame + 1536, { frame: frame + 1536, pitch, velocity: 0 })
      }
    }
    for (let f = 0; f < 1251 * 512; f += size) {
      const gap = f >= delayed + 512 ? 4096 : 0
      clock.frame = f + gap
      const e = events.get(f)
      if (e) send({ kind: 'midi', status: 144, pitch: e.pitch, velocity: e.velocity,
        frame: e.frame + (e.frame >= delayed + 512 ? 4096 : 0) })
      processor.process([], outputs)
    }
    send('read')
    const { midi, generated, bar, skippedFrames } = messages.pop()
    assert.equal(skippedFrames, 4096)
    assert.equal(bar, 9)
    assert.deepEqual([midi.motif, midi.votes, midi.recall, midi.returns, midi.dropped], [1, 2, 1, 1, 0])
    const row = Array.from(generated, playedStep)
    assert.deepEqual([row[0].note.pitch, row[2].note.pitch, row[8].note.pitch], [38, 45, 41])
    send('stop')
    for (let i = 0; !processor.done && i < 3; i++) {
      clock.frame += size
      processor.process([], outputs)
    }
    assert.ok(processor.done)
    send('read')
    const { take } = messages.pop()
    const saved = json(take)
    assert.equal(saved.monitor[8].frame, delayed + 1024)
    assert.deepEqual(saved.score.patterns[saved.score.performance[8].pattern - 1].steps, row)
    if (reference) assert.ok(Buffer.from(take).equals(reference))
    reference = Buffer.from(take)
  }
})

test('paired mixer controls apply once per quantum, stay independent and yield to take automation', async () => {
  const { Processor, messages } = await processorClass({ frame: 0 })
  const live = new Processor({ processorOptions: {
    module, bytes, mode: 'record', held: [], mix: [550,0.7,0.3,252,0.8,1,0.6,0,0,0,0],
  } })
  const send = data => live.port.onmessage({ data })
  const read = () => {
    send(new Float64Array(packetSize))
    return statusDecoder()(messages.pop())
  }
  const render = () => live.process([], [[new Float32Array(512)]])
  send('start')
  send({kind:'cue',mode:6,pattern:134})
  send({kind:'midiMode',mode:4})
  send({kind:'midi',status:144,pitch:43,velocity:110,frame:0})
  render()
  assert.equal(read().midi.space,true)
  for (const value of [900, 990, 1550]) send({kind:'mix',index:0,value})
  send({kind:'set',index:0,value:324})
  send({kind:'mix',index:7,value:1})
  send({kind:'mix',index:11,value:0.3})
  send({kind:'mix',index:8,value:0.3})
  render()
  const p = read()
  assert.equal(p.mix[0],1550)
  assert.deepEqual(p.mix.slice(5), [1,0.6,1,0,0,0])
  send({kind:'mix',index:7,value:null})
  render()
  assert.equal(read().mix[7],0)
  send('stop')
  render()
  send(new Float64Array(packetSize))
  const final = messages.pop()
  assert.equal(final.merged,2)
  const {mix, moves} = json(final.take)
  assert.ok(moves.some(m => m.frame===512 && m.index===0 && m.value===324))
  assert.deepEqual(mix.filter(m=>m.frame===512), [
    {frame:512,index:0,value:1550},{frame:512,index:7,value:1},
  ])
  const h = engine(module)
  h.input(final.take,1)
  h.start(48000,false)
  assert.ok(h.mix(0,1800))
  h.render(1024)
  assert.equal(h.status().mix[0],1800)
  assert.ok(h.mix(0,-1))
  assert.equal(h.status().mix[0],1550)
})

for (const [exchange, name, mode] of [
  [process.env.ACID_PAL_MIDI_DEMO, 'Midi-Exchange', 1],
  [process.env.ACID_PAL_DUET, 'Direct-Duet', 3],
  [process.env.ACID_PAL_ROOM, 'Room-to-Play', 4],
  [process.env.ACID_PAL_ROOM, 'Space-Off', 3],
  [process.env.ACID_PAL_RECALL, 'Long-Memory', 6],
  [process.env.ACID_PAL_RECALL, 'Memory-Off', 4],
  [process.env.ACID_PAL_DEVELOP, 'Second-Nature', 8],
  [process.env.ACID_PAL_DEVELOP, 'Literal', 6],
  [process.env.ACID_PAL_AFTERIMAGE, 'Afterimage', 8],
  [process.env.ACID_PAL_AFTERIMAGE, 'Afterimage-A', 8],
  [process.env.ACID_PAL_COUNTERCURRENT, 'Countercurrent', 8],
  [process.env.ACID_PAL_COUNTERCURRENT, 'Countercurrent-A', 8],
]) if (exchange) test(name + ' generates identical live notes and audio in WebAssembly and native Rust', () => {
  const h = engine(module)
  const cues = JSON.parse(readFileSync(exchange + (name.endsWith('-Off') || name === 'Literal' || name.endsWith('-A') ? '/' + name + '.cues.json' : '/Cues.json')))
  const wav = readFileSync(exchange + '/' + name + '.wav')
  const data = wav.indexOf('data') + 8
  assert.equal(wav.length - data, 3 * cues.frames)
  h.input(readFileSync(exchange + '/Starter.json'), 0)
  const pcm = h.start(cues.rate, true)
  assert.ok(h.cue(6, name.startsWith('Afterimage') ? 234 : 134))
  assert.ok(h.midiMode(mode))
  if (cues.history) {
    const source = cues.remembered_set ? process.env.ACID_PAL_REPERTOIRE : process.env.ACID_PAL_PICKS
    const bundle = readFileSync((source || exchange) + '/' + cues.history)
    const book = songHistory(module, bundle, true)
    assert.equal(book.state.tip, cues.tip)
    const pick = momentSelection().view(book.state).memory
    assert.equal(pick.seed.bar, cues.source_bar)
    assert.deepEqual(book.state.favourite.steps, cues.remembered)
    const count = cues.remembered_set?.length ?? 1
    if (cues.remembered_set) {
      assert.deepEqual(book.state.motifs.slice(0, count).map(m => [m.bar, m.steps]), cues.remembered_set)
    }
    const buf = h.answerBuffer()
    if (count > 1) {
      assert.equal(count, pick.figures.length)
      pick.figures.forEach(({ packet, bar }, i) => {
        buf.set(packet, 16 * i)
        buf[16 * count + i] = bar
      })
      assert.ok(h.rememberSet(count))
      assert.ok(!h.rememberSet(count))
    } else {
      buf.set(pick.seed.packet)
      assert.ok(h.remember(pick.seed.bar))
      assert.ok(!h.remember(pick.seed.bar))
    }
  }
  const mixer = cues.mix ?? []
  let event = 0, knob = 0, f = 0, change = 0
  for (const bar of cues.bars) {
    const end = cues.bars[bar.bar]?.frame ?? cues.frames
    while (f < end) {
      while (mixer[change]?.frame === f) {
        const { index, value } = mixer[change++]
        assert.ok(h.mix(index, value))
      }
      while (cues.events[event]?.frame === f) {
        const { status, pitch, velocity } = cues.events[event++]
        assert.ok(h.midiEvent(f, status, pitch, velocity))
      }
      if (cues.controls[knob]?.frame === f)
        cues.controls[knob++].values.forEach((v, i) => assert.ok(h.control(i, v ?? -1)))
      const n = Math.min(f + 509, end, mixer[change]?.frame ?? Infinity, cues.events[event]?.frame ?? Infinity, cues.controls[knob]?.frame ?? Infinity) - f
      assert.ok(n > 0)
      h.render(n)
      for (let j = 0; j < n; j++) {
        const scaled = Math.fround(Math.fround(pcm[j] * Math.fround(cues.wav_gain)) * 8388607)
        const sample = Math.sign(scaled) * Math.round(Math.abs(scaled))
        if (sample !== wav.readIntLE(data + 3 * (f + j), 3)) assert.fail('Live MIDI sample mismatch at ' + (f + j))
      }
      f += n
    }
    const { midi } = h.status()
    assert.equal(['chain', 'call', 'response', 'skipped'][midi.role], bar.role)
    assert.equal(midi.space, [4, 6, 8].includes(mode))
    assert.deepEqual([+midi.develop, midi.kind, midi.variations],
      bar.development_status ?? [0, 0, 0], 'variation state at bar ' + bar.bar)
    assert.deepEqual([+midi.memory, midi.motif, midi.votes, midi.recall, midi.returns],
      bar.motif_status ?? [0, 0, 0, 0, 0], 'motif state at bar ' + bar.bar)
    assert.deepEqual([midi.setSize, midi.slot, midi.part, midi.partner],
      bar.repertoire_status ?? [0, 0, 0, 0], 'repertoire at bar ' + bar.bar)
    assert.equal(midi.imported, bar.imported_status ?? false)
    assert.equal(midi.saved, bar.space_saved ?? 0)
    assert.equal(midi.dropped, 0)
    assert.equal(midi.pulse, bar.style.pulse)
    assert.equal(midi.bars, bar.style.bars)
  }
  assert.equal(change, mixer.length)
  assert.equal(event, cues.events.length)
  assert.equal(knob, cues.controls.length)
  const native = readFileSync(exchange + '/' + name + '.take.json')
  assert.ok(native.equals(h.take()), 'recorded native and web take bytes')
})

test('a saved figure is armed once, never by Forget, Exchange or an invalid packet', async () => {
  const { Processor, messages } = await processorClass()
  const arrangement = host()
  arrangement.edit('0', { op: 'order', order: Array(12).fill(7) })
  const p = new Processor({ processorOptions: { module, bytes: arrangement.score(), mode: 'play', held: [] } })
  const send = data => p.port.onmessage({ data })
  send('start')
  send({ kind: 'cue', mode: 6, pattern: 134 })
  function arm(mode, source, packet, count) {
    send({ kind: 'midiMode', mode, source, packet, count })
    send('read')
    return messages.pop().midi
  }
  // Use the processor realm's typed array, as structured cloning does.
  const row = p.answerBuffer.slice(0, 16)
  row.fill(0)
  row[0] = 38 | 7 << 8
  row[5] = 45 | 9 << 8 | 4096
  row[7] = 41 | 6 << 8
  assert.equal(arm(3, 41, row).imported, false)
  assert.equal(arm(1, 41, row).imported, false)
  assert.equal(arm(8, 257, row).imported, false)
  assert.equal(arm(8, 41, row.subarray(1)).imported, false)
  const bad = row.slice()
  bad[4] = 0xffff
  assert.equal(arm(8, 41, bad).imported, false)
  const m = arm(8, 41, row)
  assert.deepEqual([m.imported, m.motif, m.votes, m.returns], [true, 41, 0, 0])
  assert.equal(arm(2, 41, row).imported, false)
  assert.equal(arm(5, 41, row).imported, true)
  assert.equal(arm(0, 41, row).imported, false)
  const set = p.answerBuffer.slice(0, 34)
  set.set(row)
  set.set(row, 16)
  set.set([41, 42], 32)
  assert.equal(arm(8, undefined, set, 2).setSize, 0) // same motif
  set[21]++
  for (const count of [undefined, 1, 1.5, 3, 5]) assert.equal(arm(8, undefined, set, count).setSize, 0)
  assert.equal(arm(8, undefined, set.subarray(1), 2).setSize, 0)
  assert.equal(arm(4, undefined, set, 2).setSize, 0)
  set[33] = 257
  assert.equal(arm(8, undefined, set, 2).imported, false)
  set[33] = 42
  assert.equal(arm(8, undefined, set, 2).setSize, 2)
  assert.equal(arm(2, undefined, set, 2).setSize, 0)
})
