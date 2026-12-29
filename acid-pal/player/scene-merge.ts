// The draft is transient. Only a verified Rust review packet can enter the journal.
import { Schema } from 'effect'
import type { Proposal } from './song-history.ts'

const scene = Schema.Struct({ first: Schema.Number, last: Schema.Number, role: Schema.String })
const source = Schema.Struct({ id: Schema.String, name: Schema.String, scenes: Schema.Array(scene) })
export const Merge = Schema.Struct({
  sources: Schema.Array(source),
  picks: Schema.Array(Schema.Struct({ ...scene.fields, proposal: Schema.String, name: Schema.String })),
  focus: Schema.Number,
  bars: Schema.Number,
  heard: Schema.Array(Schema.Number),
  playing: Schema.Number,
})
export type Merge = typeof Merge.Type

export function startMerge(proposals: Proposal[], bars: number): Merge {
  const sources = proposals.flatMap(p => p.state === 'pending' && p.scenes?.length
    ? [{ id: p.id, name: p.operation, scenes: p.scenes }] : [])
  if (sources.length < 2) throw Error('Open two pending arrangements on this version.')
  return { sources, bars, picks: [], focus: 0, heard: [], playing: 0 }
}

export function selectScene(m: Merge, row: number, column: number): Merge {
  const src = m.sources[row]
  const cell = src?.scenes[column]
  if (!cell) throw Error('Select a source scene.')
  const found = m.picks.find(s => s.first === cell.first && s.last === cell.last)
  const picks = m.picks.filter(s => s !== found)
  if (found?.proposal !== src.id) {
    if (picks.some(s => s.first <= cell.last && s.last >= cell.first))
      throw Error('Deselect the overlapping scene first.')
    if (picks.length >= 8) throw Error('A merge holds up to eight scenes.')
    picks.push({ ...cell, proposal: src.id, name: src.name })
    picks.sort((a,b) => a.first - b.first)
  }
  const focus = picks.find(p => p.first === m.focus) ?? picks[0]
  return { ...m, picks, heard: [], focus: focus?.first ?? 0 }
}

// A continuous run from one proposal needs no internal splice. Include both
// edges of untouched gaps. The score validator also checks the loop seam.
export function joins(m: Merge) {
  const result: number[] = []
  m.picks.forEach((s, i) => {
    const prev = m.picks[i-1], next = m.picks[i+1]
    if (s.first > 1 && (prev?.last !== s.first-1 || prev.proposal !== s.proposal))
      result.push(s.first)
    if (s.last < m.bars && next?.first !== s.last+1) result.push(s.last+1)
  })
  return result
}

export function ready(m: Merge) {
  return new Set(m.picks.map(p => p.proposal)).size >= 2
}

export function canStage(m: Merge) {
  return ready(m) && !m.playing && joins(m).every(n => m.heard.includes(n))
}
