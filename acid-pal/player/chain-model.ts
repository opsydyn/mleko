// The portable part of Chain Studio. A snapshot contains only the visible
// phrase and arrangement metadata. No file handles, audio nodes or DOM.
import { Schema } from 'effect'
import { JournalView, historyKeys } from './history-model.ts'
import { button, stepButtons, stepState, transport, type Button } from './instrument.ts'

const num = Schema.Number,
  bool = Schema.Boolean,
  str = Schema.String
export const mode = Schema.Literals(['', 'play', 'record', 'replay', 'buffer', 'loop', 'stopping', 'punch'])
const step = Schema.Union([
  Schema.Literals(['tie', 'rest']),
  Schema.Struct({
    note: Schema.Struct({ pitch: num, gate: num, accent: bool, slide: bool }),
  }),
])
export const sectionFields = {
  sections: Schema.Array(Schema.Struct({ name: str, first: num, last: num })),
  expanded: bool,
  sectionName: str,
  curve: str,
  phraseLabel: str,
}
export const midiStats = Schema.Struct({
  armed: bool, direct: bool, space: bool, saved: num, key: num, notes: num, role: num,
  shared: num, sharedReply: num,
  memory: bool, motif: num, votes: num, recall: num, returns: num, imported: bool,
  setSize: num, slot: num, part: num, partner: num,
  develop: bool, kind: num, variations: num,
  bars: num, pulse: num, accent: num, legato: num, dropped: num,
})
export const controlFields = {
  ...sectionFields,
  journal: Schema.optionalKey(JournalView),
  replies: Schema.optionalKey(
    Schema.Struct({
      names: Schema.Array(str),
      linked: bool,
      conductor: Schema.optionalKey(num),
      midi: Schema.optionalKey(midiStats),
      evolution: Schema.optionalKey(Schema.Struct({
        from: num, target: num, reason: num, source: num, blend: num, fill: bool,
      })),
      answer: num,
      offset: num,
      next: num,
      at: num,
      count: num,
    }),
  ),
  revision: str,
  mode,
  exporting: bool,
  loading: bool,
  pattern: num,
  patterns: num,
  bankPage: num,
  bar: num,
  first: num,
  last: num,
  lane: num,
  chainPage: num,
  order: Schema.Array(num),
  pending: num,
  latched: num,
  latch: bool,
  bpm: num,
  swing: num,
  small: bool,
  eco: bool,
  wave: Schema.Literals(['saw', 'square']),
  step: num,
  notes: Schema.Array(step),
  values: Schema.Array(num),
  held: Schema.Array(Schema.NullOr(num)),
  hasTiming: bool,
  recoverable: bool,
  undo: bool,
  redo: bool,
  locked: bool,
  dirty: bool,
  seed: num,
  take: bool,
  compare: bool,
  demoB: bool,
  sideB: bool,
  review: str,
  heard: num,
  completeBars: num,
  nativeAudio: Schema.optionalKey(bool),
  takeRate: num,
  punchDone: bool,
  unsaved: bool,
  alternateUnsaved: bool,
  confirm: str,
}
const ChainState = Schema.Struct(controlFields)
export type ChainState = typeof ChainState.Type

// Subviews can derive their own flags from stable inputs without receiving
// meter readings. The command resolver uses the same selectors.
type Rail = Pick<
  ChainState,
  | 'bar'
  | 'order'
  | 'mode'
  | 'patterns'
  | 'pattern'
  | 'pending'
  | 'loading'
  | 'locked'
  | 'take'
  | 'exporting'
  | 'latch'
  | 'chainPage'
  | 'bankPage'
