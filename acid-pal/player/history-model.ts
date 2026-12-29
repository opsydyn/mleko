// A bounded, DOM-free window over the Rust journal. Full IDs travel with
// commands. Prefixes are display labels only.
import { Merge } from './scene-merge.ts'
import { Schema } from 'effect'
import { button, type Step } from './instrument.ts'
import type { Comparison, Passage, Pin, SongHistory } from './song-history.ts'

const str = Schema.String
const row = Schema.Struct({ id: str, label: str, number: Schema.Number })
export const JournalView = Schema.Struct({
  timeline: Schema.Array(Schema.Struct({ id: str, label: str, relation: str, plan: Schema.Boolean })),
  merge: Schema.optionalKey(Merge),
  mergeable: Schema.Boolean,
  left: str,
  leftMoment: Schema.optionalKey(Schema.Boolean),
  moment: Schema.optionalKey(Schema.Boolean),
  leftLabel: str,
  canNext: Schema.Boolean,
  proposalRoute: Schema.optionalKey(Schema.Array(str)),
  scenes: Schema.Array(Schema.Struct({ first: Schema.Number, last: Schema.Number, role: str })),
  visible: Schema.Boolean,
  unsaved: Schema.Boolean,
  plans: Schema.Boolean,
  name: str,
  head: str,
  tip: str,
  versions: Schema.Number,
  proposals: Schema.Number,
  pending: Schema.Number,
  rows: Schema.Array(row),
  index: Schema.Number,
  target: str,
  status: str,
  title: str,
  detail: str,
  changes: str,
  reference: str,
  referenceDetails: str,
  prompt: str,
  active: str,
  activeState: str,
  recorded: Schema.Boolean,
})
export type JournalView = typeof JournalView.Type

