// Only the bundled WebKit window has these handlers. Keep the same controls,
// status decoder and complete-take path as the standalone AudioWorklet.
import type { Playback, Punch, Readout, Timing } from './chain-audio.ts'
import { packetSize, statusDecoder } from './chain-engine.ts'
import type { SavedFigure } from './song-history.ts'

type Bridge = { postMessage: (data: string) => Promise<string> }
export function bridge(name: 'acidJam' | 'acidFiles') {
  const host = globalThis as { webkit?: { messageHandlers?: Record<string, Bridge> } }
  const handler = host.webkit?.messageHandlers?.[name]
  if (handler) return async <T = void>(request: object): Promise<T> => {
    const reply = await handler.postMessage(JSON.stringify(request))
    return JSON.parse(reply)
  }
}
type Read = {
  packet: number[]
  acks: { pending: number; ok: boolean; bar: number; answer: boolean }[]
  misses: number
  take?: string
  timing?: {
    blocks: number
    min_block_frames: number
    max_block_frames: number
    reported_xruns: number
  }
}
let serial = 0

export function nativePerform(
  send: NonNullable<ReturnType<typeof bridge>>,
  bytes: Uint8Array,
  mode: Playback,
  held: readonly (number | null)[],
  requested: number,
  onRead: (data: Readout) => void,
  onCue: (pending: number, ok: boolean, bar: number, answer: boolean) => void,
  fail: (message: string) => void,
  punch?: Punch,
  eco = false,
  mix?: readonly number[],
) {
  const id = ++serial
  const decode = statusDecoder()
  let closed = false, reads = 0, armedAt = Infinity
  let timer = 0, watchdog = 0
  function close() {
    if (closed) return
    closed = true
    window.clearTimeout(timer)
    window.clearTimeout(watchdog)
    void send({ kind: 'close', id }).catch(() => {})
  }
  function fault(error: unknown) {
    if (closed) return
    close()
    fail(error instanceof Error ? error.message : String(error))
  }
  function post(kind: string, data?: object) {
    if (!closed) void send({ kind, id, ...data }).catch(fault)
  }
  const timeout = () => fault('The native audio engine stopped responding.')
  async function run() {
    const document = new TextDecoder().decode(bytes)
    const { rate } = await send<{ rate: number }>({ kind: 'start', id, document, mode, held, mix, punch, requested })
    if (!Number.isFinite(rate) || rate <= 0) throw Error('Invalid Core Audio sample rate.')
    async function read() {
      const result = await send<Read>({ kind: 'read', id })
      if (closed) return
      window.clearTimeout(watchdog)
      if (result.packet.length !== packetSize) throw Error('Incompatible native audio snapshot.')
      const packet = Float64Array.from(result.packet)
      const status = decode(packet)
      reads++
      for (const ack of result.acks) onCue(ack.pending, ack.ok, ack.bar, ack.answer)
      let timing: Timing | undefined
      if (status.done) {
        if (!result.timing) throw Error('Incomplete Core Audio timing report.')
        timing = {
          ...result.timing, engine: 'coreaudio', mode, requested_frames: requested,
          sample_rate: rate, rendered_frames: status.frame,
          base_latency_seconds: null, output_latency_seconds: null,
          underruns_before_start: 0, underruns_at_finish: result.misses,
          underruns_during_pass: result.misses, status_reads: reads, eco,
        }
        close()
      }
      onRead({
        ...status, rate, size: packet[58], misses: result.misses, ...(timing ? { timing } : {}),
        ...(mode === 'punch' ? { written: packet[16], complete: !!packet[17] } : {}),
        ...(result.take ? { take: new TextEncoder().encode(result.take) } : {}),
      })
      if (!closed) {
        watchdog = window.setTimeout(timeout, 12000)
        timer = window.setTimeout(() => void read().catch(fault), eco ? 125 : 60)
      }
    }
    if (!closed) await read()
  }
  watchdog = window.setTimeout(timeout, 12000)
  void run().catch(fault)
  return {
    close,
    stop() { post('stop') },
    set(index: number, value: number | null) { post('set', { index, value }) },
    mix(index: number, value: number | null) { post('mix', { index, value }) },
    cue(mode: number, pattern = 0) { post('cue', { mode, pattern }) },
    answer(slot: number, packet: number[]) { post('answer', { slot, packet }) },
    midiMode(mode: number, figures?: SavedFigure[]) {
      armedAt = mode ? performance.now() : Infinity
      post('midiMode', { mode, figures })
    },
    midi(status: number, pitch: number, velocity: number, stamp: number) {
      if (Number.isFinite(stamp) && stamp >= armedAt)
        post('midi', { status, pitch, velocity, age_ms: Math.max(0, performance.now() - stamp) })
    },
  }
}
