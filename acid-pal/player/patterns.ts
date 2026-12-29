import { Schema } from "effect"

export const Cell = Schema.Struct({
  kind: Schema.Literals(["note", "tie", "rest"]), pitch: Schema.Number, gate: Schema.Number,
  accent: Schema.Boolean, slide: Schema.Boolean,
})
export type Cell = typeof Cell.Type
export const Pattern = Schema.Struct({ source: Schema.Number, cells: Schema.Array(Cell) })
export type Pattern = typeof Pattern.Type
export const Bank = Schema.Struct({
  format: Schema.Literal("acid-pal/pressure-bank/1"),
  slots: Schema.Array(Schema.NullOr(Pattern)), chain: Schema.Array(Schema.Number),
})
export type Bank = typeof Bank.Type
export const letter = (slot: number) => "·ABCDEFGH"[slot]
export const storageKey = "acid-pal.pressure.bank.1"
export const maxBars = 16

export function factory(bars: readonly { cells: readonly Cell[] }[]): Bank {
  return {
    format: "acid-pal/pressure-bank/1",
    slots: [...[16, 28, 32, 37].map(source => ({ source, cells: bars[source].cells })), null, null, null, null],
    chain: [1, 1, 2, 3, 1, 2, 4, 3],
  }
}

const integer = (x: number, low: number, high: number) => Number.isInteger(x) && x >= low && x <= high
const decode = Schema.decodeUnknownSync(Bank, { onExcessProperty: "error" })

// Preserve the latent pitch and gate on rests and ties so toggling a
// note off and back on also works after a round trip through a bank file.
export function parseBank(input: unknown, bars: number): Bank | undefined {
  try {
    const bank = decode(input)
    if (bank.slots.length !== 8 || !integer(bank.chain.length, 2, maxBars)) return
    for (const slot of bank.slots) {
      if (slot === null) continue
      if (!integer(slot.source, 0, bars - 1) || slot.cells.length !== 16) return
      if (slot.cells[0].kind === "tie" || slot.cells.some(c =>
        !integer(c.pitch, 12, 96) || !integer(c.gate, 1, 11))) return
    }
    if (bank.chain.some(n => !integer(n, 1, 8) || !bank.slots[n - 1])) return
    return bank
  } catch { return }
}

export function writeSlot(bank: Bank, slot: number, pattern: Pattern): Bank {
  const slots = [...bank.slots]
  slots[slot - 1] = pattern
  return { ...bank, slots }
}

// Expand each occurrence separately. A slide out of the same pattern can
// lead to a rest on one pass and a pitched note on another. Orphan ties
// are silent in the live grid. Keep the original editable cells in the bank.
export function nativeLine(patterns: readonly Pattern[], panel: readonly number[], square: boolean,
  clock: { bpm: number, swing: number, drive: number }) {
  const [cutoff, resonance, env_mod, decay, accent] = panel
  const cutoff_hz = Math.round(cutoff)
  return {
    version: 1, revision: 0, locked: false, bpm: clock.bpm, swing: clock.swing,
    patch: { wave: square ? "square" : "saw", resonance, env_mod, decay_ms: Math.round(decay), accent,
      drive: clock.drive },
    patterns: patterns.map(({ cells }, bar) => {
      let sustain = false
      const steps = cells.map(({ kind, pitch, gate, accent, slide }, i) => {
        if (kind === "tie") return sustain ? "tie" : "rest"
        sustain = kind === "note"
        if (!sustain) return "rest"
        const next = cells.slice(i + 1).find(c => c.kind !== "tie") ?? patterns[(bar + 1) % patterns.length].cells[0]
        return { note: { pitch, gate, accent, slide: slide && next.kind === "note" } }
      })
      return { cutoff_hz, steps }
    }),
  }
}