>
export function rails(m: Rail) {
  const active = !!m.mode
  const fixed = active || m.loading || m.exporting
  const blocked = fixed || m.locked || m.take
  const noCue =
    m.loading ||
    m.exporting ||
    (active && ((m.mode !== 'play' && m.mode !== 'record') || m.locked || m.bar >= m.order.length))
  const pending = m.pending > 64 ? m.pending - 64 : m.pending
  return {
    active,
    fixed,
    pending,
    page: (i: number) =>
      button(
        m.loading || m.exporting || m.mode === 'loop' || m.mode === 'buffer' || i < 0 || 16 * i >= m.patterns,
        m.bankPage === i,
      ),
    pad: (n: number) => button(noCue || n < 1 || n > m.patterns, n === pending || m.pattern === n),
    bar: (n: number) => button(fixed || n < 1 || n > m.order.length, n === m.bar),
    keys: {
      fill: button(noCue, !m.latch),
      latch: button(noCue, m.latch),
      return: button(noCue || !active, m.pending === -1),
      cancel: button(!active || !m.pending || m.loading || m.exporting),
      back: button(fixed || m.chainPage === 0),
      forward: button(fixed || (m.chainPage + 1) * 16 >= m.order.length),
      assign: button(blocked),
      insert: button(blocked || m.order.length >= 256),
      remove: button(blocked || m.order.length <= 1),
      solo: button(blocked),
      double: button(blocked || m.order.length > 128),
    },
  }
}

type Range = Pick<ChainState, 'first' | 'last'>
export function automation(m: Range & { fixed: boolean; writable: boolean; listening: boolean }) {
  return {
    lane: button(m.fixed),
    inPoint: button(m.fixed),
    outPoint: button(m.fixed),
    all: button(m.fixed),
    write: button(!m.writable),
    ramp: button(!m.writable || m.first === m.last),
    listen: button(m.fixed && !m.listening, m.listening),
    loopZip: button(m.fixed),
  }
}
export function sections(
  m: Range &
    Pick<ChainState, 'sections' | 'expanded' | 'phraseLabel'> & {
      fixed: boolean
      blocked: boolean
      captureBlocked: boolean
      bars: number
    },
) {
  const { fixed, blocked } = m
  const index = m.sections.findIndex((s) => s.first === m.first && s.last === m.last)
  const full = m.bars + m.last - m.first + 1 > 256
  return {
    marked: index >= 0,
    keys: {
      sections: button(fixed, m.expanded),
      song: button(fixed),
      stems: button(fixed),
      earlier: button(blocked || index <= 0),
      later: button(blocked || index < 0 || index >= m.sections.length - 1),
      curve: button(blocked),
      agent: button(fixed),
      loadReview: button(blocked),
      liveZip: button(fixed),
      sectionName: button(blocked),
      mark: button(blocked),
      duplicate: button(blocked || index < 0 || full),
      unmark: button(blocked || index < 0),
      capture: button(m.captureBlocked),
      captureAll: button(m.captureBlocked),
      paste: button(blocked || !m.phraseLabel),
      savePhrase: button(fixed || !m.phraseLabel),
      loadPhrase: button(fixed),
      prevSection: button(fixed || !m.sections.length),
      nextSection: button(fixed || !m.sections.length),
    },
  }
}

export function dialsFrozen(m: ChainState) {
  return !!m.review || m.loading || m.exporting || m.mode === 'loop' || m.mode === 'buffer' || m.mode === 'stopping'
}

export const mixButtons = { astraMute: 7, playerMute: 8, astraSolo: 9, playerSolo: 10 } as const
export function mixFrozen(m: ChainState) {
  return dialsFrozen(m) || m.mode === 'punch' || !!m.journal?.merge
}

