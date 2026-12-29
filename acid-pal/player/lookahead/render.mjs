import { engine } from '../chain-engine.ts'
import { writer } from './queue.mjs'

export function voice({ module, bytes, q }) {
  const host = engine(module)
  host.input(bytes, 0)
  const pcm = host.start(48000, true)
  if (!host.cue(5, 0)) throw Error('Cannot arm conductor')
  return { host, produce: writer(q, host, pcm) }
}

// Compare the entire accepted sample stream, excluding explicit empty
// callbacks counted separately. Use an unrelated block size for replay.
export function verify(module, q, take) {
  const replay = engine(module)
  replay.input(take, 1)
  const frames = replay.info().frames
  const pcm = replay.start(48000, false)
  const bits = new Uint32Array(pcm.buffer, pcm.byteOffset, pcm.length)
  const captured = new Uint32Array(q.heard.buffer)
  let nonzero = false
  for (let i = 0; i < frames; i += 509) {
    const n = Math.min(509, frames - i)
    replay.render(n)
    for (let j = 0; j < n; j++) {
      if (bits[j] !== captured[i + j]) throw Error('Replay mismatch at ' + (i + j))
      if (pcm[j]) nonzero = true
    }
  }
  if (!nonzero || !replay.stat(11)) throw Error('Incomplete rendering')
  return frames
}
