import { amber, lime, two } from './variation-view.ts'

import type { Step as Cell } from './instrument.ts'
export type Score = {
  bpm: number
  revision: number
  locked: boolean
  patch: { wave: string }
  patterns: { steps: Cell[] }[]
}
type Note = Exclude<Cell, string>['note']
const name = (n: Note) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][n.pitch % 12] +
  (Math.floor(n.pitch / 12) - 1)
function detail(c: Cell) {
  return typeof c === 'string'
    ? c
    : name(c.note) + '  ' + c.note.gate + '/12' + (c.note.accent ? ' ●' : '') + (c.note.slide ? ' ↗' : '')
}

// One shared pitch scale per pattern. The last cell of a tied note carries
// its gate fraction. The sloping trace denotes a link, not measured pitch CV.
export function rolls(a: Pick<Score, 'patterns'>, b: Score | undefined, pattern: number) {
  const parts = [a, b].map((score) => score?.patterns[pattern - 1].steps ?? [])
  const pitches = parts.flat().flatMap((c) => (typeof c === 'string' ? [] : [c.note.pitch]))
  const low = Math.min(...pitches),
    high = Math.max(low + 12, ...pitches)
  const y = (pitch: number) => 66 - (51 * (pitch - low)) / (high - low)
  const chart = parts.map((cells, side) => {
    const ink = side ? amber : lime
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 80" preserveAspectRatio="none" fill="${ink}">`
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i]
      if (typeof cell === 'string') continue
      const n = cell.note
      let last = i
      while (cells[last + 1] === 'tie') last++
      const x = i * 60 + 4,
        top = y(n.pitch),
        end = last * 60 + (n.slide ? 57 : Math.min(57, 4 + n.gate * 5))
      if (n.slide) {
        const target = last < 15 ? cells[last + 1] : undefined
        const dy = target && typeof target !== 'string' ? y(target.note.pitch) : top - 7
        svg += `<path fill="none" stroke="${ink}" opacity=".9" stroke-width="2" d="M${end - 7} ${top} L${end + 7} ${dy}"/>`
      }
      svg += `<rect x="${x}" y="${top - 4}" width="${end - x}" height="8" rx="1.8" opacity="${n.accent ? 1 : 0.8}"/>`
      if (n.accent) svg += `<circle cx="${x + 4}" cy="${top - 10}" r="3.3"/>`
    }
    return 'data:image/svg+xml,' + encodeURIComponent(svg + '</svg>')
  })
  const labels = parts.map((steps) =>
    steps.map((c) =>
      typeof c === 'string' ? (c === 'tie' ? '—' : '·') : name(c.note) + (c.note.slide ? '↗' : ''),
    ),
  )
  const info = parts[0].map(
    (c, i) => two(i + 1) + '   ' + detail(c) + (parts[1][i] ? '   →   ' + detail(parts[1][i]) : ''),
  )
  return { chart, labels, info }
}
