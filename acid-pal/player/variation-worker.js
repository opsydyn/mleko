import { engine, pack, readProject } from './variation-engine.js'
let run, last
self.onmessage = ({ data }) => {
  try {
    if (data.wasm) run = engine(new WebAssembly.Module(data.wasm))
    if (data.save) {
      const bytes = pack(last, data.settings)
      self.postMessage({ bytes }, [bytes.buffer])
      return
    }
    const { archive, panel, review } = data.file ? readProject(data.file) : data
    // A file can select an audition, never authorize an operation.
    const action = data.file ? (review ?? { kind: 'review', name: panel?.name }) : data.action
    last = run(archive, action)
    // Keep the exact audition in this worker for offline export.
    const { midi, ...audition } = last
    self.postMessage({ ...audition, settings: panel?.settings, queue: review?.proposals.map((p) => p.branch) })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
