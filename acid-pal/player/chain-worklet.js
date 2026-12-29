import { RenderTimeline } from './chain-timing.ts'
import { engine, packetSize } from './chain-engine.ts'
class Performance extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, bytes, mode, held, punch, mix } }) {
    super()
    const host = (this.host = engine(module))
    host.input(bytes, +(mode === 'replay' || mode === 'punch'))
    if (mode === 'punch') {
      this.pcm = host.punch(sampleRate, punch.first, punch.last, punch.lane)
      host.control(punch.lane, held[punch.lane] ?? -1)
    } else {
      this.pcm = host.start(sampleRate, mode === 'record')
      for (let i = 0; i < 5; i++) host.control(i, held[i] ?? -1)
    }
    if ((mode === 'play' || mode === 'record') && mix?.length === 11)
      for (let i = 0; i < mix.length; i++) host.mix(i, mix[i])
    // The Rust renderer already scans for peaks. Copy the common quantum
    // directly, without a new view or a second per-sample JS loop.
    this.answerBuffer=host.answerBuffer()
    this.small = this.pcm.subarray(0, 128)
    this.medium = this.pcm.subarray(0, 256)
    this.large = this.pcm.subarray(0, 512)
    this.size = 0
    this.closed = false
    this.done = false
    this.running = false
    this.blocks = 0
    this.timeline = typeof currentFrame === 'number' ? new RenderTimeline() : null
    this.minSize = Infinity
    this.maxSize = 0
    // Knob packets arriving between quanta address the same audio frame.
    // Bound the handoff to sixteen targets even if the UI sends a large burst.
    this.targets = host.targets()
    this.dirty = 0
    this.merged = 0
    this.port.onmessage = ({ data }) => {
      if (data === 'close') this.closed = true
      else if (data === 'start') this.running = true
      else if (data === 'stop') {
        this.flush()
        host.stop()
      } else if (ArrayBuffer.isView(data) && data.length === packetSize && !this.done) {
        // Transfer the caller's scratch space back. Do no take encoding,
        // message assembly or transport polling inside process().
        data.set(host.snapshot())
        data[58] = this.size
        data[59] = this.blocks
        data[60] = this.timeline?.jumps ?? -1
        data[61] = this.blocks ? this.minSize : 0
        data[62] = this.maxSize
        data[63] = this.merged
        this.port.postMessage(data, [data.buffer])
      } else if (data === 'read' || (ArrayBuffer.isView(data) && data.length === packetSize)) {
        const state = host.status()
        const result = {
          ...state,
          size: this.size,
          blocks: this.blocks,
          frameJumps: this.timeline?.jumps ?? null,
          skippedFrames: this.timeline?.skipped ?? null,
          repeatedFrames: this.timeline?.repeated ?? null,
          minSize: this.blocks ? this.minSize : 0,
          maxSize: this.maxSize,
          merged: this.merged,
        }
        if (mode === 'punch') {
          result.written = host.stat(16)
          result.complete = !!host.stat(17)
        }
        const capture = mode === 'record' || (mode === 'punch' && result.complete && result.written)
        if (state.done && capture && !this.sent) {
          this.sent = true
          if (!state.overflow) {
            try {
              result.take = host.take()
            } catch {
              result.overflow = true
            }
          }
        }
        this.port.postMessage(result, result.take ? [result.take.buffer] : [])
      } else if (data.kind === 'set' || data.kind === 'mix') {
        const mixer = data.kind === 'mix'
        if (this.done || (mixer && mode === 'punch') || !Number.isInteger(data.index) ||
            data.index < 0 || data.index >= (mixer ? 11 : 5) ||
            (data.value != null && (!Number.isFinite(data.value) || data.value < 0))) return
        const i = mixer ? data.index + 5 : data.index
        const bit = 1 << i
        if (this.dirty & bit) this.merged++
        this.targets[i] = data.value ?? -1
        this.dirty |= bit
      } else if(data.kind==='answer' && (mode==='play'||mode==='record') && !this.done){
        const {slot,packet}=data
        if(!(packet instanceof Uint16Array)||packet.length>128||packet.length%16)return
        this.answerBuffer.set(packet)
        const ok=host.answer(slot,packet.length/16)
        this.port.postMessage({ack:true,ok,pending:host.stat(9),bar:host.stat(5),answer:true})
      } else if (data.kind === 'midiMode' || data.kind === 'midi') {
        if (this.closed || this.done || !this.running || (mode !== 'play' && mode !== 'record')) return
        if (data.kind === 'midiMode') {
          if (!Number.isInteger(data.mode) || data.mode < 0 || data.mode > 8 || !host.midiMode(data.mode)) return
          // Only a fresh Direct + Memory arm can supply prevalidated rows.
          // The editor owns the journal. The processor receives no take or IDs.
          if (data.mode < 5 || !(data.packet instanceof Uint16Array)) return
          if (Number.isInteger(data.count) && data.count >= 2 && data.count <= 4 &&
              data.packet.length === 17 * data.count) {
            this.answerBuffer.set(data.packet)
            host.rememberSet(data.count)
          } else if (data.count === undefined && data.packet.length === 16 &&
              Number.isInteger(data.source) && data.source >= 1 && data.source <= 256) {
            this.answerBuffer.set(data.packet)
            host.remember(data.source)
          }
          return
        }
        const { frame, status, pitch, velocity } = data
        if (!Number.isSafeInteger(frame) || !Number.isInteger(status) || status < 128 || status > 159 ||
            !Number.isInteger(pitch) || pitch < 0 || pitch > 127 ||
            !Number.isInteger(velocity) || velocity < 0 || velocity > 127) return
        const position = this.timeline ? this.timeline.position(frame) : host.stat(13)
        host.midiEvent(position, status, pitch, velocity)
      } else if (data.kind === 'cue') {
        const ok = host.cue(data.mode, data.pattern)
        if (data.mode !== 4) this.port.postMessage({ ack: true, ok, pending: host.stat(9), bar: host.stat(5) })
      }
    }
    this.port.postMessage('ready')
  }
  flush() {
    if (this.dirty) this.host.process(0, this.dirty)
    this.dirty = 0
  }
  process(_, outputs) {
    if (this.closed) return false
    if (!this.running || this.done) return true
    const out = outputs[0][0]
    // Graph time, independent of the Rust transport and wall-clock delivery.
    if (this.timeline) this.timeline.advance(currentFrame, out.length)
    this.size = out.length
    this.blocks++
    this.minSize = Math.min(this.minSize, out.length)
    this.maxSize = Math.max(this.maxSize, out.length)
    const view = out.length === 128 ? this.small : out.length === 256 ? this.medium : out.length === 512 ? this.large : null
    if (view) {
      this.done = !!this.host.process(out.length, this.dirty)
      out.set(view)
    } else {
      for (let offset = 0; offset < out.length; offset += this.pcm.length) {
        const count = Math.min(out.length - offset, this.pcm.length)
        this.done = !!this.host.process(count, offset ? 0 : this.dirty)
        for (let j = 0; j < count; j++) out[offset + j] = this.pcm[j]
      }
    }
    this.dirty = 0
    return true
  }
}
registerProcessor('acid-pal-chain', Performance)
