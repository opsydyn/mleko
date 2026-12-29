// Offline only. The browser never edits a score or combines patterns.
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate'
import { prepareLoop } from './variation-audio.ts'
import { measure, wave } from './render.js'

const filename = (i) => 'branches/history/' + String(i + 1).padStart(8, '0') + '.json'
const limit = 1024 * 1024
export function readProject(data) {
  if (data[0] !== 0x50 || data[1] !== 0x4b) {
    if (data.length > 4 * limit) throw Error('Use a score or an ACID PAL review file.')
    const text = strFromU8(data)
    const input = JSON.parse(text)
    if (input?.format === 'acid-pal-review-v1') {
      const { archive, expected, proposals } = input
      return { archive, review: { kind: 'proposals', expected, proposals } }
    }
    if (data.length > limit) throw Error('Use a score up to 1 MiB.')
    return { archive: { base: text, history: [] } }
  }
  // Read only project data and a small panel preference file. Ignore embedded audio.
  let total = 0
  const seen = new Set()
  const files = unzipSync(data, {
    filter: ({ name, originalSize }) => {
      if (name === 'panel.json') return originalSize <= 2048
      if (
        name !== 'branches/base.json' &&
        !(name.startsWith('branches/history/') && name.endsWith('.json'))
      )
        return false
      total += originalSize
      if (seen.has(name) || seen.size >= 513 || total > limit)
        throw Error('Invalid or oversized project history.')
      seen.add(name)
      return true
    },
  })
  const base = files['branches/base.json']
  if (!base) throw Error('Choose a project ZIP containing branches/base.json or an ACID PAL score.')
  const history = Array.from({ length: seen.size - 1 }, (_, i) => {
    if (!files[filename(i)]) throw Error('Incomplete project history.')
    return strFromU8(files[filename(i)])
  })
  const panel = files['panel.json'] ? JSON.parse(strFromU8(files['panel.json'])) : undefined
  return { archive: { base: strFromU8(base), history }, panel }
}

function balance(raw) {
  // All-rest arrangements are valid. A take below the loudness gate has no
  // meaningful match, so preserve both sides at unity and omit the target.
  if (raw.includes(null)) {
    const levels = raw.map((m) => ({ lufs: null, peakDbfs: null, ...m, gainDb: 0 }))
    return { levels, target: null }
  }
  const target = Math.min(-22, ...raw.map((m) => m.lufs - m.peakDbfs - 1.5))
  const levels = raw.map(({ lufs, peakDbfs }) => ({ lufs, peakDbfs, gainDb: target - lufs }))
  return { levels, target }
}

// Use Rust's clock and preserve all the preceding filter and envelope history.
// Measure from the already matched tracks so loop gains are relative to Full.
function listeningLoop(view, audio) {
  if (!view.agent?.note) return
  const bars = view.changes.flatMap((change) => change.bars)
  if (!bars.length) return
  const first = view.clock[(Math.min(...bars) - 1) * 16]
  const end = view.clock[Math.max(...bars) * 16]
  const raw = audio.map((pcm) => {
    const samples = pcm.slice(first, end)
    prepareLoop(samples)
    return measure(samples, { allowSilence: true })
  })
  // A silent excerpt has no meaningful relative gain. Retain the full-take gains.
  return raw.every(Boolean) ? { first, end, ...balance(raw) } : { first, end }
}

export function engine(module) {
  const api = new WebAssembly.Instance(module).exports
  function write(text) {
    const bytes = strToU8(text)
    const ptr = api.input_bytes(bytes.length)
    if (!ptr) throw Error('Project is too large for this panel.')
    new Uint8Array(api.memory.buffer, ptr, bytes.length).set(bytes)
  }
  const cache = new Map()
  function render(text, frames) {
    let item = cache.get(text)
    if (item) cache.delete(text)
    else {
      write(text)
      const ptr = api.audition(frames)
      if (!ptr) throw Error('The selected score could not be rendered.')
      const pcm = new Float32Array(api.memory.buffer, ptr, frames).slice()
      const midi = new Uint8Array(api.memory.buffer, api.audition_midi(), api.midi_len()).slice()
      item = { pcm, midi, meter: measure(pcm, { allowSilence: true }) }
    }
    cache.set(text, item)
    while (cache.size > 4) cache.delete(cache.keys().next().value)
    return item
  }
  return (archive, action) => {
    write(JSON.stringify([archive, action]))
    const ptr = api.review()
    const view = JSON.parse(strFromU8(new Uint8Array(api.memory.buffer, ptr, api.output_len())))
    if (typeof view === 'string') throw Error(view)
    const frames = view.clock.at(-1)
    const scores = view.candidate ? [view.main, view.candidate] : [view.main]
    const raw = scores.map((s) => render(s, frames))
    const { levels, target } = balance(raw.map((item) => item.meter))
    const audio = raw.map(({ pcm }, i) => {
      const trim = 10 ** (levels[i].gainDb / 20)
      const out = new Float32Array(pcm.length)
      for (let k = 0; k < pcm.length; k++) out[k] = pcm[k] * trim
      return out
    })
    const midi = raw.map((item) => item.midi)
    return { view, audio, midi, levels, target, loop: listeningLoop(view, audio) }
  }
}

export function pack({ view, audio, midi, levels, target, loop }, settings) {
  const files = {
    'branches/base.json': strToU8(view.archive.base),
    'branches/history/': new Uint8Array(0),
    'panel.json': strToU8(JSON.stringify({ name: view.selected, settings })),
    'scores/main.json': strToU8(view.main),
    'A-main.wav': wave(audio[0], 0),
    'A-main.mid': midi[0],
    'comparison.json': strToU8(
      JSON.stringify(
        {
          branch: view.selected,
          mainRevision: JSON.parse(view.main).revision,
          sourceRevision: view.source_revision,
          conflict: view.conflict,
          changes: view.changes,
          rate: 48000,
          frames: view.clock.at(-1),
          targetLUFS: target,
          levels,
          loop,
        },
        null,
        2,
      ),
    ),
  }
  view.archive.history.forEach((record, i) => (files[filename(i)] = strToU8(record)))
  if (view.candidate) {
    const label = view.conflict ? 'source' : 'preview'
    files['scores/' + label + '.json'] = strToU8(view.candidate)
    files['B-' + label + '.wav'] = wave(audio[1], 0)
    files['B-' + label + '.mid'] = midi[1]
  }
  return zipSync(files, { level: 0 })
}
