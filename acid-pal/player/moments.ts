// A selection is always a full version ID. The current song head stays put.
// The empty A slot means the score that accompanied the selected B take.
import type { SongHistory, Summary } from './song-history.ts'

export type Span = { first: number; last: number }
export type Favourite = Span & { id: string; number: number; bpm: number; rate: number }
export type Pair = { a?: Favourite; b: Favourite }
const pad = (n: number) => String(n).padStart(2, '0')
const title = (m: Favourite) => 'V' + m.number + ' · ' + pad(m.first) + (m.first === m.last ? '' : '–' + pad(m.last))
const compatible = (a: Favourite, b: Favourite) =>
  a.id !== b.id && a.bpm === b.bpm && a.rate === b.rate && a.last - a.first === b.last - b.first

export function momentSelection() {
  let seen: Summary | undefined
  let versions: Favourite[] = []
  let pair: Pair | undefined
  let evidence: ReturnType<typeof listeningChoices> | undefined
  function sync(summary: Summary) {
    if (seen === summary) return
    const previous = seen
    seen = summary
    evidence = undefined
    versions = summary.versions.flatMap((v, i) =>
      v.moment ? [{ id: v.id, number: i + 1, bpm: v.bpm, rate: v.rate!, ...v.moment }] : [])
    const b = versions.at(-1)
    if (!b) pair = undefined
    else if (previous?.project !== summary.project || !pair || !versions.some(v => v.id === pair?.b.id) ||
      previous.versions.findLast(v => v.moment)?.id !== b.id) {
      const a = versions.findLast(v => compatible(v, b))
      pair = a ? { a, b } : { b }
    }
  }
  return {
    pin(summary: Summary, left: string, right: string) {
      sync(summary)
      const b = versions.find(v => v.id === right)
      const a = versions.find(v => v.id === left)
      if (!b || (!a && left !== summary.head)) throw Error('Set A to another favourite or the current version.')
      if (a && !compatible(a, b)) throw Error('Choose two different favourites with the same tempo and bar count.')
      pair = a ? { a, b } : { b }
    },
    select(summary: Summary, side: 'a' | 'b') {
      sync(summary)
      if (!pair || versions.length < 2) return
      const { a, b } = pair
      if (side === 'b') {
        const next = versions[(versions.findIndex(v => v.id === b.id) + 1) % versions.length]
        const match = a && compatible(a, next) ? a : versions.findLast(v => compatible(v, next))
        pair = match ? { a: match, b: next } : { b: next }
      } else {
        const choices = versions.filter(v => compatible(v, b))
        const next = choices[choices.findIndex(v => v.id === a?.id) + 1]
        pair = next ? { a: next, b } : { b }
      }
    },
    view(summary: Summary) {
      sync(summary)
      if (!evidence || evidence.pair !== pair) evidence = listeningChoices(summary, pair, versions)
      return {
        ...evidence,
        count: versions.length,
        other: !!pair && versions.some(v => compatible(v, pair!.b)),
        a: pair ? 'A · ' + (pair.a ? title(pair.a) : 'SCORE') : 'A · —',
        b: pair ? 'B · ' + title(pair.b) : 'B · —',
      }
    },
  }
}

// A recording may end mid-bar. Do not invent a tail or silently shorten a
// selection. All complete markers commit together through one Rust transaction.
export function keepMoments(book: SongHistory, document: string | null, spans: readonly Span[]) {
  if (!spans.length || spans.length > 16) throw Error('Choose 1–16 complete passages.')
  book.change(book.state, ...spans.map(({ first, last }, i) => ({
    kind: 'moment' as const, first, last, document: i ? null : document,
  })))
}

export function momentAudio(book: SongHistory, pair: Pair) {
  function side(v: Favourite, score: boolean) {
    const version = book.version(v.id)
    const take = !score && version.chain ? JSON.parse(version.chain).take : null
    if (!score && typeof take !== 'string') throw Error('Missing recorded performance.')
    return {
      bytes: new TextEncoder().encode(score ? version.score : take),
      range: [v.first, v.last] as const,
      take: !score,
    }
  }
  return { a: side(pair.a ?? pair.b, !pair.a), b: side(pair.b, false) }
}

// This is derived once per selection or journal update, never in the worklet.
// A single saved passage can be played explicitly without inventing a vote.
function listeningChoices(summary: Summary, pair: Pair | undefined, versions: Favourite[]) {
  const a = pair?.a?.id, b = pair?.b.id
  const preferred = a && summary.picks.find(p =>
    (p.a === a && p.b === b) || (p.a === b && p.b === a))?.preferred
  const choice = !preferred ? '' : preferred === a ? 'a' : 'b'
  const winner = summary.favourite
  const selected = winner ? versions.find(v => v.id === winner.version)
    : versions.length === 1 ? versions[0] : undefined
  const seed = selected && summary.versions[selected.number - 1].seed
  const ranked = winner ? summary.motifs.map(m => versions.find(v => v.id === m.version)!)
    : selected && seed ? [selected] : []
  const figures = ranked.map(v => summary.versions[v.number - 1].seed!)
  const slots = ranked.map((v, i) => (i + 1) + ' · V' + v.number + ' · BAR ' + pad(figures[i].bar))
  const memory = selected && seed ? { id: selected.id, seed, figures, slots,
    label: 'V' + selected.number + ' · BAR ' + pad(seed.bar) +
      (winner ? ' · ' + winner.wins + (winner.wins === 1 ? ' WIN' : ' WINS') : ' · SOLO') } : undefined
  return { pair, choice, memory }
}

// Only the exact pair heard against the current journal can receive a pick.
// Playback does not write to the journal. Switching the selection invalidates
// listening time, as does opening a different project or restarting playback.
export function preferenceSession() {
  let seen: Summary | undefined
  let selected: Pair | undefined
  let heard = 0
  let use = false
  function sync(summary: Summary, pair?: Pair) {
    if (seen !== summary || selected !== pair) {
      if (seen !== summary) use = false
      seen = summary
      selected = pair
      heard = 0
    }
  }
  return {
    reset() {
      seen = undefined
      selected = undefined
      heard = 0
      use = false
    },
    disarm() { use = false },
    toggle() { use = !use },
    get armed() { return use },
    begin(summary: Summary, pair: Pair) {
      sync(summary, pair)
      heard = 0
    },
    listen(sideB: boolean, seconds: number) {
      if (seconds >= 0.4) heard |= sideB ? 2 : 1
    },
    ready(summary: Summary, pair?: Pair) {
      sync(summary, pair)
      return !!pair?.a && heard === 3
    },
    decide(book: SongHistory, pair: Pair, choice: 'a' | 'b' | null) {
      if (!pair.a || (choice && (seen !== book.state || pair !== selected || heard !== 3)))
        throw Error('Listen to both performances first.')
      book.change(book.state, {
        kind: 'preference', a: pair.a.id, b: pair.b.id,
        preferred: choice ? pair[choice]!.id : null, tip: book.state.tip,
      })
    },
  }
}
