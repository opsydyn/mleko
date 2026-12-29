import {
  allocate,
  READ,
  WRITE,
  START,
  DONE,
  EMPTY,
  JUMPS,
  TURN,
  STOP,
  STOP_AT,
  PEAK,
  FAULT,
} from './queue.mjs'
import { verify } from './render.mjs'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const script = (text) => URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))

window.measure = async ({ size, ahead, seconds, load }) => {
  if (!crossOriginIsolated) throw Error('The benchmark requires an isolated test origin')
  const module = await WebAssembly.compile(Uint8Array.from(atob(__WASM__), (c) => c.charCodeAt(0)))
  const bytes = new TextEncoder().encode(__SCORE__)
  const q = allocate(size, ahead, Math.ceil(((seconds + 8) * 48000) / size))
  const s = q.state
  const options = { module, bytes, q }
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: size / 48000, renderSizeHint: size })
  const workletURL = script(__SINK__),
    workerURL = script(__PRODUCER__)
  let worker,
    node,
    take,
    failure,
    ready = false
  const wait = async (condition) => {
    const deadline = performance.now() + 6000
    while (!condition()) {
      if (failure || Atomics.load(s, FAULT) || performance.now() > deadline)
        throw Error(failure || 'Unexpected callback size, capacity or timeout')
      await delay(4)
    }
  }
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 220
  const pen = canvas.getContext('2d')
  let paints = 0,
    turns = 0,
    timer,
    gestures
  const requested = []
  try {
    await Promise.all([ctx.resume(), ctx.audioWorklet.addModule(workletURL)])
    node = new AudioWorkletNode(ctx, 'lookahead-probe', {
      numberOfInputs: 0,
      outputChannelCount: [1],
      processorOptions: options,
    })
    node.onprocessorerror = () => {
      failure = 'Audio processor fault'
    }
    node.port.onmessage = ({ data }) => {
      if (data === 'ready') ready = true
      else take = data
    }
    if (ahead) {
      worker = new Worker(workerURL)
      worker.onerror = (e) => {
        failure = e.message
      }
      worker.onmessage = (e) => {
        take = e.data
      }
      worker.postMessage(options)
    }
    node.connect(ctx.destination)
    await wait(() => ready && (!ahead || Atomics.load(s, WRITE) === q.slots))
    if (load) {
      document.body.appendChild(canvas)
      timer = setInterval(() => {
        paints++
        for (let i = 0; i < 1200; i++) {
          pen.fillStyle = i % 2 ? '#fed300' : '#1c295d'
          pen.fillRect((i * 23 + paints) % 480, (i * 13) % 220, 14, 6)
        }
      }, 32)
    }
    const initial = ctx.playbackStats?.underrunEvents
    const started = performance.now()
    Atomics.store(s, START, 1)
    gestures = setInterval(() => {
      requested[++turns] = Atomics.load(s, READ)
      Atomics.store(s, TURN, turns)
    }, 125)
    await delay(seconds * 1000)
    clearInterval(gestures)
    const atStop = Atomics.load(s, READ)
    Atomics.store(s, STOP, 1)
    await wait(() => Atomics.load(s, DONE))
    clearInterval(timer)
    const end = ctx.playbackStats?.underrunEvents
    const elapsed = performance.now() - started
    if (!ahead) node.port.postMessage('take')
    await wait(() => take)
    const offsets = []
    for (let i = 1; i <= turns; i++) {
      const at = Atomics.load(q.applied, i)
      if (at) offsets.push((at - 1 - requested[i]) * size)
    }
    offsets.sort((a, b) => a - b)
    const frames = verify(module, q, take)
    if (!offsets.length || Math.ceil(frames / size) !== s[READ] || s[READ] !== s[WRITE])
      throw Error('Missing turns or incomplete drain')
    return {
      size,
      ahead,
      load,
      paints,
      elapsed_ms: elapsed,
      frames,
      peak_queue_frames: ahead ? s[PEAK] * size : 0,
      browser_xruns: end >= initial ? end - initial : null,
      graph_jumps: s[JUMPS],
      empty_blocks: s[EMPTY],
      silence_frames: s[EMPTY] * size,
      turns,
      merged: turns - offsets.length,
      median_turn_frames: offsets[Math.floor(offsets.length / 2)],
      max_turn_frames: offsets.at(-1),
      stop_lead_frames: (s[STOP_AT] - 1 - atStop) * size,
      replay_equal: true,
      base_latency_seconds: ctx.baseLatency,
    }
  } finally {
    clearInterval(gestures)
    clearInterval(timer)
    canvas.remove()
    worker?.terminate()
    node?.disconnect()
    await ctx.close()
    URL.revokeObjectURL(workerURL)
    URL.revokeObjectURL(workletURL)
  }
}
