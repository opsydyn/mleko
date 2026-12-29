import { fingerprint } from './song-history.ts'
import { pack } from './chain-pack.js'
self.onmessage = ({ data }) => {
  try {
    pack(data, (msg) => {
      if (msg.pcm && data.pair && !data.take && !data.moment) msg.hash = fingerprint(data.module, msg.pcm)
      self.postMessage(msg, msg.data ? [msg.data.buffer] : msg.pcm ? [msg.pcm.buffer] : [])
    })
  } catch (error) {
    self.postMessage({ error: String(error.message || error) })
  }
}
