import { confirmation, historyKeys, historyPress, type HistoryCommand } from './history-model.ts'
import type { Pin } from './song-history.ts'
import { chainKeys, dialsFrozen, type ChainState } from './chain-model.ts'
import {
  isStepKey,
  stepValue,
  voiceChange,
  type Gesture,
  type Step,
  type Wave,
  type VoiceChange,
} from './instrument.ts'

// Mirrors the arrangement Rust API. The host resolves the staged review
// and clipboard locally. A renderer cannot supply either packet on a press.
export type Edit =
  | { op: 'approve'; review: string }
  | { op: 'section'; first: number; last: number; name: string | null }
  | { op: 'move'; first: number; later: boolean }
  | { op: 'duplicate'; first: number }
  | { op: 'splice'; bar: number; insert: number | null }
  | { op: 'paste'; first: number; last: number; phrase: string }
  | { op: 'automate'; first: number; last: number; target: readonly (number | null)[]; curve: string }
  | { op: 'order'; order: readonly number[] }
  | { op: 'copy'; pattern: number }
  | { op: 'write'; pattern: number; step: number; value: Step }
  | { op: 'vary'; pattern: number; seed: number }
  | { op: 'setup'; bpm: number; swing: number; wave: Wave }

type Key = keyof ReturnType<typeof chainKeys>['keys']
type Cursor = Pick<ChainState, 'bar' | 'pattern' | 'step' | 'seed'>
type Selection = Pick<ChainState, 'first' | 'last'>
type EditPlan = {
  kind: 'edit'
  revision: string
  pin?: Pin
  action: Edit
  cursor: Cursor
  range?: Selection
  release?: true
  message?: string
}
export type Start = {
  kind: 'launch'
  mode: 'play' | 'record' | 'replay' | 'punch'
  frames: 256 | 512
  jamKeys?: true
  punch?: Selection & { lane: number }
}
type ChainCommand =
  | HistoryCommand
  | EditPlan
  | Start
  | {
      kind: 'set'
      values: Selection | Pick<ChainState, 'small'> | Pick<ChainState, 'latch'> | Pick<ChainState, 'lane'>
      message?: string
    }
  | { kind: 'confirm'; id: string; message: string }
  | { kind: 'promote'; first: number; last: number; pin: Pin }
  | { kind: 'review'; approve: boolean; revision: string; pin?: Pin & { proposal: string } }
  | { kind: 'key'; id: Key }
  | { kind: 'select'; target: 'step' | 'bar' | 'pad' | 'page' | 'span'; index: number }
  | { kind: 'cue'; mode: 0 | 1 | 2 | 3 | 4 | 5; pattern: number }
  | ({ kind: 'voice' } & VoiceChange)

export function chainGesture(m: ChainState, gesture: Gesture): ChainCommand | undefined {
  const { index } = gesture
  if (dialsFrozen(m) || (m.mode === 'punch' && (index !== m.lane || m.punchDone))) return
  const change = voiceChange(gesture, m.values[index], m.held[index] !== null)
  return change && { kind: 'voice', ...change }
}

