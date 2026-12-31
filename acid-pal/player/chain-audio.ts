import { bridge, nativePerform } from './chain-native.ts'
import { observePlayback } from './chain-timing.ts'
import type { Audition } from './song-history.ts'
import { packetSize, statusDecoder, type Info, type Status } from './chain-engine.ts'

declare const __CHAIN_WORKLET__: string
declare const __CHAIN_WORKER__: string
export type Playback = 'play' | 'record' | 'replay' | 'punch'
export type Punch = { first: number; last: number; lane: number }
export type Timing = {
  engine?: 'coreaudio'
  mode: Playback | 'loop' | 'buffer'
  preparation_ms?: number
  graph_quantum?: number | null
  context_frames?: number
  requested_frames: number
  output_hint_frames?: number
  sample_rate: number
  base_latency_seconds: number | null
  output_latency_seconds: number | null
  blocks: number | null
  min_block_frames: number | null
  max_block_frames: number | null
  rendered_frames: number
  underruns_before_start: number | null
  underruns_at_finish: number | null
  underruns_during_pass: number | null
  underrun_seconds?: number | null
  first_xrun_observed_ms?: number | null
  last_xrun_observed_ms?: number | null
  max_status_gap_ms?: number
  context_frame_jumps?: number | null
  context_skipped_frames?: number | null
  context_repeated_frames?: number | null
  merged_controls?: number
  status_reads?: number
  reduced_refresh_reads?: number
  eco?: boolean
}
export type Readout = Status & {
  rate?: number
  peak: number
  size: number
  take?: Uint8Array
  complete?: boolean
  written?: number
  misses: number | null
  timing?: Timing
}
type Audio = AudioContext & { playbackStats?: { underrunEvents?: number } }

function playbackContext(requested: number, eco: boolean) {
  // Device latency and the AudioWorklet block size are independent hints.
  // Eco can queue two small render blocks while retaining 256-frame control updates.
  const outputHint = eco ? 512 : requested
  const options = { sampleRate: 48000, latencyHint: outputHint / 48000 }
  const sized = { ...options, renderSizeHint: requested }
  let audio: Audio
  try {
    audio = new AudioContext(sized)
  } catch (error) {
    if (!(error instanceof TypeError) && !(error instanceof DOMException && error.name === 'NotSupportedError'))
      throw error
    audio = new AudioContext(options)
  }
  return { audio, outputHint }
}

