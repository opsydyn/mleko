// Laboratory only. One writer and one reader. All counters count whole
// quanta, never modular indices. Experiments end well before Int32 rollover.
export const READ = 0,
  WRITE = 1,
  END = 2,
  EMPTY = 3,
  JUMPS = 4,
  DONE = 5,
  FAULT = 6
export const TURN = 7,
  PEAK = 8,
  START = 9,
  STOP = 10,
  STOP_AT = 11

export function allocate(size, ahead, blocks) {
  if (
    ![128, 256, 512].includes(size) ||
    !Number.isInteger(ahead) ||
    ahead < 0 ||
    ahead > 512 ||
    ahead % size ||
    !Number.isInteger(blocks) ||
    blocks < 1 ||
    blocks > 65536
  )
    throw RangeError('Invalid lookahead experiment')
  const slots = Math.max(1, ahead / size)
  return {
    size,
    ahead,
    slots,
    blocks,
    state: new Int32Array(new SharedArrayBuffer(16 * 4)),
    ring: new Float32Array(new SharedArrayBuffer(slots * size * 4)),
    // Preallocated probes are independent of the audio queue.
    heard: new Float32Array(new SharedArrayBuffer(blocks * size * 4)),
    applied: new Int32Array(new SharedArrayBuffer(4096 * 4)),
  }
}

export function writer(q, host, pcm) {
  const { state, slots, size, ring, applied } = q
  const view = pcm.subarray(0, size)
  let turn = 0,
    stopping = false
  return function produce() {
    const w = Atomics.load(state, WRITE)
    const depth = w - Atomics.load(state, READ)
    if (depth >= slots || Atomics.load(state, END)) return false
    const next = Atomics.load(state, TURN)
    if (next !== turn && !stopping) {
      turn = next
      // The same five targets in every mode. Every fourth gesture releases
      // all lanes back to written automation.
      const release = turn % 4 === 0
      host.control(0, release ? -1 : 140 + ((turn * 193) % 1400))
      host.control(1, release ? -1 : 0.55 + (turn % 7) * 0.05)
      host.control(2, release ? -1 : 0.3 + (turn % 6) * 0.1)
      host.control(3, release ? -1 : 100 + (turn % 8) * 50)
      host.control(4, release ? -1 : 0.4 + (turn % 5) * 0.1)
      Atomics.store(applied, turn, w + 1)
    }
    if (!stopping && Atomics.load(state, STOP)) {
      stopping = true
      Atomics.store(state, STOP_AT, w + 1)
      host.stop()
    }
    host.render(size)
    ring.set(view, (w % slots) * size)
    if (depth + 1 > state[PEAK]) state[PEAK] = depth + 1
    // Publish the final index before WRITE so the reader cannot consume
    // the last fade block without noticing the end.
    if (host.stat(11)) Atomics.store(state, END, w + 1)
    Atomics.store(state, WRITE, w + 1)
    return true
  }
}

export function reader(q) {
  const { size, slots, state, heard, blocks } = q
  const views = Array.from({ length: slots }, (_, i) => q.ring.subarray(i * size, (i + 1) * size))
  return function consume(out) {
    const r = Atomics.load(state, READ)
    if (out.length !== size || r >= blocks) {
      Atomics.store(state, FAULT, 1)
      return false
    }
    if (r === Atomics.load(state, WRITE)) {
      out.fill(0)
      Atomics.add(state, EMPTY, 1)
      return false
    }
    out.set(views[r % slots])
    heard.set(out, r * size)
    Atomics.store(state, READ, r + 1)
    if (q.ahead) Atomics.notify(state, READ, 1)
    if (r + 1 === Atomics.load(state, END)) Atomics.store(state, DONE, 1)
    return true
  }
}