const two = (n: number) => String(n).padStart(2, '0')
export function chainPress(m: ChainState, id: string): ChainCommand | undefined {
  const { keys, slots } = chainKeys(m)
  if (Object.hasOwn(slots, id)) {
    if (slots[id].disabled) return
    for (const target of ['pad', 'page', 'bar', 'step', 'span'] as const) {
      if (!id.startsWith(target)) continue
      const index = Number(id.slice(target.length))
      if (target === 'pad' && m.mode) return { kind: 'cue', mode: m.latch ? 2 : 1, pattern: index }
      return { kind: 'select', target, index }
    }
    return
  }
  if (!Object.hasOwn(keys, id) || keys[id as Key].disabled) return
  if (Object.hasOwn(historyKeys(m), id)) {
    const j = m.journal
    if (j && id === 'restoreVersion' && m.confirm !== confirmation(j))
      return {
        kind: 'confirm',
        id: confirmation(j),
        message: 'Press Restore again to create a new version. Any current takes will stay in History.',
      }
    return historyPress(m, id)
  }
  const { bar, step, pattern, seed, first, last, revision, journal } = m
  // Confirmation is bound to this exact operation. Saving one side of a
  // punch leaves the other side protected until it too has been saved.
  if (m.confirm !== id) {
    if (id === 'keep')
      return {
        kind: 'confirm',
        id,
        message:
          'Keep ' + (m.sideB ? 'B' : 'A') + ' and discard the other take from memory? Press Keep again.',
      }
    if (id === 'clear')
      return {
        kind: 'confirm',
        id,
        message: m.compare
          ? 'Clear A+B from the transport? Both stay in History. Press Clear A+B to confirm.'
          : 'Clear A from the transport? It stays in History. Press Clear A to confirm.',
      }
    if (
      journal?.unsaved &&
      ['recover', 'agent', 'harmonica', 'jam', 'open', 'demo', 'example', 'song'].includes(id)
    )
      return {
        kind: 'confirm',
        id,
        message: 'History changes have no file copy. Save History or press again to replace this session.',
      }
    if (m.dirty || m.unsaved || m.alternateUnsaved) {
      switch (id) {
        case 'recover':
          return { kind: 'confirm', id, message: 'Press Recover again to replace the current session.' }
        case 'agent':
          return {
            kind: 'confirm',
            id,
            message: 'Press Plan 01 again to replace this session with the example.',
          }
        case 'harmonica':
        case 'jam':
        case 'open':
        case 'demo':
        case 'example':
        case 'song':
          return {
            kind: 'confirm',
            id,
            message: 'Unsaved changes. Press again to replace the current session.',
          }
      }
    }
  }
  const plan = (
    action: Edit,
    cursor: Partial<Cursor> = {},
    extras: Pick<EditPlan, 'message' | 'range' | 'release'> = {},
  ): EditPlan => ({
    kind: 'edit',
    revision,
    ...(journal ? { pin: { head: journal.head, tip: journal.tip } } : {}),
    action,
    cursor: { bar, step, pattern, seed, ...cursor },
    ...extras,
  })
  if (isStepKey(id)) {
    const value = stepValue(m.notes, step, id, false)
    if (!value) return
    return plan(
      { op: 'write', pattern, step, value },
      {},
      { message: 'Pattern ' + two(pattern) + ' updated on every repeat.' },
    )
  }
  switch (id) {
    case 'promote':
      return journal
        ? { kind: 'promote', first, last, pin: { head: journal.head, tip: journal.tip } }
        : undefined
    case 'jamKeys':
      return { kind: 'launch', mode: 'record', frames: m.small ? 256 : 512, jamKeys: true }
    case 'play':
    case 'record':
    case 'replay':
    case 'punch':
      return {
        kind: 'launch',
        mode: id,
        frames: m.small ? 256 : 512,
        ...(id === 'punch' ? { punch: { first, last, lane: m.lane } } : {}),
      }
    case 'approve':
    case 'reject':
      return {
        kind: 'review',
        approve: id === 'approve',
        revision,
        ...(journal ? { pin: { head: journal.head, tip: journal.tip, proposal: journal.active } } : {}),
      }
    case 'small':
    case 'large':
      return { kind: 'set', values: { small: id === 'small' } }
    case 'fill':
    case 'latch':
      return { kind: 'set', values: { latch: id === 'latch' }, message: '' }
    case 'lane':
      return { kind: 'set', values: { lane: (m.lane + 1) % 5 } }
    case 'inPoint':
      return {
        kind: 'set',
        values: { first: bar, last: Math.max(bar, last) },
        message: 'Select the last bar and press Out.',
      }
    case 'outPoint':
      return {
        kind: 'set',
        values: { last: bar, first: Math.min(first, bar) },
        message: 'Listen or export this range. Ramp writes held knobs across it.',
      }
    case 'all':
      return {
        kind: 'set',
        values: { first: 1, last: m.order.length },
        message: 'Full arrangement selected.',
      }
    case 'conduct':
      return { kind: 'cue', mode: m.replies?.conductor ? 4 : 5, pattern: 0 }
    case 'cancel':
    case 'return':
      return { kind: 'cue', mode: id === 'cancel' ? 0 : 3, pattern: 0 }
    case 'assign': {
      if (pattern === m.order[bar - 1]) return { kind: 'key', id }
      const order = [...m.order]
      order[bar - 1] = pattern
      return plan({ op: 'order', order }, { step: 1 })
    }
    case 'solo':
      return plan({ op: 'order', order: [pattern] }, { bar: 1, step: 1 })
    case 'double':
      return plan({ op: 'order', order: [...m.order, ...m.order] }, { step: 1, pattern: m.order[bar - 1] })
    case 'insert':
      return plan(
        { op: 'splice', bar, insert: pattern },
        { bar: bar + 1, step: 1 },
        { range: { first: first + Number(bar < first), last: last + Number(bar <= last) } },
      )
    case 'remove': {
      const at = Math.min(bar, m.order.length - 1)
      const start = Math.min(first - Number(bar < first), m.order.length - 1)
      return plan(
        { op: 'splice', bar, insert: null },
        { bar: at, pattern: m.order[at < bar ? at - 1 : at], step: 1 },
        { range: { first: start, last: Math.max(start, last - Number(bar <= last)) } },
      )
    }
    case 'mark':
    case 'unmark': {
      const name = id === 'mark' ? m.sectionName : null
      return plan(
        { op: 'section', first, last, name },
        {},
        {
          message: name
            ? name + ' marked on bars ' + two(first) + '–' + two(last) + '.'
            : 'Label removed. Music unchanged.',
        },
      )
    }
    case 'earlier':
    case 'later': {
      const later = id === 'later'
      const i = m.sections.findIndex((s) => s.first === first && s.last === last)
      const other = m.sections[i + (later ? 1 : -1)]
      const start = later ? other.last - (last - first) : other.first
      return plan(
        { op: 'move', first, later },
        { bar: start, step: 1, pattern: m.order[first - 1] },
        {
          range: { first: start, last: start + last - first },
          message: m.sections[i].name + ' moved with all five lanes.',
        },
      )
    }
    case 'duplicate':
      return plan(
        { op: 'duplicate', first },
        { bar: last + 1, pattern: m.order[first - 1], step: 1 },
        {
          range: { first: last + 1, last: last + (last - first + 1) },
          message: 'Copied the section with its automation. Patterns still share the same bank.',
        },
      )
    case 'write':
    case 'ramp': {
      const a = id === 'write' ? bar : first,
        b = id === 'write' ? bar : last
      return plan(
        { op: 'automate', first: a, last: b, target: m.held, curve: m.curve },
        {},
        {
          release: true,
          message:
            a === b
              ? 'Wrote held controls at bar ' + bar + '.'
              : 'Ramped held controls from bar ' + a + ' to ' + b + '.',
        },
      )
    }
    case 'copy':
      return plan(
        { op: 'copy', pattern },
        { pattern: m.patterns + 1 },
        {
          message: 'Copied pattern ' + two(pattern) + '. Edit this slot, then Assign or Insert it.',
        },
      )
    case 'vary':
      return plan(
        { op: 'vary', pattern, seed },
        { seed: seed + 1 },
        {
          message:
            'Pattern ' + two(pattern) + ' varied with seed ' + seed + '. Undo restores the previous notes.',
        },
      )
    case 'saw':
    case 'square':
    case 'slower':
    case 'faster':
    case 'less':
    case 'more':
      return plan({
        op: 'setup',
        bpm: m.bpm + Number(id === 'faster') - Number(id === 'slower'),
        swing: m.swing + Number(id === 'more') - Number(id === 'less'),
        wave: id === 'saw' || id === 'square' ? id : m.wave,
      })
    default:
      return { kind: 'key', id: id as Key }
  }
}
