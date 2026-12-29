// Private editor instance. Only Rust reads or serializes the portable journal.
import type { Edit } from './chain-commands.ts'
import type { PersonalityDraft } from './personality.ts'

export const bundleFormat = 'acid-pal/song-bundle/1'
export const bundleLimit = 64 * 1024 * 1024
export type Answer = {
  id: string
  name: string
  first: number
  bars: import('./instrument.ts').Step[][]
  packet: number[]
}
export type SavedFigure = { bar: number; packet: number[] }
export type Version = {
  seed?: SavedFigure | null
  rate?: number
  moment?: { first: number; last: number }
  parent?: string
  restored?: string
  accepted?: string
  id: string
  title: string
  actor: string
  revision: string
  marks: string[]
  bars: number
  bpm: number
  takes: number
}
export type Audition = {
  format: 'evolution-mono-f32le/1' | 'evolution-window-f32le/1'
  first: number
  last: number
  rate: number
  frames: number
  edge_frames: number
  crossfade_ms: number
  a: string
  b: string
}
export type Proposal = {
  scenes?: Array<{ first: number; last: number; role: string }>
  id: string
  base: string
  state: 'pending' | 'stale' | 'accepted' | 'rejected'
  operation: string
  agent: string
  note: string
  seed: number | null
  reviewer: string
  render: Audition | null
}
export type Impact = {
  route?: readonly string[]
  names?: string[]
  sources?: Array<{ proposal: string; first: number }>
  scenes?: Array<{ first: number; last: number; role: string }>
  first: number
  last: number
  affected: number[]
  uses: number[]
  pattern: number | null
  destination: number | null
  scope: 'shared' | 'local' | null
  steps: number[]
  phrase?: Array<{ bar: number; from: number; to: number; steps: number[] }>
}
export type Passage = {
  base: string
  candidate: string
  first: number
  last: number
  common: number
  global: string[]
  changes: Array<{ bar: number; detail: string[] }>
}
export type Comparison = {
  impact: Impact | null
  packet: string
  base: string
  candidate: string
  first: number
  last: number
  before: string
  after: string
  lanes: string[]
  render: Audition | null
}
export type Pin = { head: string; tip: string }
type Winner = { version: string; bar: number; wins: number; losses: number; decision: string }
export type Summary = Pin & {
  project: string; versions: Version[]; proposals: Proposal[]
  picks: { a: string; b: string; preferred: string }[]
  favourite: Winner | null
  motifs: Winner[]
}
type Change =
  | { kind: 'edit'; edit: Edit }
  | { kind: 'checkpoint'; name: string }
  | { kind: 'preference'; a: string; b: string; preferred: string | null; tip: string }
  | { kind: 'promote'; first: number; last: number }
  | { kind: 'capture'; document: string }
  | { kind: 'moment'; first: number; last: number; document: string | null }
  | { kind: 'restore'; target: string }
  | { kind: 'stage'; packet: string }
  | { kind: 'accept' | 'reject'; proposal: string }
  | { kind: 'audition'; proposal: string; render: Audition }

type Api = {
  memory: WebAssembly.Memory
  history_input(size: number): number
  history_run(op: number): boolean
  history_output(): number
  history_length(): number
}
const encode = (text: string) => new TextEncoder().encode(text)
const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)

function port(module: WebAssembly.Module) {
  const api = new WebAssembly.Instance(module).exports as unknown as Api
  return (op: number, bytes: Uint8Array) => {
    const ptr = api.history_input(bytes.length)
    if (!ptr) throw Error('A portable history can hold up to 64 MiB.')
    new Uint8Array(api.memory.buffer, ptr, bytes.length).set(bytes)
    const ok = api.history_run(op)
    const result = new Uint8Array(api.memory.buffer, api.history_output(), api.history_length()).slice()
    if (!ok) throw Error(decode(result))
    return result
  }
}

// Called on the loop worker before transferring the actual mono playback buffer.
export function fingerprint(module: WebAssembly.Module, pcm: Float32Array) {
  return decode(port(module)(7, new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)))
}

export function songHistory(module: WebAssembly.Module, input: Uint8Array, bundle = false, actor = 'studio') {
  const run = port(module)
  const json = (op: number, bytes: Uint8Array) => JSON.parse(decode(run(op, bytes)))
  const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(16)))
  let state: Summary = bundle
    ? json(2, input)
    : json(1, encode(JSON.stringify({ nonce: nonce(), document: decode(input) })))
  let savedTip = state.tip
  return {
    get state() {
      return state
    },
    // A score or a current-project export omits plans, marks and older takes.
    get unsaved() {
      return (
        state.tip !== savedTip &&
        (state.proposals.length > 0 || state.versions.some((v) => v.marks.length || v.takes))
      )
    },
    markSaved() {
      savedTip = state.tip
    },
    markRecovered() {
      savedTip = ''
    },
    bundle: () => run(3, new Uint8Array()),
    change(pin: Pin, ...actions: Change[]) {
      const changes = actions.map((action) =>
        action.kind === 'stage' ? { packet: action.packet } : { action },
      )
      state = json(
        4,
        encode(
          JSON.stringify({
            expected: pin.head,
            tip: pin.tip,
            actor,
            operation: nonce()
              .map((n) => n.toString(16).padStart(2, '0'))
              .join(''),
            changes,
          }),
        ),
      )
      return state
    },
    personality: (draft: PersonalityDraft) => run(12, encode(JSON.stringify(draft))),
    previewMerge: (pin: Pin, first: number, last: number, sources: Array<{proposal: string; first: number}>):
      {packet: string; base: string; candidate: string} =>
      json(11, encode(JSON.stringify({ head: pin.head, tip: pin.tip, first, last, sources }))),
    answers: (bytes: Uint8Array = new Uint8Array()): Answer[] => json(10, bytes),
    pending: (bytes: Uint8Array) => decode(run(8, bytes)),
    passage: (a: string, b: string, range: [number, number] | null): Passage =>
      json(9, encode(JSON.stringify([a, b, range]))),
    pair: (id: string): Comparison => json(5, encode(id)),
    version: (id = state.head): { score: string; chain: string | null } => json(6, encode(id)),
  }
}

export type SongHistory = ReturnType<typeof songHistory>
