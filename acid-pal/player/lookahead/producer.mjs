import { voice } from './render.mjs'
import { READ, WRITE, END } from './queue.mjs'

self.onmessage = ({ data }) => {
  const { state, slots } = data.q
  const { host, produce } = voice(data)
  while (!Atomics.load(state, END)) {
    const r = Atomics.load(state, READ)
    if (Atomics.load(state, WRITE) - r === slots) {
      // Only this background worker may sleep. Check READ again atomically
      // so a release between observing the full queue and waiting is safe.
      Atomics.wait(state, READ, r, 50)
    } else produce()
  }
  const take = host.take()
  self.postMessage(take, [take.buffer])
}
