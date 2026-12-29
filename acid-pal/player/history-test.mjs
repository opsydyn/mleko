// Run after npm run chain and cargo build --release --locked --features session.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { engine } from './chain-engine.ts'
import { songHistory, fingerprint } from './song-history.ts'
import { createHash } from 'node:crypto'
import { pack } from './chain-pack.js'
import { format, serialize, validate, recoveryBytes, recoveryParts } from './chain-project.ts'

const module = new WebAssembly.Module(
  readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'),
)
const dir = process.env.ACID_PAL_DIST || 'dist'
const cli = process.env.ACID_PAL_BIN || '../target/release/acid-pal'

function session(t) {
  const root = mkdtempSync(join(tmpdir(), 'acid-history-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = (name) => join(root, name)
  const run = (...args) => execFileSync(cli, ['history', file('song'), ...args], { encoding: 'utf8' })
  const json = (...args) => JSON.parse(run(...args))
  const write = (op, target, id, head) => json(op, target, '--actor', 'test', '--id', id, '--expect', head)
  return { file, run, json, write }
}

test('restore a real punch pair, then reopen in Chain Studio with controls intact', (t) => {
  const { file, run, json, write } = session(t)
  const input = join(dir, 'Pressure-Chain.json')
  const project = {
    format,
    name: 'Pressure',
    score: readFileSync(input, 'utf8'),
    take: readFileSync(join(dir, 'Pressure-Chain.take.json'), 'utf8'),
    alternate: readFileSync(join(dir, 'Pressure-Punch.take.json'), 'utf8'),
    phrase: readFileSync(join(dir, 'Pressure-Rise.phrase.json'), 'utf8'),
    review: null,
    sideB: true,
    first: 5,
    last: 12,
    bar: 8,
    step: 7,
    pattern: 1,
    lane: 0,
    seed: 303,
    held: [null, 0.8, null, null, 0],
    curve: 'ease_in',
    eco: true,
    small: false,
  }
  const bytes = serialize(project)
  writeFileSync(file('pair.json'), bytes)
  let { head } = json('init', input)
  head = write('capture', file('pair.json'), 'takes', head).head
  write('checkpoint', 'punch', 'mark', head)
  const editor = engine(module)
  editor.input(readFileSync(input), 0)
  const edits = [
    { op: 'automate', first: 5, last: 12, target: [1200, 0.91, null, null, 0.8], curve: 'smooth' },
    { op: 'vary', pattern: 13, seed: 303 },
    { op: 'setup', wave: 'square', bpm: 142, swing: 52 },
  ]
  for (const [i, edit] of edits.entries()) {
    editor.edit(editor.info().revision, edit)
    writeFileSync(file('edit.json'), JSON.stringify(edit))
    head = write('edit', file('edit.json'), 'edit' + i, head).head
    run('export', file(i + '.json'))
    assert.equal(readFileSync(file(i + '.json'), 'utf8'), new TextDecoder().decode(editor.score()) + '\n')
  }
  assert.equal(json('status').chain, false)
  write('restore', 'punch', 'restore', head)
  run('export', file('restored.json'), '--chain')
  const restored = readFileSync(file('restored.json'))
  assert.deepEqual(restored, Buffer.from(bytes))
  assert.deepEqual(validate(module, restored).p, project)
  run('export', file('bundle.json'), '--bundle')
  const book = songHistory(module, readFileSync(file('bundle.json')), true)
  assert.equal(book.state.versions.at(-1).takes, 2)
  assert.equal(book.version().chain, restored.toString())
  const before = book.bundle()
  assert.throws(() =>
    book.change(
      book.state,
      { kind: 'capture', document: restored.toString() },
      { kind: 'checkpoint', name: 'punch' },
    ),
  )
  assert.deepEqual(book.bundle(), before)
})

test('the web preview, staged candidate and accepted CLI song are identical', (t) => {
  const { file, run, json, write } = session(t)
  const review = '../compositions/ap-001/pressure.review.json'
  const original = JSON.parse(readFileSync(review, 'utf8')).base
  writeFileSync(file('score.json'), original)
  const { head } = json('init', file('score.json'))
  const { id } = write('stage', review, 'stage', head)
  run('export', file('review.json'), '--review', id)
  const editor = engine(module)
  editor.input(Buffer.from(original), 0)
  const candidate = new TextDecoder().decode(editor.review(readFileSync(file('review.json'))))
  run('export', file('candidate.json'), '--candidate', id)
  assert.equal(readFileSync(file('candidate.json'), 'utf8'), candidate + '\n')
  assert.equal(json('status').head, head)
  write('accept', id, 'simulate', head)
  run('export', file('accepted.json'))
  assert.equal(readFileSync(file('accepted.json'), 'utf8'), candidate + '\n')
})

test('portable CLI → studio → CLI keeps the exact chain, pending review and both locks', (t) => {
  const { file, run, json, write } = session(t)
  const { head } = json('init', '../compositions/ap-001/the-harmonica.json')
  const { id } = write('stage', '../compositions/ap-001/the-harmonica.review.json', 'stage', head)
  run('export', file('handoff.json'), '--bundle')
  const source = readFileSync(file('handoff.json'))
  const book = songHistory(module, source, true)
  assert.deepEqual(Buffer.from(book.bundle()), source)
  const before = book.state
  assert.equal(before.head, head)
  assert.equal(before.tip, id)
  const pair = book.pair(id)
  assert.equal(book.version().score, pair.base)
  assert.deepEqual([pair.first, pair.last], [81, 120])
  const mark = { kind: 'checkpoint', name: 'Before-break' }
  book.change(before, mark)
  assert.equal(book.state.head, head)
  assert.notEqual(book.state.tip, id)
  const marked = book.bundle()
  assert.throws(() => book.change(before, { kind: 'accept', proposal: id }))
  assert.throws(() => book.change(book.state, { kind: 'accept', proposal: id }, mark))
  assert.deepEqual(book.bundle(), marked)
  assert.equal(book.version().score, pair.base)
  assert.equal(book.state.proposals[0].state, 'pending')
  book.change(book.state, { kind: 'reject', proposal: id })
  assert.equal(book.state.proposals[0].state, 'rejected')
  writeFileSync(file('studio.json'), book.bundle())
  const other = (...args) => execFileSync(cli, ['history', file('other'), ...args])
  other('import', file('studio.json'))
  other('export', file('out.json'), '--bundle')
  assert.deepEqual(readFileSync(file('out.json')), Buffer.from(book.bundle()))
  const invalid = JSON.parse(source)
  invalid.changes.pop()
  assert.throws(() => songHistory(module, Buffer.from(JSON.stringify(invalid)), true))
  const project = Buffer.from('previous project')
  const copy = recoveryParts(recoveryBytes(project, marked, id))
  assert.equal(copy.plan, id)
  assert.deepEqual(copy.bundle, marked)
  assert.deepEqual(Buffer.from(copy.project), project)
  assert.equal(recoveryParts(project).bundle, undefined)
  assert.throws(() => recoveryParts(recoveryBytes(project, marked, id).slice(0, 60)))
})

test('studio preserves large score revisions and blocks stale approvals even after restore', () => {
  const packet = JSON.parse(readFileSync('../compositions/ap-001/pressure.review.json'))
  const revision = '9007199254740993'
  packet.base = packet.base.replace('"revision": 23', '"revision": ' + revision)
  const original = Buffer.from(packet.base)
  const book = songHistory(module, original)
  assert.equal(book.state.versions[0].revision, revision)
  const review = JSON.stringify(packet).replace('"expected":23', '"expected":' + revision)
  const { head, tip } = book.change(book.state, { kind: 'stage', packet: review })
  book.change(book.state, { kind: 'edit', edit: { op: 'vary', pattern: 1, seed: 100 } })
  book.change(book.state, { kind: 'restore', target: head })
  assert.notEqual(book.state.head, head)
  assert.equal(book.version().score, original.toString())
  const copy = songHistory(module, book.bundle(), true)
  assert.equal(copy.state.proposals[0].state, 'stale')
  assert.equal(copy.pair(tip).base, original.toString())
  assert.throws(() => copy.change(copy.state, { kind: 'accept', proposal: tip }))
  assert.deepEqual(copy.bundle(), book.bundle())
})

test('the 40-bar AP-001 review uses one clock and addresses both actual mono buffers', () => {
  const book = songHistory(module, readFileSync('../compositions/ap-001/the-harmonica.json'))
  const packet = readFileSync('../compositions/ap-001/the-harmonica.review.json', 'utf8')
  const { tip: proposal } = book.change(book.state, { kind: 'stage', packet })
  const { base, candidate, first, last } = book.pair(proposal)
  const renderSide = (text) => {
    let result
    pack(
      { module, bytes: Buffer.from(text), take: false, range: [first, last], preview: true, pair: true },
      (message) => {
        if (message.pcm) result = message
      },
    )
    const { pcm, rate } = result
    const sha = fingerprint(module, pcm)
    assert.equal(sha, createHash('sha256').update(pcm).digest('hex'))
    return { sha, frames: pcm.length, rate }
  }
  const a = renderSide(base)
  const b = renderSide(candidate)
  assert.equal(a.frames, b.frames)
  assert.equal(a.rate, b.rate)
  assert.notEqual(a.sha, b.sha)
  const render = {
    format: 'evolution-mono-f32le/1',
    first,
    last,
    frames: a.frames,
    rate: a.rate,
    edge_frames: 96,
    crossfade_ms: 8,
    a: a.sha,
    b: b.sha,
  }
  book.change(book.state, { kind: 'audition', proposal, render })
  const copy = songHistory(module, book.bundle(), true)
  assert.deepEqual(copy.state.proposals[0].render, render)
  assert.equal(copy.state.proposals[0].state, 'pending')
  assert.equal(copy.version().score, base)
  assert.equal(copy.unsaved, false)
  assert.equal(book.unsaved, true)
  book.markSaved()
  assert.equal(book.unsaved, false)
})

test('three-bar A/B buffers preserve the lead-in and distinguish local and shared uses', () => {
  const song = songHistory(module, readFileSync('../compositions/ap-001/the-harmonica.json'))
  const base = song.version().score
  const plans = JSON.parse(readFileSync('../compositions/ap-001/the-harmonica.plans.json'))
  const sides = {}
  const render = (text) => {
    let output
    pack(
      {
        module,
        bytes: Buffer.from(text),
        take: false,
        range: [80, 82],
        preview: true,
        pair: true,
        bounded: true,
      },
      (m) => {
        if (m.pcm) output = m
      },
    )
    assert.deepEqual([...new Set(output.trace.map((t) => t.bar))], [80, 81, 82])
    return output.pcm
  }
  const a = render(base)
  const boundary = (bars) => Math.round((bars * 48000 * 240) / 142)
  assert.equal(a.length, boundary(82) - boundary(79))
  for (const plan of plans.filter((p) => p.recipe.change.kind === 'step')) {
    const packet = JSON.stringify({ ...plan, base })
    const { tip: proposal } = song.change(song.state, { kind: 'stage', packet })
    assert.equal(song.pending(Buffer.from(packet)), proposal)
    const pair = song.pair(proposal)
    assert.equal(pair.first, 80)
    assert.equal(pair.last, 82)
    const b = render(pair.candidate)
    sides[pair.impact.scope] = b
    assert.deepEqual(b.slice(0, boundary(80) - boundary(79)), a.slice(0, boundary(80) - boundary(79)))
    assert.equal(b.length, a.length)
    assert.ok(b.some((v, i) => v !== a[i]))
    const renderInfo = {
      format: 'evolution-window-f32le/1',
      first: 80,
      last: 82,
      frames: b.length,
      rate: 48000,
      edge_frames: 96,
      crossfade_ms: 8,
      a: fingerprint(module, a),
      b: fingerprint(module, b),
    }
    const action = { kind: 'audition', proposal, render: renderInfo }
    assert.throws(() =>
      song.change(song.state, { ...action, render: { ...renderInfo, format: 'evolution-mono-f32le/1' } }),
    )
    song.change(song.state, action)
    assert.deepEqual(songHistory(module, song.bundle(), true).pair(proposal).render, renderInfo)
    const edited = JSON.parse(packet)
    edited.recipe.note = 'Different intent'
    assert.equal(song.pending(Buffer.from(JSON.stringify(edited))), '')
    assert.throws(() => song.change(song.state, { kind: 'stage', packet: JSON.stringify(edited) }))
  }
  assert.equal(song.version().score, base)
  assert.deepEqual(
    sides.shared.slice(0, boundary(81) - boundary(79)),
    sides.local.slice(0, boundary(81) - boundary(79)),
  )
  assert.ok(sides.shared.some((v, i) => v !== sides.local[i]))
})

test('favourites share a take, preserve head and round-trip as independently selectable versions', async t => {
  const { keepMoments, momentSelection, momentAudio } = await import('./moments.ts')
  const { file, run } = session(t)
  const score = readFileSync(join(dir, 'Pressure-Chain.json'), 'utf8')
  const take = readFileSync(join(dir, 'Pressure-Chain.take.json'), 'utf8')
  const project = new TextDecoder().decode(serialize({
    format, name: 'Favourite', score, take, alternate: null, phrase: null, review: null,
    sideB: false, first: 1, last: 24, bar: 1, pattern: 1, step: 1, lane: 0, seed: 303,
    held: Array(5).fill(null), curve: 'linear', eco: false, small: false,
  }))
  const book = songHistory(module, Buffer.from(score))
  const initial = book.state
  const before = book.bundle()
  const bar = first => ({ first, last: first })
  assert.throws(() => keepMoments(book, project, [bar(1), bar(2), bar(25)]))
  assert.deepEqual(book.bundle(), before)
  assert.throws(() => keepMoments(book, project, Array(17).fill(bar(1))))
  keepMoments(book, project, [bar(2)])
  // Replay an old operation with an extra marker after a different session.
  // A fresh range cannot inherit a more recent performance by accident.
  const retry = songHistory(module, book.bundle(), true)
  const op = JSON.parse(new TextDecoder().decode(book.bundle())).changes[0].request.operation_id
  const originalNonce = Buffer.from(op.slice(0, -2), 'hex')
  keepMoments(retry, project.replace('Favourite', 'Other'), [bar(5)])
  const stable = retry.bundle()
  const nonce = t.mock.method(crypto, 'getRandomValues', array => { array.set(originalNonce); return array })
  try {
    keepMoments(retry, project, [bar(2)])
    assert.throws(() => keepMoments(retry, project, [bar(2), bar(3)]))
    assert.deepEqual(retry.bundle(), stable)
  } finally {
    nonce.mock.restore()
  }
  const deck = momentSelection()
  const single = momentAudio(book, deck.view(book.state).pair)
  assert.equal(single.a.take, false)
  assert.equal(single.b.take, true)
  assert.deepEqual(single.a.range, [2, 2])
  keepMoments(book, null, [bar(3), { first: 5, last: 8 }, bar(9)])
  assert.throws(() => book.change(initial, { kind: 'moment', ...bar(4), document: null }))
  const saved = book.bundle()
  assert.ok(saved.length < 2 * Buffer.byteLength(project))
  const copy = songHistory(module, saved, true)
  assert.equal(copy.state.head, initial.head)
  assert.equal(copy.state.versions.length, 5)
  assert.equal(copy.version().chain, null)
  const { pair } = deck.view(copy.state)
  assert.equal(pair.a.first, 3)
  assert.equal(pair.b.first, 9)
  const render = side => {
    let result
    pack({ module, ...side, preview: true, pair: true, moment: true }, m => { if (m.pcm) result = m })
    return result
  }
  const { a, b } = momentAudio(copy, pair)
  assert.deepEqual(Buffer.from(b.bytes), Buffer.from(take))
  const original = render(a)
  const changed = render(b)
  assert.equal(original.pcm.length, changed.pcm.length)
  assert.notDeepEqual(original.pcm, changed.pcm)
  assert.equal(original.trace[0].bar, 3)
  assert.equal(changed.trace[0].bar, 9)
  assert.equal(Math.abs(changed.pcm[0]), 0)
  assert.equal(Math.abs(changed.pcm.at(-1)), 0)
  const source = engine(module)
  source.input(b.bytes, 1)
  const start = source.info().starts[8]
  let full
  pack({ module, bytes: b.bytes, take: true, preview: true, exact: true }, m => { if (m.pcm) full = m.pcm })
  assert.deepEqual(changed.pcm.slice(96, -96), full.slice(start + 96, start + changed.pcm.length - 96))
  assert.throws(() => deck.pin(copy.state, copy.state.versions[3].id, pair.b.id))
  deck.pin(copy.state, copy.state.head, pair.b.id)
  assert.equal(deck.view(copy.state).pair.a, undefined)
  deck.pin(copy.state, pair.a.id, pair.b.id)
  assert.deepEqual(deck.view(copy.state).pair, pair)
  deck.select(copy.state, 'a')
  assert.equal(deck.view(copy.state).pair.a, undefined)
  deck.select(copy.state, 'b')
  assert.equal(deck.view(copy.state).pair.b.first, 2)
  assert.deepEqual(copy.bundle(), saved)
  writeFileSync(file('moments.json'), saved)
  run('import', file('moments.json'))
  run('export', file('native.json'), '--bundle')
  assert.deepEqual(readFileSync(file('native.json')), Buffer.from(saved))
  copy.change(copy.state, { kind: 'restore', target: pair.b.id })
  assert.equal(copy.version().chain, project)
})

if (process.env.ACID_PAL_PAIRS) test('A/B preference pins the performed row, survives reload and withdraws without moving the score', async t => {
  const { momentSelection, preferenceSession } = await import('./moments.ts')
  const { file, run, json } = session(t)
  const source = readFileSync(join(process.env.ACID_PAL_PAIRS, 'Glide.history.json'))
  const book = songHistory(module, source, true)
  const { head, tip } = book.state
  const deck = momentSelection()
  const vote = preferenceSession()
  const { pair, memory } = deck.view(book.state)
  assert.equal(memory, undefined)
  vote.begin(book.state, pair)
  vote.listen(false, 1.2)
  vote.listen(true, 0.02)
  assert.throws(() => vote.decide(book, pair, 'b'))
  vote.listen(true, 0.6)
  assert.ok(vote.ready(book.state, pair))
  deck.select(book.state, 'b')
  const reversed = deck.view(book.state).pair
  assert.equal(vote.ready(book.state, reversed), false)
  assert.throws(() => vote.decide(book, pair, 'a'))
  vote.begin(book.state, reversed)
  vote.listen(false, 0.8)
  vote.listen(true, 0.8)
  assert.deepEqual(Buffer.from(book.bundle()), source)
  vote.decide(book, reversed, 'a')
  assert.equal(book.state.head, head)
  assert.equal(book.state.favourite.version, pair.b.id)
  assert.equal(book.state.picks.length, 1)
  const saved = book.bundle()
  const copy = songHistory(module, saved, true)
  const fresh = momentSelection().view(copy.state)
  assert.equal(fresh.choice, 'b')
  assert.equal(fresh.memory.seed.bar, 41)
  assert.equal(fresh.memory.seed.packet[12], 1)
  assert.ok(fresh.memory.seed.packet[11] & 8192)
  assert.equal(preferenceSession().armed, false)
  assert.throws(() => copy.change(copy.state, { kind: 'preference', a: pair.a.id, b: pair.b.id, preferred: null, tip }))
  assert.deepEqual(copy.bundle(), saved)
  writeFileSync(file('picked.json'), saved)
  const status = json('import', file('picked.json'))
  assert.equal(status.head, head)
  assert.deepEqual(status.favourite, copy.state.favourite)
  run('export', file('picked-copy.json'), '--bundle')
  assert.deepEqual(readFileSync(file('picked-copy.json')), Buffer.from(saved))
  vote.ready(copy.state, fresh.pair)
  vote.decide(copy, fresh.pair, null)
  assert.equal(copy.state.favourite, null)
  assert.equal(copy.state.head, head)
  assert.equal(copy.state.picks.length, 0)
})

if (process.env.ACID_PAL_REPERTOIRE) test('four scripted picks round-trip and clearing a pair retires just its motif', async t => {
  const { momentSelection } = await import('./moments.ts')
  const { file, run, json } = session(t)
  const input = join(process.env.ACID_PAL_REPERTOIRE, 'Repertoire.history.json')
  const bytes = readFileSync(input)
  const book = songHistory(module, bytes, true)
  const deck = momentSelection()
  const { head, tip, motifs } = book.state
  assert.deepEqual(json('import', input).motifs, motifs)
  run('export', file('copy.json'), '--bundle')
  assert.deepEqual(readFileSync(file('copy.json')), bytes)
  const { pair, memory } = deck.view(book.state)
  assert.deepEqual(memory.figures.map(m => m.bar), [9, 49, 21, 34])
  assert.deepEqual(motifs.map(m => m.reviewer), Array(4).fill('demo'))
  book.change(book.state, { kind: 'preference', a: pair.a.id, b: pair.b.id, preferred: null, tip })
  assert.equal(book.state.head, head)
  assert.deepEqual(book.state.motifs, motifs.slice(1))
  assert.equal(deck.view(book.state).memory.seed.bar, 49)
  assert.deepEqual(songHistory(module, book.bundle(), true).state.motifs, motifs.slice(1))
})
