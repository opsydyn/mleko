// Run after npm run chain. No audio device or model required.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  evolutionPress, evolutionWindow, initialRoute, liveDirection, liveEvolveKey, personalities, personalityPress,
  personalityWindow, playedStep, stages,
} from './personality.ts'
import { songHistory } from './song-history.ts'
import { historyView } from './history-model.ts'

const source = {
  order: Array(192).fill(1), first: 1, last: 192, bar: 81,
  journal: { head: 'song', tip: 'record' },
}

test('style drafts follow short selections and bound the fallback by the last bar', () => {
  assert.deepEqual(personalityWindow(source), { first: 81, last: 88, disabled: false })
  assert.deepEqual(personalityWindow({ ...source, bar: 191 }), { first: 191, last: 192, disabled: false })
  for (const last of [1, 8]) {
    assert.deepEqual(personalityWindow({ ...source, last }), { first: 1, last, disabled: false })
  }
  for (const { id, value } of personalities) {
    assert.deepEqual(personalityPress(source, id), {
      kind: 'personality', draft: { ...source.journal, first: 81, last: 88, personality: value },
    })
  }
})

test('style keys reject busy, locked, recording, missing history and review states', () => {
  for (const patch of [
    { locked: true }, { loading: true }, { exporting: true }, { mode: 'play' },
    { mode: 'record' }, { take: true }, { review: 'A/B' }, { journal: undefined },
    { journal: { ...source.journal, merge: {} } },
  ]) {
    for (const { id } of personalities) assert.equal(personalityPress({ ...source, ...patch }, id), undefined)
    for (const id of ['arcDraft', 'arc-via']) assert.equal(evolutionPress({ ...source, ...patch }, initialRoute, id), undefined)
  }
  assert.equal(personalityPress(source, 'styleUnknown'), undefined)
})

test('Wasm drafts validate both pins and leave four different pending options on the same score', () => {
  const wasm = readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm')
  const book = songHistory(new WebAssembly.Module(wasm), readFileSync('../compositions/ap-001/the-harmonica.json'))
  const head = book.state.head
  const outputs = new Set()
  for (const { id } of personalities) {
    const { draft } = personalityPress({ ...source, journal: book.state }, id)
    const before = book.bundle()
    const packet = book.personality(draft)
    assert.deepEqual(book.personality(draft), packet)
    assert.throws(() => book.personality({ ...draft, head: 'invalid' }))
    assert.throws(() => book.personality({ ...draft, first: 80 }))
    assert.deepEqual(before, book.bundle())
    book.change(draft, { kind: 'stage', packet: new TextDecoder().decode(packet) })
    assert.equal(book.pending(packet), book.state.tip)
    assert.throws(() => book.personality(draft))
    const fresh = personalityPress({ ...source, journal: book.state }, id).draft
    assert.equal(book.pending(book.personality(fresh)), book.state.tip)
    assert.equal(book.state.head, head)
    outputs.add(book.pair(book.state.tip).candidate)
  }
  assert.equal(outputs.size, 4)
  assert.equal(book.state.proposals.length, 4)
  assert.ok(book.state.proposals.every((p) => p.state === 'pending'))
})

const gallery = process.env.ACID_PAL_PERSONALITY_GALLERY
if (gallery) test('studio and the four native MCP renders produce identical candidate scores', () => {
  const wasm = readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm')
  const book = songHistory(new WebAssembly.Module(wasm), readFileSync(gallery), true)
  const proposals = book.state.proposals
  assert.equal(proposals.length, personalities.length)
  for (const [i, p] of proposals.entries()) {
    const { head, tip } = book.state
    const packet = book.personality({ head, tip, first: 49, last: 56, personality: personalities[i].value })
    const original = book.pair(p.id).candidate
    book.change({ head, tip }, { kind: 'stage', packet: new TextDecoder().decode(packet) })
    assert.ok(original === book.pair(book.state.tip).candidate, p.operation)
  }
})


test('eight scenes must fit and each selector skips adjacent styles while allowing a return', () => {
  for (const m of [{ ...source, last: 3 }, { ...source, bar: 130 }]) {
    assert.ok(evolutionWindow(m).reason)
    assert.equal(evolutionPress(m, initialRoute, 'arcDraft'), undefined)
  }
  const m = { ...source, first: 161, last: 164 }
  assert.deepEqual(evolutionWindow(m), { first: 161, last: 164, end: 192, reason: '', disabled: false })
  for (const stage of stages) {
    const visited = new Set()
    let route = initialRoute
    do {
      assert.ok(!visited.has(route[stage]))
      visited.add(route[stage])
      route = evolutionPress(m, route, 'arc-' + stage).values.route
      assert.notEqual(route.from, route.via)
      assert.notEqual(route.to, route.via)
    } while (route[stage] !== initialRoute[stage])
    assert.equal(visited.size, stage === 'via' ? 2 : 3)
  }
  const { draft } = evolutionPress(m, initialRoute, 'arcDraft')
  assert.deepEqual(draft, { ...m.journal, first: 161, last: 164, evolution: { ...initialRoute, motif: 161, length: 2 } })
})