export function historyView(
  book: SongHistory,
  visible: boolean,
  plans: boolean,
  target = '',
  name = '',
  active = '',
): JournalView {
  const { head, tip, versions, proposals } = book.state
  const entries = plans ? proposals : versions
  const number = entries.findIndex((e) => e.id === target)
  const index = number < 0 ? entries.length - 1 : number
  const offset = Math.max(0, Math.min(index - 1, entries.length - 3))
  const rows = entries.slice(offset, offset + 3).map((e, i) => ({
    id: e.id,
    number: offset + i + 1,
    label: 'marks' in e ? e.marks.join(' · ') || e.title : e.operation + ' / ' + e.state,
  }))
  const current = proposals.find((p) => p.id === active)
  // Centre the graph on the selected version or the actual base of a plan.
  const focus = plans ? proposals[index]?.base ?? head : versions[index].id
  const pivot = versions.find(v => v.id === focus)!
  const timeline: Array<JournalView['timeline'][number]> = []
  function version(id: string | undefined, relation: string) {
    if (!id) return
    const n = versions.findIndex(v => v.id === id || v.marks.includes(id))
    if (n < 0) return
    const v = versions[n]
    const title = v.marks.join(' · ') || v.title
    timeline.push({ id: v.id, label: 'V' + (n + 1) + ' ' + title, relation, plan: false })
  }
  version(pivot.parent, 'FROM')
  version(focus, focus === head ? 'HEAD' : 'BASE')
  version(versions.find(v => v.parent === focus)?.id, 'NEXT')
  version(pivot.restored, 'RESTORED FROM')
  const siblings = proposals.filter(p => p.base === focus || p.id === pivot.accepted)
  const centre = siblings.findIndex(p => p.id === (plans ? proposals[index]?.id : pivot.accepted))
  const start = Math.max(0, Math.min(centre < 0 ? siblings.length : centre - 1, siblings.length - 4))
  for (const p of siblings.slice(start, start + 4)) {
    timeline.push({ id: p.id, label: p.operation, plan: true,
      relation: p.id === pivot.accepted ? 'ACCEPTED FROM' : p.state.toUpperCase() })
  }
  const common = {
    timeline,
    mergeable: proposals.filter(p => p.state === 'pending' && p.scenes?.length).length >= 2,
    left: head,
    leftLabel: 'Current',
    canNext: false,
    scenes: [],
    visible,
    prompt: '',
    plans,
    name,
    head,
    tip,
    rows,
    index,
    active,
    unsaved: book.unsaved,
    activeState: current?.state ?? '',
    recorded: !!current?.render && current.base === head,
    versions: versions.length,
    proposals: proposals.length,
    pending: proposals.filter((p) => p.state === 'pending').length,
  }
  if (!plans) {
    const v = versions[index]
    return {
      ...common,
      target: v.id,
      moment: !!v.moment,
      status: v.id === head ? 'current' : 'version',
      title: v.marks.join(' · ') || v.title,
      detail: [
        v.bars + ' bars',
        v.bpm + ' BPM',
        'Rev ' + v.revision,
        v.takes === 2 ? 'A/B takes' : v.takes === 1 ? '1 take' : 'Score',
      ].join('  ·  '),
      changes: v.moment ? 'Set A on one favourite, then choose another for B.' : (v.marks.length ? v.title + '  /  ' : '') + v.actor,
      reference: v.id,
      referenceDetails: v.id,
    }
  }
  const p = proposals[index]
  if (!p)
    return {
      ...common,
      target: '',
      status: 'empty',
      title: 'No proposals yet',
      detail: 'Load a review for this score.',
      changes: '',
      reference: '',
      referenceDetails: '',
    }
  const pair = book.pair(p.id)
  const summary = describePlan(pair)
  const takes = versions.find((v) => v.id === p.base)?.takes ?? 0
  return {
    ...common,
    target: p.id,
    scenes: pair.impact?.scenes ?? [],
    ...(p.state === 'pending' && pair.impact?.route ? { proposalRoute: pair.impact.route } : {}),
    prompt: pair.impact
      ? (pair.impact.scenes ? 'Accept applies all scenes. Bars ' : 'Bars ') +
        pair.first +
        '–' +
        pair.last +
        ' · ' +
        (pair.impact.phrase
          ? 'Play ' + pair.impact.first + '–' + pair.impact.last + ' in full on A and B. '
          : 'Listen through bar ' + reviewAnchor(pair) + ' on A and B. ') +
        p.note
      : '',
    status: p.state,
    title: p.agent + ' / ' + p.operation + (p.seed === null ? '' : '  ·  Seed ' + p.seed),
    detail: summary.detail,
    changes:
      summary.changes +
      (takes ? '   /   Base takes ' + takes : '') +
      (p.reviewer ? '   /   ' + p.state + ' by ' + p.reviewer : ''),
    referenceDetails: p.render
      ? [
          p.render.format,
          p.render.rate + ' Hz',
          p.render.frames + ' frames',
          p.render.edge_frames + ' edge frames',
          p.render.crossfade_ms + ' ms crossfade',
          'A SHA-256 ' + p.render.a,
          'B SHA-256 ' + p.render.b,
        ].join('  ·  ')
      : 'Base ' + p.base,
    reference: p.render
      ? '48 kHz  ·  ' +
        p.render.frames +
        ' frames  ·  A ' +
        p.render.a.slice(0, 8) +
        '  B ' +
        p.render.b.slice(0, 8)
      : 'Base ' + p.base.slice(0, 10),
  }
}

type Guard = {
  journal?: JournalView
  loading: boolean
  exporting: boolean
  locked: boolean
  take: boolean
  mode: string
  review: string
  confirm: string
}
export function historyName(m: Guard, value: string) {
  if (!m.journal?.visible || m.review || m.loading || m.exporting || m.mode) return
  return { journal: { ...m.journal, name: value.slice(0, 64) }, confirm: '' }
}

