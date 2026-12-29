import { bindGrid } from './grid.js'
import { readTake, loadTake } from './take.js'

// This module is embedded as text. Each AudioWorkletNode owns one Wasm instance.
class Pressure extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, fitted, cache = fitted } }) {
    super()
    const api = this.api = new WebAssembly.Instance(module).exports
    const address = api.init(fitted, cache)
    this.pcm = new Float32Array(api.memory.buffer, address, 128)
    this.minQuantum = Infinity
    this.maxQuantum = 0
    const grid = bindGrid(api)
    let recording = false
    // All messaging, including UI meter reads, lives outside process().
    this.port.onmessage = ({ data }) => {
      switch (data.type) {
        case 'grid': grid.enter(data.bar, data.cells, data.slots, data.order); break
        case 'launch': grid.launch(data.order, data.cells); break
        case 'cell': grid.cell(data.slot, data.index, data.cell); break
        case 'startMotion':
          api.record()
          recording = true
          break
        case 'finishMotion': {
          const cancelled = api.steps_waiting()
          api.play(false)
          if (cancelled) {
            recording = false
            this.port.postMessage({ recorded: null })
          }
          break
        }
        case 'playMotion':
          if (!loadTake(api, data.take) || !api.replay()) this.port.postMessage({ failedMotion: true })
          break
        case 'record': api.record(); break
        case 'replay': api.replay(); break
        case 'comparison': api.compare_accent(data.accent); break
        case 'capture':
          this.port.postMessage({ take: readTake(api) })
          break
        case 'load': {
          const loaded = loadTake(api, data.take)
          const started = Boolean(loaded && data.start && api.replay())
          this.port.postMessage({ loaded, started })
          break
        }
        case 'play': api.play(data.on); break
        case 'cue': api.cue(data.bar); break
        case 'repeat': api.repeat(data.mode); break
        case 'select': api.select(data.revised ?? api.revised(), data.square); break
        case 'control': api.control(data.index, data.value); break
        case 'read':
          // Marshal gestures only after the transport has stopped. The last
          // motion is never copied in process() or at a musical boundary.
          if (recording && !api.running()) {
            recording = false
            this.port.postMessage({ recorded: api.take_frames() ? readTake(api) : null, full: !!api.take_full() })
          }
          this.port.postMessage({
            waiting: !!api.steps_waiting(),
            minQuantum: this.minQuantum, maxQuantum: this.maxQuantum, reused: api.reused_frames(),
            slot: api.pattern_slot(), queued: api.queued_slot(), position: api.chain_position(),
            seq: data.seq, revised: Boolean(api.revised()), step: api.step_index(), frame: api.frame(), playing: Boolean(api.running()), peak: api.peak(),
            mode: api.mode(), count: api.take_count(), rendered: api.take_progress(), length: api.take_frames(),
            takeBar: api.take_bar(), full: Boolean(api.take_full()),
            held: [api.held(0), api.held(1), api.held(2), api.held(3), api.held(4)],
            values: [api.panel(0), api.panel(1), api.panel(2), api.panel(3), api.panel(4)]
          })
          break
      }
    }
  }

  process(_, outputs) {
    const out = outputs[0][0]
    this.minQuantum = Math.min(this.minQuantum, out.length)
    this.maxQuantum = Math.max(this.maxQuantum, out.length)
    if (out.length === 128) {
      this.api.render(128)
      out.set(this.pcm)
    } else {
      for (let start = 0; start < out.length; start += 128) {
        const n = Math.min(128, out.length - start)
        this.api.render(n)
        for (let j = 0; j < n; j++) out[start + j] = this.pcm[j]
      }
    }
    return true
  }
}
registerProcessor('acid-pal-pressure', Pressure)
