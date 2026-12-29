import { scaleMarks } from "@opsydyn/effect-knobs"
import { channels } from "./channels.ts"

// Both hosts keep the exact engine value. Round only the readout and legends.
export function displayNumber(index: number, value: number) {
  return Math.round(value * (channels[index].unit === "%" ? 100 : 1))
}

const scales = channels.map((range, index) => scaleMarks(range, 21).map(({ value }, i) => {
  if (i % 10) return { value }
  const v = displayNumber(index, value)
  return { value, label: v >= 1000 ? (v / 1000) + "k" : String(v) }
}))

export function dialProps(index: number, value: number) {
  const { unit, ...range } = channels[index]
  return { ...range, value, valueText: displayNumber(index, value) + " " + unit,
    rest: range.min, scale: scales[index], feedback: false as const }
}
