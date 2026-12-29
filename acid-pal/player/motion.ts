import { Bank, Pattern, factory, nativeLine, parseBank } from "./patterns.ts"
import { Schema } from "effect"

type Setting = number | null
type Move = readonly [number, number, Setting]
export type Take = {
  format: "acid-pal/pressure/1", rate: 48000, bar: 1, frames: number,
  initial: readonly Setting[], moves: readonly Move[],
}
export type Scene = { bank: Bank, scratch: Pattern, order: readonly number[], square: boolean }
export type Motion = Scene & { format: "acid-pal/steps-take/1", take: Take }
type Score = { bpm: number, swing: number, drive: number, bars: readonly (Pick<Pattern, "cells"> & {values: readonly number[]})[] }
export const motionKey = "acid-pal.pressure.motion.1"
export const framesFor = (bars: number, bpm: number) => Math.round(bars * 240 * 48000 / bpm)

export function motionLine(m: Motion, score: Score) {
  const patterns = m.order.length ? m.order.map(n => m.bank.slots[n-1]!) : [m.scratch]
  // An Auto move returns to the entry patch. Initial holds live in the take.
  return { bank: m.bank, score: nativeLine(patterns, score.bars[m.scratch.source].values, m.square, score), motion: m }
}

const limits = [[40,6000], [0,1], [0,1], [60,1500], [0,1]]
const valid = (v: unknown, i: number) => v === null ||
  (typeof v === "number" && v >= limits[i][0] && v <= limits[i][1])

export function parseMotion(data: unknown, score: Score): Motion | undefined {
  if (!data || typeof data !== "object") return
  const { format, bank: input, order, square, scratch, take } = data as Motion
  if (format !== "acid-pal/steps-take/1" || typeof square !== "boolean" ||
      !Array.isArray(order) || order.length > 16 || !Schema.is(Pattern)(scratch)) return
  const bank = parseBank(input, score.bars.length)
  if (!bank || order.some(n => !Number.isInteger(n) || !bank.slots[n-1])) return
  if (!parseBank({ ...bank, slots: [scratch, ...bank.slots.slice(1)] }, score.bars.length)) return
  if (take?.format !== "acid-pal/pressure/1" || take.rate !== 48000 || take.bar !== 1 ||
      !Number.isInteger(take.frames) || take.frames < 1 ||
      take.frames > framesFor(order.length || 1, score.bpm) ||
      !Array.isArray(take.initial) || take.initial.length !== 5 || !take.initial.every(valid) ||
      !Array.isArray(take.moves) || take.moves.length > 32768) return
  let previous = 0
  for (const row of take.moves) {
    if (!Array.isArray(row) || row.length !== 3) return
    const [frame, lane, value] = row
    if (!Number.isInteger(frame) || frame < previous || frame >= take.frames ||
        !Number.isInteger(lane) || lane < 0 || lane > 4 || !valid(value, lane)) return
    previous = frame
  }
  return { format, bank, order, square, scratch, take }
}

// Change one note per occupied beat. Keep the first attack when possible,
// retain slide paths, ties, onset positions and pitch classes. The variation
// is always derived from the captured original, never from the last roll.
export function vary(source: Pattern, seed: number): Pattern {
  let random = seed >>> 0
  const draw = (n: number) => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0
    return Math.floor(random * n / 0x100000000)
  }
  const cells = [...source.cells]
  const notes = cells.flatMap((cell, i) => cell.kind === "note" ? [i] : [])
  const candidates = notes.length > 1 ? notes.slice(1) : notes
  for (let beat = 0; beat < 16; beat += 4) {
    const group = candidates.filter(n => n >= beat && n < beat+4)
    if (!group.length) continue
    const i = group[draw(group.length)]
    const cell = cells[i]
    const previous = cells.slice(0, i).findLast(s => s.kind !== "tie")
    // Keep the interval of an internal glide intact. A slide determines
    // its own length, so a gate edit would be inaudible there.
    const linked = cell.slide || previous?.kind === "note" && previous.slide
    const change = draw(linked ? 1 : 3)
    cells[i] = change === 0 ? { ...cell, accent: !cell.accent }
      : change === 1 ? { ...cell, gate: cell.gate >= 7 ? 4 : 9 }
      : { ...cell, pitch: cell.pitch + (cell.pitch > 84 || cell.pitch >= 48 && draw(2) ? -12 : 12) }
  }
  return { source: source.source, cells }
}

export function demoMotion(score: Score): Motion {
  const base = factory(score.bars)
  const order = [1, 5, 2, 3, 1, 2, 6, 3]
  const bank: Bank = { ...base, chain: order, slots: [
    ...base.slots.slice(0, 4), vary(base.slots[0]!, 17), vary(base.slots[3]!, 31), null, null,
  ] }
  const points = [
    [165, .53, .34, 195, .52], [259, .71, .44, 320, .62], [195, .9, .18, 215, .75],
    [241, .98, .12, 142, 1], [642, .92, .68, 113, .94], [336, .73, .49, 316, .81],
    [172, .97, .09, 164, 1], [810, .98, .62, 199, 1], [141, .63, .37, 440, .56],
  ]
  const frames = framesFor(order.length, score.bpm)
  const moves: Move[] = []
  const prior = [...points[0]]
  for (let frame = 800; frame < frames; frame += 800) {
    const bar = Math.floor(frame * score.bpm / (240 * 48000))
    const start = framesFor(bar, score.bpm)
    const t = (1 - Math.cos(Math.PI * (frame-start) / (framesFor(bar+1, score.bpm)-start))) / 2
    points[bar].forEach((from, i) => {
      const to = points[bar+1][i]
      const value = i === 0 || i === 3 ? Math.round(from * (to/from)**t) : +(from + t*(to-from)).toFixed(4)
      if (value !== prior[i]) moves.push([frame, i, value])
      prior[i] = value
    })
  }
  return { format: "acid-pal/steps-take/1", bank, square: false, order,
    scratch: { source: 28, cells: score.bars[28].cells },
    take: { format: "acid-pal/pressure/1", rate: 48000, bar: 1, frames, initial: points[0], moves } }
}
