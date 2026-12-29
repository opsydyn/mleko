// Plan against Rust's absolute downbeats. An early stop can fall inside any
// section, including the first one. No stem is emitted for an unplayed span.
export function stemPlan({ starts, sections, frames, rate, order }, take) {
  const parts = []
  const group = sections.length ? null : 4
  let first = 1
  const add = (name, last) => {
    const start = starts[first - 1]
    if (start >= frames) return
    const end = Math.min(frames, starts[last])
    while (starts[last - 1] >= end) last--
    const number = String(parts.length + 1).padStart(3, '0')
    // Names have already passed Rust validation. Keep paths flat and unique
    // even for repeated names or character sets that the DAW cannot display.
    const file = 'Stems/' + number + '-' + name.replace(/[^A-Za-z0-9_-]+/g, '-') + '.wav'
    parts.push({
      file,
      name,
      first_bar: first,
      last_bar: last,
      start_frame: start,
      end_frame_exclusive: end,
      fade_in_frames: start ? Math.min(Math.round(rate * 0.002), end - start) : 0,
    })
    first = last + 1
  }
  if (group) {
    for (let i = 0; i < order.length; i += group) add('Bars-' + (i + 1), Math.min(i + group, order.length))
  } else {
    for (const section of sections) {
      if (first < section.first) add('Unmarked', section.first - 1)
      add(section.name, section.last)
    }
    if (first <= order.length) add('Unmarked', order.length)
  }
  if ((parts.length + 1) * (44 + frames * 3 + (frames & 1)) > 512 * 1024 * 1024)
    throw Error('Stem WAVs exceed 512 MiB. Use fewer sections or export the full DAW ZIP.')
  return {
    format: 'acid-pal/section-stems/1',
    master: take ? 'Performance.wav' : 'Chain.wav',
    rate,
    frames,
    group_bars: group,
    parts,
  }
}

// Only one compressed file is open at a time. At each seam, keep at most
// 2 ms of incoming samples until we finish padding the outgoing stem.
export function stemWriter({ frames, rate, parts }, entry, header) {
  const zero = new Uint8Array(65536 * 3)
  function silence(stream, n) {
    for (let left = n * 3; left > 0; left -= zero.length) stream.push(zero.subarray(0, left))
  }
  const open = (part) => {
    const stream = entry(part.file, true)
    stream.push(header(frames, rate))
    silence(stream, part.start_frame)
    return stream
  }
  let index = 0,
    pos = 0,
    stream = open(parts[0]),
    pending
  const close = () => {
    silence(stream, frames - pos)
    stream.push(new Uint8Array(frames & 1), true)
  }
  return {
    push(data) {
      let offset = 0
      while (offset < data.length) {
        const left = parts[index].end_frame_exclusive - pos
        const available = (data.length - offset) / 3
        if (left > 0) {
          const n = Math.min(left, available)
          stream.push(data.subarray(offset, offset + 3 * n))
          pos += n
          offset += n * 3
          continue
        }
        const next = parts[index + 1]
        const fade = next.fade_in_frames
        const used = pos - next.start_frame
        const count = Math.min(available, fade - used)
        pending ??= new Uint8Array(3 * fade)
        const tail = new Uint8Array(3 * count)
        for (let j = 0; j < count; j++, offset += 3) {
          const i = used + j
          const v = data[offset] | (data[offset + 1] << 8) | ((data[offset + 2] << 24) >> 8)
          const gain = 0.5 - 0.5 * Math.cos((Math.PI * (i + 1)) / (fade + 1))
          // Quantize only once and allocate the exact integer remainder.
          const incoming = Math.round(v * gain)
          for (let b = 0; b < 3; b++) {
            pending[3 * i + b] = incoming >> (8 * b)
            tail[3 * j + b] = (v - incoming) >> (8 * b)
          }
        }
        stream.push(tail)
        pos += count
        if (used + count === fade) {
          close()
          index++
          stream = open(next)
          stream.push(pending)
          pending = undefined
        }
      }
    },
    finish() {
      if (pos !== frames || index !== parts.length - 1) throw Error('Incomplete stem render.')
      close()
    },
  }
}