test('Wasm evolution stages a single replayable pending arc with pinned scene navigation', () => {
  const wasm = new WebAssembly.Module(readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'))
  const book = songHistory(wasm, readFileSync('../compositions/ap-001/the-harmonica.json'))
  const state = { ...source, first: 49, last: 56, journal: book.state }
  const { draft } = evolutionPress(state, initialRoute, 'arcDraft')
  const original = book.bundle()
  const packet = book.personality(draft)
  assert.deepEqual(packet, book.personality(draft))
  for (const patch of [
    { head: 'wrong' }, { tip: 'wrong' }, { personality: 'industrial' }, { evolution: undefined },
    { evolution: { ...draft.evolution, via: draft.evolution.to } }, { first: 145, last: 152 },
  ]) assert.throws(() => book.personality({ ...draft, ...patch }))
  assert.deepEqual(book.bundle(), original)
  book.change(draft, { kind: 'stage', packet: new TextDecoder().decode(packet) })
  assert.throws(() => book.personality(draft))
  const restored = songHistory(wasm, book.bundle(), true)
  const { head, tip, proposals } = restored.state
  assert.equal(head, draft.head)
  assert.equal(proposals.length, 1)
  assert.equal(proposals[0].state, 'pending')
  assert.deepEqual(proposals[0].scenes.map((s) => s.first), [49, 57, 65, 73, 81, 89, 97, 105])
  assert.ok(proposals[0].scenes.some((s) => s.role === 'breakdown'))
  assert.equal(restored.pending(restored.personality({ ...draft, tip })), tip)
  assert.equal(restored.pair(tip).candidate, book.pair(tip).candidate)
})

const evolution = process.env.ACID_PAL_EVOLUTION
if (evolution) test('Wasm and native MCP agree on both connected evolution scores', () => {
  const wasm = new WebAssembly.Module(readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'))
  const { reviews } = JSON.parse(readFileSync(evolution + '/Cues.json', 'utf8'))
  assert.equal(reviews.length, 2)
  let previous
  for (const { history, proposal, plan } of reviews) {
    const book = songHistory(wasm, readFileSync(evolution + '/' + history), true)
    const { head, tip, proposals } = book.state
    assert.equal(proposals.length, 1)
    assert.equal(proposals[0].state, 'pending')
    const { first, last } = proposals[0].scenes[0]
    const { base, candidate } = book.pair(proposal)
    if (previous) assert.ok(previous === base, 'second proposal begins on the first candidate')
    const packet = book.personality({ head, tip, first, last, evolution: plan.evolution })
    book.change({ head, tip }, { kind: 'stage', packet: new TextDecoder().decode(packet) })
    assert.ok(candidate === book.pair(book.state.tip).candidate, history)
    previous = candidate
  }
  assert.ok(previous + '\n' === readFileSync(evolution + '/Evolution.json', 'utf8'), 'native score bytes')
})


test('live routing needs no offline scene space and stays fixed in Play and Record', () => {
  const short = { ...source, order: [1, 2, 3, 4], first: 1, last: 4, bar: 1 }
  assert.equal(evolutionWindow(short).disabled, true)
  const route = evolutionPress(short, initialRoute, 'arc-from').values.route
  assert.equal(route.from, 'peak_time')
  for (const mode of ['play', 'record']) {
    const m = { ...short, mode, replies: { linked: true, conductor: 0 } }
    assert.deepEqual(evolutionPress(m, route, 'liveEvolve'), { kind: 'cue', mode: 6, pattern: 431 })
    assert.equal(evolutionPress(m, route, 'arc-from'), undefined)
    for (const patch of [
      { mode: '' }, { mode: 'replay' }, { mode: 'punch' }, { locked: true }, { pending: 2 },
      { latched: 1 }, { replies: { conductor: 1 } }, { loading: true }, { take: true }, { bar: 4 },
    ]) assert.equal(evolutionPress({ ...m, ...patch }, route, 'liveEvolve'), undefined)
    const replies = { conductor: 2, evolution: { from: 4, target: 3, reason: 6, source: 1, blend: 25 } }
    const active = { ...m, replies, pending: 1, bar: 4 }
    assert.deepEqual(liveEvolveKey(active), { disabled: false, on: true })
    assert.deepEqual(evolutionPress(active, route, 'liveEvolve'), { kind: 'cue', mode: 4, pattern: 0 })
    assert.equal(liveDirection(replies), 'PEAK TIME → PSYCHEDELIC 25% · Busy phrase · Live notes')
    assert.match(liveDirection({ ...replies, answer: 1 }), /Reply$/)
    assert.match(liveDirection({ evolution: { ...replies.evolution, source: 0, fill: true } }), /Manual fill$/)
    assert.match(liveDirection({ evolution: { ...replies.evolution, source: 2 } }), /Bank full · Chain$/)
  }
  assert.equal(playedStep(0), 'rest')
  assert.equal(playedStep(1), 'tie')
  assert.deepEqual(playedStep(0x3b24), { note: { pitch: 36, gate: 11, accent: true, slide: true } })
})


const live = process.env.ACID_PAL_LIVE_DEMO
if (live) test('a pending MCP plan can supply a route without a vote or automatic launch', () => {
  const wasm = new WebAssembly.Module(readFileSync('../target/arrangement/wasm32-unknown-unknown/release/acid_pal.wasm'))
  const book = songHistory(wasm, readFileSync(live + '/Live-Route.history.json'), true)
  const journal = historyView(book, true, true)
  const original = book.bundle()
  const cmd = evolutionPress({ ...source, journal }, initialRoute, 'useRoute')
  assert.equal(cmd.kind, 'set')
  assert.deepEqual(cmd.values.route, { from: 'hypnotic', via: 'psychedelic', to: 'peak_time' })
  for (const patch of [{ visible: false }, { status: 'stale' }, { plans: false }, { proposalRoute: ['bad'] }]) {
    assert.equal(evolutionPress({ ...source, journal: { ...journal, ...patch } }, initialRoute, 'useRoute'), undefined)
  }
  assert.equal(evolutionPress({ ...source, journal, mode: 'record' }, initialRoute, 'useRoute'), undefined)
  assert.deepEqual(book.bundle(), original)
})