export function perform(
  module: WebAssembly.Module,
  bytes: Uint8Array,
  mode: Playback,
  held: readonly (number | null)[],
  small: boolean,
  onRead: (data: Readout) => void,
  onCue: (pending: number, ok: boolean, bar: number, answer: boolean) => void,
  fail: (message: string) => void,
  punch?: Punch,
  eco = false,
  mix?: readonly number[],
) {
  const requested = small ? 256 : 512
  const native = bridge('acidJam')
  if (native) return nativePerform(native, bytes, mode, held, requested, onRead, onCue, fail, punch, eco, mix)
  const { audio, outputHint } = playbackContext(requested, eco)
  let monitor: ReturnType<typeof observePlayback>
  let reads = 0
  // Chromium rejects blob:null worklet modules when the standalone HTML
  // is opened from disk. Keep the bundled module local on either origin.
  const fromFile = location.protocol === 'file:'
  const url = fromFile
    ? 'data:text/javascript;charset=utf-8,' + encodeURIComponent(__CHAIN_WORKLET__)
    : URL.createObjectURL(new Blob([__CHAIN_WORKLET__], { type: 'text/javascript' }))
  let node: AudioWorkletNode | undefined
  let closed = false,
    timer = 0,
    watchdog = 0
  let packet = new Float64Array(packetSize)
  const decode = statusDecoder()
  const read = () => {
    if (!closed && packet.byteLength) node?.port.postMessage(packet, [packet.buffer])
  }
  let armedAt = Infinity
  let lastMidiFrame = 0
  const post = (data: unknown) => node?.port.postMessage(data)
  const close = () => {
    if (closed) return
    closed = true
    window.clearTimeout(timer)
    window.clearTimeout(watchdog)
    post('close')
    // Keep the final 5 ms fade in the device queue.
    window.setTimeout(
      () => {
        node?.disconnect()
        if (audio.state !== 'closed') void audio.close()
      },
      70 + 1000 * (audio.outputLatency || 0),
    )
  }
  const fault = () => {
    if (closed) return
    close()
    fail('Audio unavailable. Use a current browser with AudioWorklet at 48 kHz.')
  }
  watchdog = window.setTimeout(fault, 12000)
  void (async () => {
    try {
      await Promise.all([audio.resume(), audio.audioWorklet.addModule(url)])
      if (closed) return
      node = new AudioWorkletNode(audio, 'acid-pal-chain', {
        numberOfInputs: 0,
        outputChannelCount: [1],
        processorOptions: { module, bytes, mode, held, punch, mix },
      })
      node.onprocessorerror = fault
      node.port.onmessage = ({ data }) => {
        if (closed) return
        if (data === 'ready') {
          window.clearTimeout(watchdog)
          node!.connect(audio.destination)
          // The constructor can run before the graph is connected. Leave
          // the transport at frame zero until the output path is ready.
          monitor = observePlayback(audio.playbackStats, performance.now())
          post('start')
          read()
        } else if (data.ack) {
          onCue(data.pending, !!data.ok, data.bar, !!data.answer)
        } else {
          if (data instanceof Float64Array) {
            packet = data as Float64Array<ArrayBuffer>
            data = {
              ...decode(packet),
              ...(mode === 'punch' ? { written: packet[16], complete: !!packet[17] } : {}),
              size: packet[58], blocks: packet[59], frameJumps: packet[60] < 0 ? null : packet[60],
              minSize: packet[61], maxSize: packet[62], merged: packet[63],
            }
          }
          reads++
          const current = audio.playbackStats?.underrunEvents ?? null
          const misses = monitor.read(audio.playbackStats, performance.now())
          let timing: Timing | undefined
          if (data.done) {
            timing = {
              mode,
              requested_frames: requested,
              output_hint_frames: outputHint,
              sample_rate: audio.sampleRate,
              base_latency_seconds: audio.baseLatency ?? null,
              output_latency_seconds: audio.outputLatency ?? null,
              blocks: data.blocks,
              min_block_frames: data.minSize,
              max_block_frames: data.maxSize,
              rendered_frames: data.frame,
              ...monitor.summary(),
              context_frame_jumps: data.frameJumps,
              context_skipped_frames: data.skippedFrames,
              context_repeated_frames: data.repeatedFrames,
              underruns_at_finish: current,
              underruns_during_pass: misses,
              merged_controls: data.merged,
              status_reads: reads,
              eco,
            }
            close()
          }
          onRead({ ...data, misses, timing })
          // Self-paced polling leaves space for controller messages after
          // each render. A slow UI never queues catch-up polls.
          if (!closed) timer = window.setTimeout(read, eco ? 125 : 60)
        }
      }
    } catch {
      fault()
    } finally {
      if (!fromFile) URL.revokeObjectURL(url)
    }
  })()
  return {
    close,
    stop() {
      post('stop')
      window.clearTimeout(watchdog)
      watchdog = window.setTimeout(fault, 4000)
    },
    set(index: number, value: number | null) {
      post({ kind: 'set', index, value })
    },
    answer(slot: number, packet: number[]) {
      post({ kind: 'answer', slot, packet: new Uint16Array(packet) })
    },
    mix(index: number, value: number | null) {
      if (!closed) post({ kind: 'mix', index, value })
    },
    midiMode(mode: number, figures?: import('./song-history.ts').SavedFigure[]) {
      armedAt = mode ? performance.now() : Infinity
      lastMidiFrame = 0
      if (closed) return
      if (!figures?.length) return post({ kind: 'midiMode', mode })
      if (figures.length === 1) {
        const [seed] = figures
        return post({ kind: 'midiMode', mode, source: seed.bar, packet: new Uint16Array(seed.packet) })
      }
      const count = figures.length
      const packet = new Uint16Array(17 * count)
      figures.forEach(({ packet: row, bar }, i) => {
        packet.set(row, 16 * i)
        packet[16 * count + i] = bar
      })
      post({ kind: 'midiMode', mode, packet, count })
    },
    midi(status: number, pitch: number, velocity: number, timeStamp: number) {
      if (closed || !Number.isFinite(timeStamp) || timeStamp < armedAt) return
      // MIDI timestamps and the output timestamp share the performance
      // origin. Anchor to the sound at the device where the browser can.
      const stamp = audio.getOutputTimestamp?.()
      const mapped = stamp && stamp.performanceTime && stamp.contextTime
        ? stamp.contextTime + (timeStamp - stamp.performanceTime) / 1000
        : audio.currentTime + (timeStamp - performance.now()) / 1000
      // Correct small variations in the output timestamp estimate without
      // moving a subsequent key release ahead of its attack.
      lastMidiFrame = Math.max(lastMidiFrame, Math.round(mapped * audio.sampleRate))
      post({ kind: 'midi', status, pitch, velocity, frame: lastMidiFrame })
    },
    cue(mode: number, pattern = 0) {
      post({ kind: 'cue', mode, pattern })
    },
  }
}

