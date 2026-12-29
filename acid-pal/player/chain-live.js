import { strToU8 } from 'fflate'
import { engine } from './chain-engine.ts'

// Independently read the precise SMF subset emitted by the generic MIDI route.
// Derive expectations from the public 16-step score, never the Rust event list.
export function checkMidi(bytes, score) {
  function check(condition) {
    if (!condition) throw Error('MIDI does not match the score at byte ' + pos + '.')
  }
  let pos = 0,
    tick = 0
  const byte = () => {
    check(pos < bytes.length)
    return bytes[pos++]
  }
  const word = () => byte() * 256 + byte()
  function delta() {
    let n = 0
    for (let i = 0; i < 4; i++) {
      const b = byte()
      n = 128 * n + (b & 127)
      if (b < 128) return n
    }
    throw Error('MIDI delta exceeds four bytes.')
  }
  const markers = score.sections ?? []
  let marker = 0
  function event(at, ...data) {
    while (marker < markers.length && (markers[marker].first - 1) * 19200 <= at) {
      const section = markers[marker++]
      const name = strToU8(section.name)
      expect((section.first - 1) * 19200, 255, 6, name.length, ...name)
    }
    expect(at, ...data)
  }
  function expect(at, ...data) {
    tick += delta()
    check(tick === at)
    for (const n of data) check(byte() === n)
  }
  check(word() === 0x4d54 && word() === 0x6864 && word() === 0 && word() === 6)
  check(word() === 0 && word() === 1 && word() === 4800)
  check(word() === 0x4d54 && word() === 0x726b)
  check(word() * 65536 + word() === bytes.length - 22)
  const tempo = Math.round(60000000 / score.bpm)
  expect(0, 255, 81, 3, tempo >> 16, (tempo >> 8) & 255, tempo & 255)
  expect(0, 255, 88, 4, 4, 2, 24, 8)
  const order = score.performance?.map((p) => p.pattern) ?? score.patterns.map((_, i) => i + 1)

  let held = null,
    notes = 0,
    accents = 0,
    slides = 0
  for (let i = 0; i < order.length; i++) {
    const at = (k) => i * 19200 + k * 1200 + (k % 2) * (score.swing - 50) * 24

    const cells = score.patterns[order[i] - 1].steps
    for (let j = 0; j < 16; j++) {
      const n = cells[j].note
      if (!n) continue
      if (n.pitch !== held) {
        event(at(j), 144, n.pitch, n.accent ? 120 : 78)
        notes++
        if (n.accent) accents++
        if (held !== null) event(at(j), 128, held, 0)
        held = n.pitch
      }
      while (cells[j + 1] === 'tie') j++
      if (n.slide && (j < 15 || i + 1 < order.length)) {
        slides++
        continue
      }
      const off = at(j) + Math.floor(((at(j + 1) - at(j)) * (n.gate ?? 7)) / 12)
      event(off, 128, n.pitch, 0)
      held = null
    }
  }
  event(order.length * 19200, 255, 47, 0)
  check(pos === bytes.length && held === null)
  return { notes, accents, slides, markers: marker, ticks: tick }
}

export function prepareLive(module, score, plan, summary, entry) {
  const doc = JSON.parse(new TextDecoder().decode(score.score()))
  const host = engine(module)
  const clips = plan.parts.map((p) => {
    const file = p.file.replace(/^Stems\//, 'Clips/').slice(0, -4)
    try {
      host.input(score.clip(p.first_bar, p.last_bar), 0)
    } catch (e) {
      throw Error(p.name + ' needs a valid slide at its loop boundary. ' + e.message)
    }
    const notes = host.midi()
    const stats = checkMidi(notes, JSON.parse(new TextDecoder().decode(host.score())))
    entry(file + '.mid').push(notes, true)
    return {
      file,
      name: p.name,
      first: p.first_bar,
      last: p.last_bar,
      start: p.start_frame,
      frames: p.end_frame_exclusive - p.start_frame,
      ...stats,
    }
  })
  const edge = Math.round(plan.rate * 0.002)
  const manifest = {
    format: 'acid-pal/live-import/1',
    bpm: doc.bpm,
    meter: '4/4',
    rate: plan.rate,
    ppqn: 4800,
    channel: 1,
    edge,
    master: plan.master,
    summary,
    clips,
  }
  entry('Live.json').push(strToU8(JSON.stringify(manifest, null, 2) + '\n'), true)
  entry('Live.txt').push(
    strToU8(
      [
        'ACID PAL  /  Ableton Live import',
        'Set the project to ' + doc.bpm + ' BPM and 4/4. Use ' + plan.rate + ' Hz for sample comparisons.',
        'Arrangement View',
        'Turn off automatic warping and clip fades. Place ' + plan.master + ' at 1.1.1.',
        'To mix the sections, mute the master reference and place every file in Stems on a separate mono-compatible track at 1.1.1 with identical pan and unity gain.',
        'Import Chain.mid on a MIDI track. Use a monophonic instrument. Disable grid quantization to keep the printed swing.',
        'Session View',
        'Each Clips pair starts locally at beat one. Set the loop length in bars as listed below. Launch one section per scene.',
        'The clip edges have 2 ms tapers. Use the full master for continuous slides across sections.',
        'Velocity 120 indicates accents, 78 ordinary attacks. Slides order a new pitch before releasing the old one at the same tick.',
        'Legato handling depends on the receiver. The WAVs preserve the exact voice and knob moves. MIDI carries notes, tempo, meter and markers.',
        'Live.json and Bars.csv give positions if your importer discards markers or trims trailing rests.',
        '',
        ...clips.map(
          (c) => c.file + '  /  ' + (c.last - c.first + 1) + ' bars  /  source ' + c.first + '.1.1',
        ),
      ].join('\n') + '\n',
    ),
    true,
  )
  return manifest
}

// Split a continuous second copy of the master without restarting the filter
// for each clip. Only modify the short edges of the individual clip files.
export function clipWriter({ clips, rate, edge }, entry, header) {
  let index = 0,
    pos = 0,
    stream
  return {
    push(data) {
      let offset = 0
      while (offset < data.length) {
        const clip = clips[index]
        if (!stream) {
          stream = entry(clip.file + '.wav')
          stream.push(header(clip.frames, rate))
        }
        const count = Math.min((data.length - offset) / 3, clip.frames - pos)
        const block = data.slice(offset, offset + count * 3)
        if (pos < edge || pos + count > clip.frames - edge) {
          for (let i = 0; i < count; i++) {
            const d = Math.min(pos + i, clip.frames - 1 - pos - i)
            if (d >= edge) continue
            const k = i * 3
            const sample = block[k] | (block[k + 1] << 8) | ((block[k + 2] << 24) >> 8)
            const v = Math.round(sample * (0.5 - 0.5 * Math.cos((Math.PI * d) / edge)))
            for (let b = 0; b < 3; b++) block[k + b] = v >> (8 * b)
          }
        }
        stream.push(block)
        pos += count
        offset += count * 3
        if (pos === clip.frames) {
          stream.push(new Uint8Array(pos & 1), true)
          stream = undefined
          pos = 0
          index++
        }
      }
    },
    finish() {
      if (stream || index !== clips.length) throw Error('Incomplete clip render.')
    },
  }
}