export function historyKeys(m: Guard) {
  const j = m.journal
  const busy = m.loading || m.exporting || !!m.mode
  const off = busy || !j?.visible || !!m.review || !!j.merge
  const plans = !!j?.plans
  const count = j && (plans ? j.proposals : j.versions)
  const link = (i: number) => button(off || !j?.timeline?.[i], !!j?.target && j.target === j.timeline?.[i]?.id)
  const slot = (i: number) => button(off || !j?.rows[i], !!j?.target && j.target === j.rows[i]?.id)
  return {
    history: button(busy || !!j?.merge, j?.visible),
    versions: button(off, !plans),
    proposals: button(off, plans),
    older: button(off || !j || j.index <= 0),
    newer: button(off || !j || !count || j.index >= count - 1),
    path0: link(0), path1: link(1), path2: link(2), path3: link(3), path4: link(4), path5: link(5), path6: link(6), path7: link(7),
    item0: slot(0),
    item1: slot(1),
    item2: slot(2),
    checkpoint: button(off || !j || !/^[a-zA-Z0-9_-]{1,63}$/.test(j.name)),
    restoreVersion: button(off || plans || m.locked || !j?.target || j.target === j.head),
    comparePlan: button(off || !plans || !j?.target || m.take),
    importPlan: button(off || m.locked || m.take),
    saveHistory: button(busy || !j?.visible, j?.unsaved),
    pinLeft: button(off || !j?.target || (m.take && !j.moment && j.target !== j.head), j?.target === j?.left),
    compareBars: button(off || !j?.target || j.left === j.target ||
      (j.moment ? !j.leftMoment && j.left !== j.head : m.take || !!j.leftMoment)),
    findChange: button(off || m.take || !j?.target || j.left === j.target || !!j.leftMoment || !!j.moment),
    nextChange: button(busy || !!j?.merge || j?.activeState !== 'passage' || !j.canNext),
    closePlan: button(busy || !j?.active || !m.review),
  }
}
type Id = keyof ReturnType<typeof historyKeys>
export type HistoryCommand = Pin & {
  kind: 'history'
  id: Id
  range: [number, number] | null
  left: string
  target: string
  name: string
}
export const confirmation = (j: JournalView) => ['restore', j.head, j.tip, j.target].join('/')
export function historyPress(
  m: Guard & { first: number; last: number },
  id: string,
): HistoryCommand | undefined {
  const keys = historyKeys(m)
  const j = m.journal
  if (!j || !Object.hasOwn(keys, id) || keys[id as Id].disabled) return
  const target = id.startsWith('path') ? j.timeline[Number(id.at(-1))].id : id.startsWith('item') ? j.rows[Number(id.at(-1))].id : j.target
  return {
    kind: 'history',
    id: id as Id,
    range: id === 'compareBars' ? [m.first, m.last] : null,
    head: j.head,
    tip: j.tip,
    left: j.left,
    target,
    name: j.name,
  }
}

// A ramp can start on an unchanged point. A shared pattern, by contrast,
// may have uses long before the bar the agent selected for listening.
export function reviewAnchor({ first, impact }: Comparison) {
  if (!impact) return first
  return impact.scenes || impact.scope ? impact.first : impact.affected[0]
}

// The audible excerpt has a short lead-in. Make the first changed attack
// count only after it has played on that side, even across a loop wrap.
export type ListeningFocus = number | { start: number; end: number } | null
export function heardChange(time: number, sideSeconds: number, focus: ListeningFocus, duration: number) {
  if (sideSeconds <= 0.08) return false
  if (focus === null) return true
  if (typeof focus !== 'number') {
    // Switching halfway through a phrase cannot count the missing beginning.
    const sinceEnd = (time + duration - focus.end) % duration
    return sideSeconds >= sinceEnd + focus.end - focus.start
  }
  const since = (time - focus - 0.04 + duration) % duration
  return since + 0.04 + Math.min(focus, 0.04) <= sideSeconds
}

