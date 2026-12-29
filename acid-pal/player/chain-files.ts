// WKWebView does not implement browser downloads or folder handles. AppKit
// owns the pickers and the paths. Send one bounded chunk at a time per file.
import { bridge } from './chain-native.ts'

const chunk = 768 * 1024
type Open = { id?: number; size: number; name: string }
export function nativeFiles() {
  const send = bridge('acidFiles')
  if (!send) return
  const cancel = (id: number) => send({ kind: 'cancel', id }).catch(() => {})
  async function read(request: object) {
    const { id, size, name } = await send!<Open>(request)
    if (id === undefined) return
    try {
      if (!Number.isSafeInteger(size) || size > 64 * 1024 * 1024) throw Error('Invalid file size.')
      const bytes = new Uint8Array(size)
      let offset = 0
      for (;;) {
        const { data, done } = await send!<{ data: string; done: boolean }>({ kind: 'read', id })
        const raw = atob(data)
        if ((!raw.length && size) || raw.length > chunk || offset + raw.length > size)
          throw Error('Invalid input chunk.')
        for (let i = 0; i < raw.length; i++) bytes[offset++] = raw.charCodeAt(i)
        if (done !== (offset === size)) throw Error('Incomplete file transfer.')
        if (done) return new File([bytes], name, { type: 'application/json' })
      }
    } catch (e) {
      await cancel(id)
      throw e
    }
  }
  return {
    open: () => read({ kind: 'open' }),
    async save(name: string, content: Uint8Array | Blob) {
      const size = content instanceof Blob ? content.size : content.length
      const { id } = await send<{ id?: number }>({ kind: 'save', name, size })
      if (id === undefined) return false
      try {
        let offset = 0
        do {
          const bytes = content instanceof Blob
            ? new Uint8Array(await content.slice(offset, offset + chunk).arrayBuffer())
            : content.subarray(offset, offset + chunk)
          let raw = ''
          for (let i = 0; i < bytes.length; i += 16384)
            raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
          offset += bytes.length
          const { saved } = await send<{ saved: boolean }>({ kind: 'write', id, data: btoa(raw) })
          if (saved !== (offset === size)) throw Error('Incomplete save.')
        } while (offset < size)
        return true
      } catch (e) {
        await cancel(id)
        throw e
      }
    },
    async link() {
      const { linked } = await send<{ linked?: boolean }>({ kind: 'link' })
      if (linked) return async (idle: boolean) => {
        const file = await read({ kind: 'pollLink', idle })
        if (file) return new Uint8Array(await file.arrayBuffer())
      }
    },
    unlink: () => send({ kind: 'unlink' }),
    dirty: (dirty: boolean) => send({ kind: 'dirty', dirty }),
    copy: (text: string) => send({ kind: 'copyTiming', text }),
  }
}
