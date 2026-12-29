// One continuous Rust voice. Construct and populate all tables in the
// processor constructor, before connecting to the destination.
class EvolutionVoice extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, square = false, loops = 1 } }) {
    super()
    if (sampleRate !== 48000) throw new Error('Evolution requires 48 kHz')
    const { exports: synth } = new WebAssembly.Instance(module)
    const address = synth.solo_init(square, loops)
    if (!address) throw new Error('Invalid Evolution plan')
    this.synth = synth
    this.samples = new Float32Array(synth.memory.buffer, address, 128)
    this.frame = 0
    this.end = 2880000 * loops
    this.running = false
    this.alive = true
    this.peak = 0
    this.min = Infinity
    this.max = 0
    this.controls = 0
    this.port.onmessage = ({ data }) => {
      if (data === 'play') this.running = true
      else if (data === 'pause') this.running = false
      else if (data === 'close') this.alive = false
      else if (data === 'read') {
        const values = [0,1,2,3,4].map(i => synth.solo_panel(i))
        this.port.postMessage({ frame: this.frame, peak: this.peak, values,
          min: this.min, max: this.max, controls: this.controls })
        this.peak = 0
      } else if (Array.isArray(data) && data.length === 2 && synth.solo_control(data[0], data[1] ?? -1)) {
        this.controls++
      }
    }
    this.port.postMessage('ready')
  }

  process(_inputs, outputs) {
    if (!this.alive) return false
    const out = outputs[0][0]
    if (!this.running || this.frame === this.end) return true
    this.min = Math.min(this.min, out.length)
    this.max = Math.max(this.max, out.length)
    let peak = this.peak
    for (let offset = 0; offset < out.length; offset += 128) {
      const n = Math.min(128, out.length - offset)
      this.frame = this.synth.solo_render(n)
      for (let i = 0; i < n; i++) {
        const x = this.samples[i]
        out[offset + i] = x
        peak = Math.max(peak, Math.abs(x))
      }
    }
    this.peak = peak
    return true
  }
}
registerProcessor('acid-pal-solo', EvolutionVoice)
