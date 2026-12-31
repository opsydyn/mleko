// One WebAssembly instance for each of the editor, audio processor and export worker.
export const defaultMix = [520, 0.74, 0.58, 215, 0.78, 1, 1, 0, 0, 0, 0] as const
export const packetSize = 90
type Api = {
  memory: WebAssembly.Memory
  chain_input(size: number): number
  chain_load(kind: number): boolean
  chain_read(kind: number): boolean
  chain_clip(first: number, last: number): boolean
  chain_phrase(first: number, last: number, lane: number): boolean
  chain_take_score(first: number, last: number): boolean
  chain_punch(rate: number, first: number, last: number, lane: number): number
  chain_out(): number
  chain_len(): number
  chain_start(rate: number, record: boolean): number
  chain_window(first: number, last: number): number
  chain_stat(key: number): number
  chain_snapshot(): number
  chain_mix(index: number, value: number): boolean
  chain_targets(): number
  chain_process(frames: number, dirty: number): boolean
  chain_answer_buffer(): number
  chain_answer(slot: number, len: number): boolean
  chain_remember_set(count: number): boolean
  chain_remember(source: number): boolean
  chain_midi_mode(mode: number): boolean
  chain_midi(frame: number, status: number, pitch: number, velocity: number): boolean
  chain_cue(mode: number, pattern: number): boolean
  chain_control(index: number, value: number): boolean
  chain_stop(): void
  chain_render(n: number): number
}
export type Info = {
  revision: string
  order: number[]
  starts: number[]
  values: number[]
  points: number[][]
  sections: { first: number; last: number; name: string }[]
  stop: number | null
  wave: 'saw' | 'square'
  frames: number
  rate: number
  moves: number | null
  monitor: number | null
}
export function engine(module: WebAssembly.Module) {
  const api = new WebAssembly.Instance(module).exports as unknown as Api
  const out = () => new Uint8Array(api.memory.buffer, api.chain_out(), api.chain_len()).slice()
  const text = (data: Uint8Array) => new TextDecoder().decode(data)
  // AudioWorkletGlobalScope can lack TextEncoder and TextDecoder. The
  // constructor receives bytes, and the finished take is handed back as bytes.
  const input = (bytes: Uint8Array, kind: number) => {
    const ptr = api.chain_input(bytes.length)
    if (!ptr) throw Error('Choose a score up to 1 MiB or a take up to 8 MiB.')
    new Uint8Array(api.memory.buffer, ptr, bytes.length).set(bytes)
    if (!api.chain_load(kind)) throw Error(typeof TextDecoder === 'undefined' ? 'Invalid score' : text(out()))
  }
  const read = (kind: number) => {
    if (!api.chain_read(kind))
      throw Error(typeof TextDecoder === 'undefined' ? 'Recording unavailable' : text(out()))
    return out()
  }
  const stat = api.chain_stat
  let decode = statusDecoder()
  let view: Float64Array | undefined
  const snapshot = () => {
    const ptr = api.chain_snapshot()
    if (!view?.byteLength) view = new Float64Array(api.memory.buffer, ptr, packetSize)
    return view
  }
  const start = (rate: number, record: boolean) => {
    decode = statusDecoder()
    const ptr = api.chain_start(rate, record)
    if (!ptr) throw Error('Could not start the Rust sequencer.')
    return new Float32Array(api.memory.buffer, ptr, 1024)
  }
  return {
    input,
    start,
    window: (first: number, last: number) => {
      const ptr = api.chain_window(first, last)
      if (!ptr) throw Error(text(out()))
      return new Float32Array(api.memory.buffer, ptr, 1024)
    },
    punch: (rate: number, first: number, last: number, lane: number) => {
      const ptr = api.chain_punch(rate, first, last, lane)
      if (!ptr) throw Error(typeof TextDecoder === 'undefined' ? 'Cannot arm this range' : text(out()))
      return new Float32Array(api.memory.buffer, ptr, 1024)
    },
    takeScore: (first: number, last: number) => {
      if (!api.chain_take_score(first, last)) throw Error(text(out()))
      return out()
    },
    stat,
    answerBuffer: () => new Uint16Array(api.memory.buffer, api.chain_answer_buffer(), 128),
    answer: api.chain_answer,
    remember: api.chain_remember,
    rememberSet: api.chain_remember_set,
    midiMode: api.chain_midi_mode,
    midiEvent: api.chain_midi,
    cue: api.chain_cue,
    control: api.chain_control,
    mix: api.chain_mix,
    targets: () => new Float64Array(api.memory.buffer, api.chain_targets(), 16),
    process: api.chain_process,
    render: api.chain_render,
    stop: api.chain_stop,
    edit: (revision: string, edit: object) =>
      input(new TextEncoder().encode(JSON.stringify([revision, edit])), 2),
    score: () => read(0),
    phrase: (first: number, last: number, lane = 5) => {
      if (!api.chain_phrase(first, last, lane)) throw Error(text(out()))
      return out()
    },
    review: (bytes: Uint8Array) => {
      input(bytes, 4)
      return out()
    },
    readPhrase: (bytes: Uint8Array) => {
      input(bytes, 3)
      return out()
    },
    clip: (first: number, last: number) => {
      if (!api.chain_clip(first, last)) throw Error(text(out()))
      return out()
    },
    info: (): Info => JSON.parse(text(read(1))),
    midi: () => read(2),
    take: () => read(4),
    snapshot,
    status: () => decode(snapshot()),
  }
}

// The browser returns the same fixed buffer after every poll. Decode it on
// the UI side and publish a generated row just once per bar.
export function statusDecoder() {
  let postedBar = 0
  const evolution = (packet: Float64Array) => {
    const from = packet[24], source = packet[27]
    if (!from && !source) return {}
    const current = { from, target: packet[25], reason: packet[26], source, blend: packet[28], fill: !!packet[29] }
    if (source !== 1 || postedBar === packet[5]) return { evolution: current }
    postedBar = packet[5]
    return { evolution: current, generated: Array.from({ length: 16 }, (_, i) => packet[32 + i]) }
  }
  return (packet: Float64Array) => ({
    values: Array.from(packet.subarray(0, 5)),
    mix: Array.from(packet.subarray(64, 75)),
    peak: packet[15],
    bar: packet[5],
    step: packet[6],
    pattern: packet[7],
    latched: packet[8],
    pending: packet[9],
    answer: packet[18],
    offset: packet[19],
    nextAnswer: packet[20],
    answerBar: packet[21],
    waiting: packet[22],
    conductor: packet[23],
    midi: {
      direct: !!packet[56], key: packet[57], space: !!packet[75], saved: packet[76],
      shared: packet[30], sharedReply: packet[31],
      memory: !!packet[77], motif: packet[78], votes: packet[79], recall: packet[80], returns: packet[81],
      develop: !!packet[82], kind: packet[83], variations: packet[84], imported: !!packet[85],
      setSize: packet[86], slot: packet[87], part: packet[88], partner: packet[89],
      armed: !!packet[48], notes: packet[49], role: packet[50], bars: packet[51],
      pulse: packet[52], accent: packet[53], legato: packet[54], dropped: packet[55],
    },
    ...evolution(packet),
    moves: packet[10],
    done: !!packet[11],
    frames: packet[12],
    frame: packet[13],
    overflow: !!packet[14],
  })
}
export type Status = ReturnType<ReturnType<typeof engine>['status']>