export function exportZip(
  module: WebAssembly.Module,
  bytes: Uint8Array,
  take: boolean,
  progress: (n: number) => void,
  finish: (blob: Blob) => void,
  fail: (msg: string) => void,
  range?: readonly [number, number],
  stems = false,
  live = false,
) {
  const url = URL.createObjectURL(new Blob([__CHAIN_WORKER__], { type: 'text/javascript' }))
  const worker = new Worker(url)
  const chunks: BlobPart[] = []
  const cancel = () => {
    worker.terminate()
    URL.revokeObjectURL(url)
    chunks.length = 0
  }
  const error = (msg: string) => {
    cancel()
    fail(msg)
  }
  worker.onerror = () => error('Could not render the export in this browser.')
  worker.onmessage = ({ data }) => {
    if (data.error) return error(data.error)
    if (data.progress !== undefined) progress(data.progress)
    if (data.data) chunks.push(data.data)
    if (data.final) {
      const zip = new Blob(chunks, { type: 'application/zip' })
      cancel()
      finish(zip)
    }
  }
  worker.postMessage({ module, bytes, take, range, stems, live })
  return cancel
}

// A printed loop follows the audio device's buffer clock. The worker exits
// before playback, and a delayed UI update never schedules the next repeat.
type LoopReadout = Pick<Status, 'values' | 'mix' | 'bar' | 'pattern' | 'step'> & {
  peak: number
  time: number
  sideSeconds: number
  misses: number | null
}
type Part = { buffer: AudioBuffer; trace: LoopReadout[]; stride: number }

