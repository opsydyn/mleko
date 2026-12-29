import { reader, DONE, FAULT, JUMPS, START } from './queue.mjs'
import { voice } from './render.mjs'

class Sink extends AudioWorkletProcessor {
  constructor({ processorOptions: options }) {
    super()
    this.state = options.q.state
    this.consume = reader(options.q)
    this.direct = options.q.ahead ? null : voice(options)
    this.next = -1
    this.port.onmessage = () => {
      if (this.direct && Atomics.load(this.state, DONE)) {
        const take = this.direct.host.take()
        this.port.postMessage(take, [take.buffer])
      }
    }
    this.port.postMessage('ready')
  }
  process(_, outputs) {
    const s = this.state
    if (Atomics.load(s, DONE) || Atomics.load(s, FAULT)) return true
    if (!Atomics.load(s, START)) return true
    const out = outputs[0][0]
    if (this.next !== -1 && currentFrame !== this.next) Atomics.add(s, JUMPS, 1)
    this.next = currentFrame + out.length
    if (this.direct) this.direct.produce()
    this.consume(out)
    return true
  }
}
registerProcessor('lookahead-probe', Sink)
