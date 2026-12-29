import { Schema } from "effect"
// Run the actual demo in a fresh AudioContext for each latency hint.
// The worklet owns the sample clock. These timers only read diagnostics.
import { prepareAudio } from "./audio.ts"

declare const __DEMO__: { frames: number }
declare const __CHECK_STEPS__: import("./motion.ts").Motion | null
export const motion = __CHECK_STEPS__
export const length = motion?.take.frames ?? __DEMO__.frames
type Stats = { underrunEvents: number, underrunDuration: number }
type Reading = {
  loaded?: boolean, playing: boolean, rendered: number, peak: number,
  minQuantum: number, maxQuantum: number,
}
const optional = Schema.NullOr(Schema.Number)
export const Pass = Schema.Struct({
  hintFrames: Schema.Number, baseFrames: optional, rate: Schema.Number, simd: Schema.Boolean,
  outputLatencyMs: optional, quantumMin: Schema.Number, quantumMax: Schema.Number,
  rendered: Schema.Number, contextSeconds: Schema.Number, hidden: Schema.Boolean,
  underruns: optional, missedMs: optional,
})
export type Pass = typeof Pass.Type

function stats(audio: AudioContext): Stats | undefined {
  const p = (audio as AudioContext & { playbackStats?: Stats }).playbackStats
  if (p && Number.isFinite(p.underrunEvents) && Number.isFinite(p.underrunDuration)) {
    return { underrunEvents: p.underrunEvents, underrunDuration: p.underrunDuration }
  }
}

const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

export async function run(
  hintFrames: number, signal: AbortSignal, update: (row: Pass, peak: number) => void,
): Promise<Pass> {
  const audio = new AudioContext({ sampleRate: 48000, latencyHint: hintFrames / 48000 })
  let hidden = document.hidden
  const visibility = () => { hidden ||= document.hidden }
  document.addEventListener("visibilitychange", visibility)
  let node: AudioWorkletNode | undefined
  let fail!: (reason: Error) => void
  const failure = new Promise<never>((_, reject) => { fail = reject })
  const cancel = () => fail(new Error("Stopped"))
  signal.addEventListener("abort", cancel, { once: true })
  const timer = window.setTimeout(() => fail(new Error("Playback did not finish in time.")), 65000)
  try {
    const ready = await Promise.race([prepareAudio(audio, !!motion), failure])
    node = ready.node
    node.onprocessorerror = () => fail(new Error("The audio processor stopped."))
    const port = node.port
    function request(command: object) {
      return new Promise<Reading>(resolve => {
        port.onmessage = ({ data }) => resolve(data)
        port.postMessage(command)
      })
    }
    // Warm the device and import the take before measuring the performance.
    node.connect(audio.destination)
    if (motion) {
      port.postMessage({ type: "grid", bar: motion.scratch.source, cells: motion.scratch.cells,
        slots: motion.bank.slots, order: motion.order })
    }
    const loaded = await Promise.race([request({ type: "load", take: motion?.take ?? __DEMO__ }), failure])
    if (!loaded.loaded) throw new Error("The demo could not be loaded.")
    port.postMessage({type: "comparison", accent: true})
    port.postMessage({type: "select", revised: true, square: false})
    await Promise.race([wait(350), failure])
    const before = stats(audio)
    const start = audio.currentTime
    port.postMessage({type: "replay"})
    for (;;) {
      await Promise.race([wait(80), failure])
      const data = await Promise.race([request({type: "read", seq: 0}), failure])
      const after = stats(audio)
      const row: Pass = {
        hintFrames, rate: audio.sampleRate, simd: ready.simd,
        baseFrames: audio.baseLatency > 0 ? Math.round(audio.baseLatency * audio.sampleRate) : null,
        outputLatencyMs: audio.outputLatency > 0 ? audio.outputLatency * 1000 : null,
        quantumMin: data.minQuantum, quantumMax: data.maxQuantum,
        rendered: data.rendered, contextSeconds: audio.currentTime - start, hidden,
        underruns: before && after ? after.underrunEvents - before.underrunEvents : null,
        missedMs: before && after ? +(1000 * (after.underrunDuration - before.underrunDuration)).toFixed(2) : null,
      }
      if (!data.playing && row.rendered !== length) throw new Error("Playback ended early.")
      update(row, data.peak)
      if (!data.playing) return row
    }
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener("abort", cancel)
    document.removeEventListener("visibilitychange", visibility)
    if (node) {
      node.port.postMessage({type: "play", on: false})
      await wait(70 + (audio.outputLatency || 0) * 1000)
      node.disconnect()
      node.port.close()
    }
    await audio.close()
  }
}
