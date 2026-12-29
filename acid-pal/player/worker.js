import { renderPair } from './render.js'

self.onmessage = ({ data }) => {
  try {
    const bytes = renderPair(data)
    self.postMessage({ bytes }, [bytes.buffer])
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
