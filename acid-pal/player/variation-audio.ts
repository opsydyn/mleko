// The browser only loops fully rendered PCM. All switching is scheduled on
// the Web Audio clock. Display updates never initiate musical events.
const rate = 48000
export type Region = { first: number; end: number; target?: number; levels?: { gainDb: number }[] }
type Pair = {
  first: number
  start: number
  offset: number
  length: number
  sources: AudioBufferSourceNode[]
  trim: GainNode[]
  master: GainNode
}

// Apply exactly the same short edge fades in the worker measurement and at playback.
export function prepareLoop(samples: Float32Array, gainDb = 0) {
  for (let j = 0; j < 96; j++) {
    samples[j] *= j / 96
    samples[samples.length - 1 - j] *= j / 96
  }
  if (gainDb) {
    const scale = 10 ** (gainDb / 20)
    for (let j = 0; j < samples.length; j++) samples[j] *= scale
  }
}

function fade(param: AudioParam, value: number, time: number) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(time)
  else {
    const held = param.value
    param.cancelScheduledValues(time)
    param.setValueAtTime(held, time)
  }
  param.linearRampToValueAtTime(value, time + 0.008)
}

export class Audition {
  private audio?: AudioContext
  private meter?: AnalyserNode
  private readonly samples = new Float32Array(4096)
  private tracks: Float32Array[] = []
  private pair: Pair | undefined
  private offset = 0
  private generation = 0
  private selected = 0
  private region: Region | undefined

  get playing() {
    return !!this.pair
  }
  get frame() {
    return this.position(Math.round((this.audio?.currentTime ?? 0) * rate))
  }
  get peak() {
    if (!this.meter || !this.pair) return 0
    this.meter.getFloatTimeDomainData(this.samples)
    let peak = 0
    for (const v of this.samples) peak = Math.max(peak, Math.abs(v))
    return peak
  }

  private position(at: number) {
    const p = this.pair
    return p ? p.first + ((p.offset + Math.max(0, at - p.start)) % p.length) : this.offset
  }

  private retire(pair: Pair, at: number) {
    fade(pair.master.gain, 0, at)
    for (const s of pair.sources) s.stop(at + 0.01)
    pair.sources[0].onended = () => pair.master.disconnect()
  }

  // Start replacements on exactly the frame the previous pair will reach.
  private install(offset?: number) {
    const ctx = this.audio!
    const master = ctx.createGain()
    master.connect(this.meter!)
    master.gain.value = 0
    const trim = this.tracks.map((_, i) => {
      const gain = ctx.createGain()
      gain.gain.value = Number(i === this.selected)
      gain.connect(master)
      return gain
    })
    const { first, end } = this.region ?? { first: 0, end: this.tracks[0].length }
    const length = end - first
    const sources = this.tracks.map((pcm, i) => {
      const buffer = ctx.createBuffer(1, length, rate)
      const samples = buffer.getChannelData(0)
      samples.set(pcm.subarray(first, end))
      if (this.region) prepareLoop(samples, this.region.levels?.[i].gainDb)
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(trim[i])
      return source
    })
    const start = Math.ceil((ctx.currentTime + 0.035) * rate)
    const pos = offset ?? this.position(start)
    const frame = pos >= first && pos < end ? pos - first : 0
    const at = start / rate
    for (const source of sources) source.start(at, frame / rate)
    if (this.pair) this.retire(this.pair, at)
    master.gain.setValueAtTime(0, at)
    master.gain.linearRampToValueAtTime(1, at + 0.008)
    this.pair = { first, start, offset: frame, length, sources, trim, master }
  }

  load(tracks: Float32Array[], selected: number, cue?: number, region?: Region) {
    this.region = region
    this.tracks = tracks
    this.selected = selected
    if (cue !== undefined) this.offset = cue
    if (region && (this.offset < region.first || this.offset >= region.end)) this.offset = region.first
    if (this.pair) this.install(cue)
  }

  select(index: number) {
    this.selected = index
    if (!this.pair || !this.audio) return
    const at = Math.max(this.pair.start / rate, this.audio.currentTime)
    this.pair.trim.forEach((gain, i) => fade(gain.gain, Number(i === index), at))
  }

  cue(frame: number, region?: Region) {
    this.region = region
    this.offset = frame
    if (this.pair) this.install(frame)
  }

  async play() {
    const ticket = ++this.generation
    if (!this.audio) {
      this.audio = new AudioContext({ sampleRate: rate, latencyHint: 512 / rate })
      this.meter = this.audio.createAnalyser()
      this.meter.fftSize = this.samples.length
      this.meter.connect(this.audio.destination)
    }
    await this.audio.resume()
    if (ticket === this.generation && this.tracks.length) this.install(this.offset)
  }

  stop(pause = false) {
    ++this.generation
    this.offset = pause ? this.frame : (this.region?.first ?? 0)
    if (this.pair && this.audio) this.retire(this.pair, this.audio.currentTime)
    this.pair = undefined
  }
}
