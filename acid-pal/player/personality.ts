// Web editor controls only. The journal computes and validates each musical draft.
import type { ChainState } from './chain-model.ts'
import { button, transport, type Step } from './instrument.ts'
import type { Pin } from './song-history.ts'

export const personalities = [
  {
    id: 'styleHypnotic', code: 1, value: 'hypnotic', label: 'Hypnotic',
    hint: 'Repeat a quiet pulse with long gates and a low filter.',
  },
  {
    id: 'styleIndustrial', code: 2, value: 'industrial', label: 'Industrial',
    hint: 'Punch out short low accents in groups of three, three and two.',
  },
  {
    id: 'stylePsychedelic', code: 3, value: 'psychedelic', label: 'Psychedelic',
    hint: 'Slide between registers under a long resonant sweep.',
  },
  {
    id: 'stylePeakTime', code: 4, value: 'peak_time', label: 'Peak Time',
    hint: 'Build offbeat doubles and open the filter late.',
  },
] as const

type Style = (typeof personalities)[number]['value']
export const stages = ['from', 'via', 'to'] as const
export type Route = Record<(typeof stages)[number], Style>
export const initialRoute: Route = { from: 'industrial', via: 'psychedelic', to: 'hypnotic' }

export type PersonalityDraft = Pin & {
  first: number
  last: number
} & ({ personality: Style } | { evolution: Route & { motif: number; length: number } })

export function personalityWindow(m: ChainState) {
  const marked = m.last - m.first < 8
  const first = marked ? m.first : m.bar
  const last = marked ? m.last : Math.min(m.order.length, first + 7)
  const { blocked } = transport({ ...m, reviewing: !!m.review }, 'chain')
  return { first, last, disabled: blocked || !m.journal || !!m.journal.merge }
}

export function personalityPress(m: ChainState, id: string) {
  const style = personalities.find((choice) => choice.id === id)
  if (!style || !m.journal) return
  const { first, last, disabled } = personalityWindow(m)
  if (disabled) return
  const { head, tip } = m.journal
  const draft: PersonalityDraft = { head, tip, first, last, personality: style.value }
  return { kind: 'personality' as const, draft }
}

// One marked phrase is the review focus and determines the length of all eight scenes.
export function evolutionWindow(m: ChainState) {
  const { first, last, disabled } = personalityWindow(m)
  const size = last - first + 1
  const end = first + 8 * size - 1
  const reason = size < 4 ? 'MARK 4–8 BARS' : end > m.order.length ? 'NEED ' + 8 * size + ' BARS' : ''
  return { first, last, end, reason, disabled: disabled || !!reason }
}

export function evolutionPress(m: ChainState, route: Route, id: string) {
  if (id === 'useRoute') {
    const j = m.journal
    if (!j?.visible || !j.plans || j.status !== 'pending' || j.proposalRoute?.length !== 3 ||
        personalityWindow(m).disabled) return
    const [from, via, to] = j.proposalRoute.map(style => personalities.find(p => p.value === style)?.value)
    if (!from || !via || !to || from === via || via === to) return
    return { kind: 'set' as const, values: { route: { from, via, to } },
      message: 'Route selected. Press Play or Rec, then Live Evolve. The plan stays pending.' }
  }
  if (id === 'liveEvolve') {
    const key = liveEvolveKey(m)
    if (key.disabled) return
    if (key.on) return { kind: 'cue' as const, mode: 4 as const, pattern: 0 }
    const pattern = stages.reduce((n, stage) => n * 10 + personalities.find((p) => p.value === route[stage])!.code, 0)
    return { kind: 'cue' as const, mode: 6 as const, pattern }
  }
  if (!id.startsWith('arc') || !m.journal || personalityWindow(m).disabled) return
  const stage = stages.find((k) => id === 'arc-' + k)
  if (stage) {
    // Allow a return to the opening personality. Neighbouring styles must differ.
    const choices = personalities.filter(({ value }) =>
      stage === 'via' ? value !== route.from && value !== route.to : value !== route.via,
    )
    const i = choices.findIndex(({ value }) => value === route[stage])
    const next = choices[(i + 1) % choices.length].value
    return { kind: 'set' as const, values: { route: { ...route, [stage]: next } }, message: '' }
  }
  const { first, last, disabled } = evolutionWindow(m)
  if (id !== 'arcDraft' || disabled) return
  const { head, tip } = m.journal
  const draft: PersonalityDraft = { head, tip, first, last, evolution: { ...route, motif: first, length: 2 } }
  return { kind: 'personality' as const, draft }
}

// The live route is independent of the length required by an offline arc.
// Only confirmed Rust telemetry can light the key or announce a style.
export function liveEvolveKey(m: ChainState) {
  const active = !!m.replies?.evolution?.from
  const blocked = (m.mode !== 'play' && m.mode !== 'record') ||
    m.loading || m.locked || m.take || m.exporting || !!m.review || !m.replies
  const unavailable = !!m.pending || !!m.latched || !!m.replies?.conductor || m.bar >= m.order.length
  return button(blocked || (!active && unavailable), active)
}

const causes = ['', 'Listening', 'Lift', 'Ease', 'Breakdown', 'Motif recall', 'Busy phrase', 'Sparse phrase', 'Development']
const styleName = (code: number) => personalities.find((p) => p.code === code)?.label.toUpperCase()

export function liveDirection(r: NonNullable<ChainState['replies']>) {
  const e = r.evolution
  if (!e?.from) return e?.source === 1 ? 'Finishing the current live bar' : ''
  const style = styleName(e.from)
  const route = e.from === e.target ? style : style + ' → ' + styleName(e.target) + ' ' + e.blend + '%'
  const source = r.answer ? 'Reply' : e.fill ? 'Manual fill' :
    e.source === 2 ? 'Bank full · Chain' : e.source === 1 ? 'Live notes' : 'Chain'
  return route + ' · ' + causes[e.reason] + ' · ' + source
}

// Same compact word as the Rust reply deck. Decode only on the display side.
export function playedStep(word: number): Step {
  if (!word) return 'rest'
  if (word === 1) return 'tie'
  return { note: { pitch: word & 255, gate: (word >> 8) & 15, accent: !!(word & 4096), slide: !!(word & 8192) } }
}
