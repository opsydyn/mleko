// Renderer-independent musical controls. All step and bar numbers here are
// one-based. Only the session adapter translates the native pad identifiers.
import { channels } from './channels.ts'

export type Note = Readonly<{ pitch: number; gate: number; accent: boolean; slide: boolean }>
export type Step = 'tie' | 'rest' | { readonly note: Note }
export type Wave = 'saw' | 'square'
export type Gesture = { _tag: 'Hold'; index: number } | { _tag: 'Turn'; index: number; value: number }
export type VoiceChange = { index: number; value: number | null }

export function voiceChange(gesture: Gesture, current: number, held: boolean): VoiceChange | undefined {
  const { index } = gesture
  const channel = channels[index]
  if (!Number.isInteger(index) || !channel) return
  if (gesture._tag === 'Turn' && !Number.isFinite(gesture.value)) return
  const value = gesture._tag === 'Turn' ? gesture.value : held ? null : current
  if (value !== null && (!Number.isFinite(value) || value < channel.min || value > channel.max)) return
  return { index, value }
}

export type Button = { disabled: boolean; on: boolean }
export const button = (disabled = false, on = false): Button => ({ disabled: !!disabled, on: !!on })

export type Transport = {
  mode: '' | 'play' | 'record' | 'replay' | 'stopping' | 'loop' | 'buffer' | 'punch'
  loading: boolean
  exporting: boolean
  reviewing: boolean
  locked: boolean
  take: boolean
  unsaved: boolean
}
export function transport(m: Transport, host: 'session' | 'chain') {
  const active = !!m.mode
  const busy = active || m.loading || m.exporting
  const fixed = busy || m.reviewing
  const blocked = fixed || m.locked || m.take
  // Chain keeps both sides of a punch. The session can replace a saved take.
  return {
    active,
    busy,
    fixed,
    blocked,
    play: button(fixed, m.mode === 'play'),
    stop: button(host === 'chain' && !busy, m.mode === 'stopping'),
    record: button(fixed || (host === 'chain' ? m.take : m.unsaved), m.mode === 'record'),
    replay: button(fixed || !m.take, m.mode === 'replay'),
    save: button(fixed || !m.take, m.unsaved),
    discard: button(fixed || !m.take),
  }
}

export const stepKeys = ['lower', 'raise', 'shorter', 'longer', 'accent', 'slide', 'tie', 'rest'] as const
export type StepKey = (typeof stepKeys)[number]
export function isStepKey(id: string): id is StepKey {
  return stepKeys.some((k) => k === id)
}
export function stepState(notes: readonly Step[], step: number) {
  const current = notes[step - 1]
  const note = typeof current === 'string' ? undefined : current?.note
  return {
    note: !!note,
    pitch: note?.pitch ?? 0,
    gate: note?.gate ?? 0,
    accent: !!note?.accent,
    slide: !!note?.slide,
    tie: current === 'tie',
    canTie: step > 1 && notes[step - 2] !== 'rest' && current !== 'tie',
  }
}
export function stepButtons(m: ReturnType<typeof stepState>, blocked: boolean) {
  const disabled = blocked || !m.note
  return {
    lower: button(disabled || m.pitch <= 12),
    raise: button(disabled || m.pitch >= 96),
    shorter: button(disabled || m.gate <= 1),
    longer: button(disabled || m.gate >= 11),
    accent: button(disabled, m.accent),
    slide: button(disabled, m.slide),
    tie: button(blocked || !m.canTie, m.tie),
    rest: button(blocked),
  }
}
// Rust validates the resulting phrase across repeats and the loop seam.
export function stepValue(
  notes: readonly Step[],
  step: number,
  id: StepKey,
  blocked: boolean,
): Step | undefined {
  if (!Number.isInteger(step) || step < 1 || step > notes.length) return
  if (stepButtons(stepState(notes, step), blocked)[id].disabled) return
  const current = notes[step - 1]
  if (id === 'tie') return 'tie'
  if (typeof current === 'string') {
    const prior = notes
      .slice(0, step - 1)
      .reverse()
      .find((s) => typeof s !== 'string')
    return { note: { pitch: prior?.note.pitch ?? 36, gate: 7, accent: false, slide: false } }
  }
  if (id === 'rest') return 'rest'
  const note = { ...current.note }
  switch (id) {
    case 'raise':
      note.pitch++
      break
    case 'lower':
      note.pitch--
      break
    case 'longer':
      note.gate++
      break
    case 'shorter':
      note.gate--
      break
    case 'accent':
    case 'slide':
      note[id] = !note[id]
      break
  }
  return { note }
}