function summarizeBars(bars: readonly number[]) {
  if (bars.length <= 12) return bars.join(', ')
  const groups: string[] = []
  for (let i = 0; i < bars.length; i++) {
    const start = bars[i]
    while (i + 1 < bars.length && bars[i + 1] === bars[i] + 1) i++
    groups.push(start === bars[i] ? String(start) : start + '–' + bars[i])
  }
  return groups.join(', ')
}

export function passageView(j: JournalView, pair: Passage, bar: number): JournalView {
  const change = pair.changes.find((x) => x.bar === bar)
  return {
    ...j,
    active: 'passage',
    activeState: 'passage',
    prompt: '',
    scenes: j.scenes.filter((s) => s.last <= pair.common),
    reference: j.target,
    referenceDetails: 'A ' + j.left + ' / B ' + j.target,
    recorded: false,
    canNext:
      j.scenes.some((s) => s.last <= pair.common && s.first !== bar) ||
      pair.changes.some((x) => x.bar !== bar),
    status: 'compare',
    title: 'A · ' + j.leftLabel + ' / B · ' + j.title,
    detail: 'Bar ' + bar + ' / ' + (change?.detail.join(' · ') || 'No local changes'),
    changes: [
      ...pair.global,
      pair.changes.length
        ? 'Changed bars ' + summarizeBars(pair.changes.map((x) => x.bar))
        : 'No changed bars in common',
    ].join(' · '),
  }
}

function noteAt(text: string, pattern: number, step: number) {
  const cell: Step = JSON.parse(text).patterns[pattern - 1].steps[step - 1]
  if (typeof cell === 'string') return cell
  const { pitch, accent, slide, gate } = cell.note
  const name =
    ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][pitch % 12] +
    (Math.floor(pitch / 12) - 1)
  return name + ' ' + gate + '/12' + (accent ? ' acc' : '') + (slide ? ' slide' : '')
}

export function describePlan(pair: Comparison) {
  const x = pair.impact
  const range = 'Bars ' + pair.first + '–' + pair.last
  if (!x)
    return {
      detail: range + '   /   ' + pair.before + '   ⇢   ' + pair.after,
      changes: pair.lanes.join(' · ') || 'No lane changes',
    }
  if (x.scenes)
    return {
      detail: x.scenes.map((s, i) => {
        const source = x.names?.[i]
        return s.role.toUpperCase() + ' ' + s.first + '–' + s.last + (source ? ' / ' + source : '')
      }).join(' · '),
      changes:
        'Review ' +
        x.first +
        '–' +
        x.last +
        ' · ' +
        x.affected.length +
        ' changed bars · ' +
        pair.lanes.join(' · '),
    }
  if (x.phrase) {
    const bars = x.phrase.map((b) => b.bar + ' [' + b.steps.join(', ') + ']').join('  ·  ')
    return {
      detail: 'Local steps  /  ' + bars,
      changes: pair.lanes.length
        ? 'Dials ' + x.first + '–' + x.last + '  /  ' + pair.lanes.join(' · ')
        : 'No dial changes',
    }
  }
  if (!x.scope)
    return {
      detail: range + '   /   Automation at ' + summarizeBars(x.affected),
      changes: pair.lanes.join(' · '),
    }
  const scope =
    x.scope === 'local'
      ? 'Bar ' + x.first + ' only · Copy ' + x.pattern + ' → ' + x.destination
      : 'Pattern ' + x.pattern + ' · All ' + x.affected.length + ' uses'
  const notes =
    x.steps.length === 1 && x.pattern && x.destination
      ? ' · ' +
        noteAt(pair.base, x.pattern, x.steps[0]) +
        ' → ' +
        noteAt(pair.candidate, x.destination, x.steps[0])
      : ''
  return {
    detail: scope + '   /   ' + (x.steps.length === 1 ? 'Step ' : 'Steps ') + summarizeBars(x.steps) + notes,
    changes: (x.scope === 'local' ? 'Source bars ' : 'Affected bars ') + summarizeBars(x.uses),
  }
}
