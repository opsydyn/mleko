import { engine } from './chain-engine.ts'
import { channels } from './channels.ts'

export const format = 'acid-pal/chain-project/1'
export const limit = 24 * 1024 * 1024
export const curves = ['linear', 'ease_in', 'ease_out', 'smooth']
const encode = (value: string) => new TextEncoder().encode(value)
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
export type Project = {
  format: string
  name: string
  score: string
  take: string | null
  alternate: string | null
  phrase: string | null
  review: string | null
  sideB: boolean
  first: number
  last: number
  bar: number
  pattern: number
  step: number
  lane: number
  seed: number
  held: readonly (number | null)[]
  curve: string
  eco: boolean
  small: boolean
}

export function serialize(project: Project) {
  const bytes = encode(JSON.stringify(project))
  if (bytes.length > limit) throw Error('Project exceeds 24 MiB. Save the takes separately.')
  return bytes
}

// Validate every attachment in scratch instances before replacing any live state.
// Keep revision-bearing documents as text even above the JS safe integer range.
export function validate(module: WebAssembly.Module, bytes: Uint8Array) {
  if (bytes.length > limit) throw Error('Project exceeds 24 MiB.')
  const p: Project = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  if (
    p?.format !== format ||
    typeof p.name !== 'string' ||
    p.name.length > 255 ||
    typeof p.score !== 'string' ||
    [p.take, p.alternate, p.phrase, p.review].some((v) => v !== null && typeof v !== 'string') ||
    [p.eco, p.small, p.sideB].some((v) => typeof v !== 'boolean') ||
    (p.alternate !== null && p.take === null) ||
    (p.sideB && p.alternate === null) ||
    (p.review !== null && p.take !== null)
  )
    throw Error('Invalid project contents.')
  const score = engine(module)
  score.input(encode(p.score), 0)
  const original = decode(score.score())
  const info = score.info()
  const integer = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi
  if (
    !integer(p.bar, 1, info.order.length) ||
    !integer(p.pattern, 1, JSON.parse(original).patterns.length) ||
    !integer(p.step, 1, 16) ||
    !integer(p.lane, 0, 4) ||
    !integer(p.seed, 0, 0xffffffff) ||
    !integer(p.first, 1, p.last) ||
    !integer(p.last, 1, info.order.length) ||
    !curves.includes(p.curve) ||
    !Array.isArray(p.held) ||
    p.held.length !== 5 ||
    p.held.some((v, i) => v !== null && (!Number.isFinite(v) || v < channels[i].min || v > channels[i].max))
  )
    throw Error('Invalid project controls or range.')
  const phrase = p.phrase === null ? undefined : score.readPhrase(encode(p.phrase))
  if (p.review !== null) score.review(encode(p.review))
  function take(raw: string | null) {
    if (raw === null) return
    const h = engine(module)
    const data = encode(raw)
    h.input(data, 1)
    const captured = decode(h.score())
    const t = h.info()
    if (captured !== original) score.input(h.score(), 5)
    return { data, info: t, unsaved: false, captured, doc: JSON.parse(captured) }
  }
  const a = take(p.take)
  const b = take(p.alternate)
  if (
    b &&
    (!a ||
      b.captured !== a.captured ||
      b.info.frames !== a.info.frames ||
      b.info.rate !== a.info.rate ||
      b.info.stop !== a.info.stop ||
      b.info.wave !== a.info.wave)
  )
    throw Error('Take pair does not match.')
  return { p, score: score.score(), phrase, a, b }
}

// One read/write transaction rotates the two completed snapshots. A tab
// holding an old generation must not overwrite work saved by a second tab.
export function recovery() {
  const store = 'snapshots'
  let generation = 0
  let preservePrevious = false
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('acid-pal-chain', 1)
    req.onupgradeneeded = () => req.result.createObjectStore(store)
    req.onerror = req.onblocked = () => reject(Error('Local recovery is unavailable.'))
    req.onsuccess = () => resolve(req.result)
  })
  async function read() {
    const connection = await db
    return new Promise<Uint8Array[]>((resolve, reject) => {
      const tx = connection.transaction(store)
      const s = tx.objectStore(store)
      const current = s.get('current'),
        previous = s.get('previous'),
        rev = s.get('revision')
      tx.oncomplete = () => {
        generation = rev.result ?? 0
        resolve([current.result, previous.result].filter((data) => data instanceof Uint8Array))
      }
      tx.onabort = () => reject(Error('Could not read local recovery.'))
    })
  }
  async function write(bytes: Uint8Array) {
    const connection = await db
    return new Promise<void>((resolve, reject) => {
      const tx = connection.transaction(store, 'readwrite')
      const s = tx.objectStore(store)
      const current = s.get('current'),
        rev = s.get('revision')
      let conflict = false
      rev.onsuccess = () => {
        if ((rev.result ?? 0) !== generation) {
          conflict = true
          tx.abort()
          return
        }
        if (!preservePrevious && current.result instanceof Uint8Array) s.put(current.result, 'previous')
        s.put(bytes, 'current')
        s.put(generation + 1, 'revision')
      }
      tx.oncomplete = () => {
        preservePrevious = false
        generation++
        resolve()
      }
      tx.onabort = () =>
        reject(
          Error(
            conflict
              ? 'Newer session in another tab. Save a project file.'
              : 'Local save failed. Save a project file.',
          ),
        )
    })
  }
  return {
    read,
    write,
    usedPrevious: () => {
      preservePrevious = true
    },
  }
}

// One atomic IndexedDB value. The v1 Chain project and journal remain opaque,
// independently validated UTF-8 documents. Old project-only saves still open.
const recoveryTag = 0x41503138 // AP18
export function recoveryBytes(project: Uint8Array, bundle: Uint8Array, plan: string) {
  const id = encode(plan)
  const out = new Uint8Array(12 + id.length + project.length + bundle.length)
  const fields = new DataView(out.buffer)
  fields.setUint32(0, recoveryTag)
  fields.setUint32(4, project.length)
  fields.setUint32(8, id.length)
  out.set(id, 12)
  out.set(project, 12 + id.length)
  out.set(bundle, 12 + id.length + project.length)
  return out
}

export function recoveryParts(bytes: Uint8Array) {
  const fields = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  if (fields.getUint32(0) !== recoveryTag) return { project: bytes, bundle: undefined, plan: '' }
  const size = fields.getUint32(4)
  const n = fields.getUint32(8)
  const start = 12 + n,
    end = start + size
  if (end >= bytes.length || size > limit || (n !== 0 && n !== 64)) throw Error('Invalid recovery length.')
  return {
    project: bytes.subarray(start, end),
    bundle: bytes.subarray(end),
    plan: decode(bytes.subarray(12, start)),
  }
}
