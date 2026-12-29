// WKWebView has no Web MIDI. Only the bundled Mac window installs this
// input-only bridge. Nothing runs until the player asks for a device list.
type Bridge = { postMessage: (text: string) => Promise<string> }
export type Source = { id: string; name: string }
type Handlers = {
  list: (sources: Source[]) => void
  ready: (source: Source) => void
  note: (status: number, pitch: number, velocity: number, stamp: number) => void
  failed: (message: string) => void
}

export function portsBridge() {
  const host = globalThis as { webkit?: { messageHandlers?: { acidPorts?: Bridge } } }
  return host.webkit?.messageHandlers?.acidPorts
}

export function nativeMidi(bridge: Bridge, handlers: Handlers) {
  let closed = false, opening = false
  let timer: number | undefined
  let session: number | undefined
  let lastList = '', lastNote = 0, forgetAt = 0

  const request = (data: object) => bridge.postMessage(JSON.stringify(data))
  const disconnect = (session: number) => {
    void request({ op: 'close', session }).catch(() => {})
  }
  const fail = (error: unknown) => {
    if (!closed) handlers.failed(error instanceof Error && error.message ? error.message : 'MIDI unavailable · use Keys')
  }
  async function discover() {
    try {
      const result = await request({ op: 'list' })
      if (closed || opening) return
      if (result !== lastList) {
        lastList = result
        handlers.list(JSON.parse(result))
      }
      if (!closed && !opening) timer = setTimeout(discover, 500)
    } catch (error) {
      if (!opening) fail(error)
    }
  }
  async function read() {
    try {
      const start = performance.now()
      const result = await request({ op: 'read', session })
      if (closed) return
      // Estimate when the host drained the queue in the performance clock
      // domain. Retain event spacing within a batch, even after a UI stall.
      const midpoint = (start + performance.now()) / 2
      for (const [status, pitch, velocity, ageUs] of JSON.parse(result)) {
        if (closed) return
        const stamp = midpoint - ageUs / 1000
        if (stamp < forgetAt) continue
        lastNote = Math.max(lastNote, stamp)
        handlers.note(status, pitch, velocity, lastNote)
      }
      // One outstanding request, no polling before arm or after close.
      if (!closed) timer = setTimeout(read, 4)
    } catch (error) {
      fail(error)
    }
  }
  return {
    discover,
    async arm(source: Source) {
      opening = true
      clearTimeout(timer)
      try {
        const id: number = JSON.parse(await request({ op: 'open', id: source.id }))
        if (closed) return disconnect(id)
        session = id
        handlers.ready(source)
        if (!closed) void read()
      } catch (error) {
        fail(error)
      }
    },
    forget() { forgetAt = performance.now() },
    close() {
      closed = true
      clearTimeout(timer)
      if (session !== undefined) disconnect(session)
    },
  }
}