export function chainPanel(m: ChainState) {
  const reviewing = !!m.review
  const t = transport({ ...m, reviewing }, 'chain')
  const { active, busy, fixed, blocked } = t
  const punching = m.mode === 'punch'
  const switchable = !fixed || (m.mode === 'loop' && !m.loading && m.compare)
  const incomplete = m.last > m.completeBars
  const selected = stepState(m.notes, m.step)
  const writable = !blocked && m.held.some((v) => v !== null)
  const captureBlocked = fixed || (m.take && (m.locked || incomplete))
  const frozen = dialsFrozen(m)
  const r = m.replies
  const off =
    (m.mode !== 'play' && m.mode !== 'record') ||
    m.loading ||
    m.locked ||
    m.take ||
    !!m.pending ||
    !!m.latched ||
    m.bar >= m.order.length
  const reply = (i: number) => button(off || !r?.names[i] || r.count >= 3, r?.answer === i + 1)
  const keys = {
    conduct: button(!r || !!r.evolution?.from || (off && !r.conductor), !!r?.conductor && !r?.evolution?.from),
    reply0: reply(0),
    reply1: reply(1),
    reply2: reply(2),
    loadReplies: button(off || !!r?.linked || !!r?.next || !!r?.answer),
    linkReplies: button(off || !!r?.linked || !!r?.next || !!r?.answer),
    clearReplies: button((m.mode !== 'play' && m.mode !== 'record') || m.loading),
    ...historyKeys(m),
    demo: button(fixed),
    example: button(fixed),
    open: button(fixed),
    score: button(fixed, m.dirty),
    pack: button(active || m.loading || reviewing, m.exporting),
    harmonica: button(fixed),
    jam: button(fixed),
    project: button(fixed),
    recover: button(fixed || !m.recoverable),
    play: t.play,
    stop: t.stop,
    record: t.record,
    jamKeys: button(t.record.disabled || m.locked || m.order.length < 2 || !!m.journal?.merge),
    replay: t.replay,
    buffer: button(fixed || !m.take || m.compare || m.takeRate !== 48000, m.mode === 'buffer'),
    save: t.save,
    clear: t.discard,
    sideA: button(reviewing ? !active || m.loading : !m.compare || !switchable, !m.sideB),
    sideB: button(reviewing ? !active || m.loading : (!m.compare && !m.demoB) || !switchable, m.sideB),
    keep: button(fixed || !m.compare),
    punch: button(fixed || !m.take || m.locked || m.compare || incomplete || (!m.nativeAudio && m.takeRate !== 48000), punching),
    promote: button(fixed || !m.take || m.locked || incomplete || !m.journal),
    takeScore: button(fixed || !m.take || m.locked || incomplete),
    reviewPlay: button(!reviewing, active),
    reject: button(!reviewing || busy || (!!m.journal && m.journal.activeState !== 'pending')),
    approve: button(
      !reviewing ||
        busy ||
        m.heard !== 3 ||
        m.take ||
        m.locked ||
        (!!m.journal && (m.journal.activeState !== 'pending' || !m.journal.recorded)),
    ),
    copy: button(blocked || m.patterns >= 64),
    vary: button(blocked),
    ...stepButtons(selected, blocked),
    undo: button(blocked || !m.undo),
    redo: button(blocked || !m.redo),
    reset: button(frozen || (punching && m.punchDone)),
    saw: button(blocked, m.wave === 'saw'),
    square: button(blocked, m.wave === 'square'),
    slower: button(blocked || m.bpm <= 40),
    faster: button(blocked || m.bpm >= 300),
    less: button(blocked || m.swing <= 50),
    more: button(blocked || m.swing >= 75),
    eco: button(fixed, m.eco),
    large: button(fixed, !m.small),
    small: button(fixed, m.small),
    timing: button(fixed || !m.hasTiming),
  }
  return { active, fixed, punching, incomplete, blocked, writable, captureBlocked, frozen, selected, keys }
}

// Expose the same key names to the native presentation layer and to the
// command gate. Include the current bank and chain pages only.
export function chainKeys(m: ChainState) {
  const p = chainPanel(m)
  const rail = rails(m.review ? { ...m, loading: true } : m)
  const keys = {
    ...p.keys,
    ...rail.keys,
    ...sections({
      ...m,
      bars: m.order.length,
      fixed: p.fixed,
      blocked: p.blocked,
      captureBlocked: p.captureBlocked,
    }).keys,
    ...automation({ ...m, fixed: p.fixed, writable: p.writable, listening: m.mode === 'loop' }),
  }
  const slots: Record<string, Button> = {}
  for (let i = 0; i < 4; i++) slots['page' + i] = rail.page(i)
  for (let i = 0; i < 16; i++) {
    const n = m.bankPage * 16 + i + 1,
      bar = m.chainPage * 16 + i + 1
    slots['pad' + n] = rail.pad(n)
    slots['bar' + bar] = rail.bar(bar)
    slots['step' + (i + 1)] = button(p.fixed, m.step === i + 1)
  }
  for (const s of m.sections)
    slots['span' + s.first] = button(p.fixed, s.first === m.first && s.last === m.last)
  return { keys, slots }
}