export function listen(
  module: WebAssembly.Module,
  bytes: Uint8Array,
  take: boolean,
  range: readonly [number, number],
  small: boolean,
  progress: (value: number) => void,
  read: (position: LoopReadout) => void,
  fail: (error: string) => void,
  alternate?: Uint8Array,
  onPair?: (render: Audition) => void,
  bounded = false,
  once?: { ended: () => void; eco: boolean },
  startOnB = false,
  moment?: { range: readonly [number, number]; take: boolean; clock: Pick<Info, 'rate' | 'starts'> },
) {
  const requested = small ? 256 : 512
  if (once && (!take || alternate || onPair || bounded)) throw Error('Choose one take for Buffer.')
  const preparing = performance.now()
  const outputHint = once?.eco ? 512 : requested
  const audio: Audio = once
    ? playbackContext(requested, once.eco).audio
    : new AudioContext({ sampleRate: 48000, latencyHint: requested / 48000 })
  let monitor: ReturnType<typeof observePlayback> | undefined
  let preparation = 0
  const url = URL.createObjectURL(new Blob([__CHAIN_WORKER__], { type: 'text/javascript' }))
  let worker: Worker | undefined
  const parts: Part[] = []
  const hashes: string[] = []
  const voices: { source: AudioBufferSourceNode; level: GainNode }[] = []
  let side = startOnB && alternate ? 1 : 0,
    from = side,
    switchAt = -1
  const duration = 0.008
  const gain = audio.createGain()
  let started = 0,
    rendered = 0,
    timer = 0,
    closed = false
  let before: number | null = null
  const release = () => {
    worker?.terminate()
    worker = undefined
    URL.revokeObjectURL(url)
  }
  const misses = (current: number | null) =>
    before === null || current === null || current < before ? null : current - before
  function stop(): Timing | undefined {
    if (closed) return
    closed = true
    release()
    clearInterval(timer)
    if (!voices.length) {
      void audio.close()
      return
    }
    const now = audio.currentTime
    const end = audio.playbackStats?.underrunEvents ?? null
    const count = monitor ? monitor.read(audio.playbackStats, performance.now()) : misses(end)
    gain.gain.setValueAtTime(1, now)
    gain.gain.linearRampToValueAtTime(0, now + 0.005)
    for (const { source } of voices) source.stop(now + 0.005)
    window.setTimeout(() => void audio.close(), 70 + 1000 * (audio.outputLatency || 0))
    return {
      mode: once ? 'buffer' : 'loop',
      ...(once && monitor ? {
        ...monitor.summary(),
        eco: once.eco,
        output_hint_frames: outputHint,
        graph_quantum: (audio as Audio & { renderQuantumSize?: number }).renderQuantumSize ?? null,
        preparation_ms: preparation,
      } : {}),
      requested_frames: requested,
      sample_rate: audio.sampleRate,
      base_latency_seconds: audio.baseLatency ?? null,
      output_latency_seconds: audio.outputLatency ?? null,
      rendered_frames: rendered,
      context_frames: Math.max(0, Math.round((now - started) * audio.sampleRate)),
      min_block_frames: null,
      max_block_frames: null,
      blocks: null,
      underruns_before_start: before,
      underruns_at_finish: end,
      underruns_during_pass: count,
    }
  }
  const error = (msg: string) => {
    if (closed) return
    stop()
    fail(msg)
  }
  // Both sources run continuously on the same clock. A rapid second
  // switch starts from the actual level in the preceding ramp.
  function swap() {
    if (closed || voices.length !== 2) return
    const now = audio.currentTime
    from += (side - from) * Math.min(1, Math.max(0, (now - switchAt) / duration))
    switchAt = now
    side = 1 - side
    voices.forEach(({ level }, i) => {
      level.gain.cancelScheduledValues(now)
      level.gain.setValueAtTime(i ? from : 1 - from, now)
      level.gain.linearRampToValueAtTime(i === side ? 1 : 0, now + duration)
    })
  }
  try {
    const resumed = audio.resume()
    void resumed.catch(() => error('Could not open the audio device.'))
    worker = new Worker(url)
    worker.onerror = () => error('The loop renderer stopped.')
    worker.onmessage = async ({ data }) => {
      if (closed) return
      if (data.error) return error(data.error)
      if (data.progress !== undefined)
        return progress(alternate ? Math.floor((100 * parts.length + data.progress) / 2) : data.progress)
      try {
        const { pcm, rate, trace, stride } = data
        // Equal beat spans at fractional BPM can differ by a single frame
        // depending on the first bar. Match the silent, tapered end on B.
        if (parts.length && (Math.abs(rendered - pcm.length) > (moment ? 1 : 0) || parts[0].buffer.sampleRate !== rate))
          return error('To compare, both sides must share a clock and length.')
        if (!parts.length) rendered = pcm.length
        if (onPair) {
          if (!data.hash) throw Error('Missing audition fingerprint.')
          hashes.push(data.hash)
          if (hashes.length === 2)
            onPair({
              format: bounded ? 'evolution-window-f32le/1' : 'evolution-mono-f32le/1',
              first: range[0],
              last: range[1],
              frames: rendered,
              rate,
              edge_frames: Math.round(rate * 0.002),
              crossfade_ms: duration * 1000,
              a: hashes[0],
              b: hashes[1],
            })
        }
        const buffer = audio.createBuffer(1, rendered, rate)
        buffer.copyToChannel(pcm, 0)
        parts.push({ buffer, trace, stride })
        if (alternate && parts.length === 1) {
          worker!.postMessage({ module, bytes: alternate, take: moment?.take ?? take, range: moment?.range ?? range,
            moment: !!moment, bounded, preview: true, pair: true })
          return
        }
        release()
        await resumed
        if (closed) return
        gain.connect(audio.destination)
        for (const part of parts) {
          const source = audio.createBufferSource()
          source.buffer = part.buffer
          source.loop = !once
          if (once) source.onended = () => {
            if (!closed) once.ended()
          }
          const level = audio.createGain()
          level.gain.value = voices.length === side ? 1 : 0
          source.connect(level).connect(gain)
          voices.push({ source, level })
        }
        before = audio.playbackStats?.underrunEvents ?? null
        if (once) {
          preparation = performance.now() - preparing
          monitor = observePlayback(audio.playbackStats, performance.now())
        }
        started = audio.currentTime + (alternate ? 0.03 : 0)
        for (const { source } of voices) source.start(started)
        const tick = () => {
          const elapsed = Math.max(0, Math.floor((audio.currentTime - started) * rate))
          const frame = once ? Math.min(elapsed, rendered - 1) : elapsed % rendered
          const part = parts[side]
          read({
            ...part.trace[Math.floor(frame / part.stride)],
            time: frame / rate,
            sideSeconds: audio.currentTime - Math.max(started, switchAt),
            misses: monitor ? monitor.read(audio.playbackStats, performance.now()) : misses(audio.playbackStats?.underrunEvents ?? null),
          })
        }
        timer = window.setInterval(tick, once ? (once.eco ? 125 : 50) : 100)
        tick()
      } catch (e) {
        error(
          e instanceof Error
            ? e.message
            : 'Could not play this loop in memory. Use Loop ZIP to render it to disk.',
        )
      }
    }
    worker.postMessage({
      module, bytes, take, range: once ? undefined : range, exact: !!once, moment: !!moment,
      scoreClock: !take ? moment?.clock : undefined, bounded, preview: true, pair: !!alternate,
    })
  } catch (e) {
    stop()
    throw e
  }
  return Object.assign(stop, { swap })
}
