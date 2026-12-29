// Offline export only. Stream the PCM into a stored ZIP entry in bounded
// chunks so long scores do not need a second complete float buffer.
import { Zip, ZipPassThrough, ZipDeflate, strToU8 } from 'fflate'
import { engine } from './chain-engine.ts'
import { checkMidi, prepareLive, clipWriter } from './chain-live.js'
import { stemPlan, stemWriter } from './chain-stems.js'

function header(frames, rate) {
  const bytes = new Uint8Array(44)
  const view = new DataView(bytes.buffer)
  const size = frames * 3
  const u32 = (i, n) => view.setUint32(i, n, true)
  const u16 = (i, n) => view.setUint16(i, n, true)
  bytes.set(strToU8('RIFF'))
  u32(4, 36 + size + (size & 1))
  bytes.set(strToU8('WAVEfmt '), 8)
  u32(16, 16)
  u16(20, 1)
  u16(22, 1)
  u32(24, rate)
  u32(28, rate * 3)
  u16(32, 3)
  u16(34, 24)
  bytes.set(strToU8('data'), 36)
  u32(40, size)
  return bytes
}

export function pack(
  { module, bytes, take, range, moment = false, scoreClock, exact = false, preview = false, pair = false, bounded = false, stems = false, live = false },
  send,
) {
  if (moment && (!preview || !pair || !range || exact || bounded || stems || live))
    throw Error('Favourite playback needs two passages.')
  if (exact && (!take || !preview || range || pair || live || stems || bounded))
    throw Error('Buffered replay requires one complete take.')
  if (bounded && (!preview || !range || !pair || take))
    throw Error('A song window needs two scores and a range.')
  const run = engine(module)
  run.input(bytes, +take)
  const info = run.info()
  if (live) {
    if (info.stop !== null) throw Error('Live ZIP needs a complete pass. Use DAW ZIP for an early stop.')
    stems = true
  }
  if (stems && (range || preview)) throw Error('Export stems from the full arrangement.')
  const plan = stems ? stemPlan(info, take) : null
  if (
    live &&
    (plan.parts.length + 2) * (44 + info.frames * 3 + 1) + plan.parts.length * 45 > 512 * 1024 * 1024
  )
    throw Error('Live WAVs exceed 512 MiB. Use fewer sections or export the DAW ZIP.')
  let { rate, starts, order, frames } = info
  // A single favourite compares a score (normally 48 kHz) to its take.
  // Use Rust's absolute bar boundaries from that recording for both sides.
  // Scaling the 48 kHz boundaries would round fractional frames twice.
  if (scoreClock) {
    if (!moment || take || starts.length !== scoreClock.starts.length)
      throw Error('Only a favourite backing score can use its recording clock.')
    rate = scoreClock.rate
    starts = scoreClock.starts
    frames = starts.at(-1)
  }
  if (exact && (rate !== 48000 || frames > 16 * 1024 * 1024))
    throw Error('Use Replay for takes above 64 MiB of PCM or at another sample rate.')
  let score = run,
    start = 0,
    edge = 0
  if (range) {
    const [first, last] = range
    if (
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < 1 ||
      last < first ||
      last > order.length
    )
      throw Error('Choose a valid bar range.')
    // Only exports and original loops create a new musical seam. A song
    // comparison is a tapered slice of the existing continuous timeline.
    if (!bounded && !moment) {
      score = engine(module)
      score.input(run.clip(first, last), 0)
    }
    start = starts[first - 1]
    if (starts[last] > (info.stop ?? frames))
      throw Error('This take ends inside the selection. Choose complete recorded bars.')
    frames = starts[last] - start
    starts = starts.slice(first - 1, last + 1).map((n) => n - start)
    order = order.slice(first - 1, last)
    edge = Math.round(rate * 0.002)
  }
  const audio = { run, exact, moment, rate, start, frames, edge, full: !range, window: bounded ? range : undefined }
  if (preview) {
    // Looping needs a contiguous AudioBuffer as well as a worker-side copy.
    // Keep each below 64 MiB. File export always uses bounded chunks.
    if (frames * (pair ? 2 : 1) > 16 * 1024 * 1024)
      throw Error('Loop too large for memory playback. Choose fewer bars or export the ZIP.')
    return render(audio, send)
  }
  const zip = new Zip((error, data, final) => {
    if (error) throw error
    send({ data, final })
  })
  const entry = (name, compress = false) => {
    const stream = compress ? new ZipDeflate(name, { level: 1 }) : new ZipPassThrough(name)
    stream.mtime = new Date(2000, 0, 1)
    zip.add(stream)
    return stream
  }
  const prefix = range ? 'Loop' : 'Chain'
  entry(prefix + '.json').push(score.score(), true)
  const midi = score.midi()
  // The worker transfers the bytes when the entry closes. Keep just the summary.
  const summary = checkMidi(midi, JSON.parse(new TextDecoder().decode(score.score())))
  entry(prefix + '.mid').push(midi, true)
  const clips = live ? prepareLive(module, score, plan, summary, entry) : null
  if (range) {
    entry(take ? 'Source.take.json' : 'Source.json').push(bytes, true)
    entry('Range.json').push(
      strToU8(
        JSON.stringify(
          {
            first_bar: range[0],
            last_bar: range[1],
            start_frame: start,
            end_frame_exclusive: start + frames,
            rate,
            frames,
            edge_frames: edge,
            source: take ? 'take' : 'score',
          },
          null,
          2,
        ) + '\n',
      ),
      true,
    )
  } else if (take) entry('Performance.take.json').push(bytes, true)
  const cues = ['bar,pattern,start_frame,end_frame_exclusive,rate,recorded_frames']
  order.forEach((p, i) =>
    cues.push(
      [
        i + 1,
        p,
        starts[i],
        starts[i + 1],
        rate,
        Math.max(0, Math.min(frames, starts[i + 1]) - starts[i]),
      ].join(','),
    ),
  )
  entry('Bars.csv').push(strToU8(cues.join('\n') + '\n'), true)
  if (plan) entry('Stems.json').push(strToU8(JSON.stringify(plan, null, 2) + '\n'), true)
  const routing = info.monitor ? [
    'Direct Duet audio includes both voices. The score and MIDI carry the sequenced line only.',
    'Keep the original take to replay the player with exact timing, slides and releases.',
  ] : []
  entry('Readme.txt').push(
    strToU8(
      range
        ? [
            'ACID PAL   /   Bars ' + range[0] + ' through ' + range[1],
            ...routing,
            'Repeat Loop.wav at its original tempo. Use the tempo in Loop.mid.',
            'The WAV preserves the incoming voice state and knob motion. Both edges taper over 2 ms.',
            'Loop.json and Loop.mid contain the selected bars starting at bar one. Bars.csv is relative to the loop.',
            'Range.json gives source frame boundaries. Open the Source file to recreate the performance.',
          ].join('\n') + '\n'
        : [
            'ACID PAL   /   Chain studio',
            ...routing,
            'Import the WAV at bar one. Its resolution is mono 24-bit PCM at ' + rate + ' Hz.',
            'Chain.mid contains the complete note arrangement on channel 1. Keep the embedded tempo.',
            'Bars.csv marks the full arrangement on the Rust sample clock. End frames are exclusive.',
            'Open Chain.json in ACID PAL to edit the bank and planned bars.',
            ...(plan
              ? [
                  'Stems/ splits the performance by section. Place every stem at bar one with warping off.',
                  'Use unity gain and identical pan. Mute the reference WAV in the root of this folder.',
                  'Stems.json gives exact frame positions and the short complementary fades after each boundary.',
                  plan.group_bars
                    ? 'No labels were set, so each group spans up to four bars.'
                    : 'Unmarked bars have their own files.',
                ]
              : []),
            take
              ? 'The WAV follows Performance.take.json, including synth controls, mixer moves and any early stop. The MIDI contains the full chain.'
              : 'The WAV follows the score. Use Record to capture manual turns and launches.',
          ].join('\n') + '\n',
    ),
    true,
  )
  const stream = entry(range ? 'Loop.wav' : take ? 'Performance.wav' : 'Chain.wav')
  stream.push(header(frames, rate))
  const progress =
    (offset) =>
    ({ progress }) =>
      send({ progress: offset + Math.floor(progress / (live ? 3 : 2)) })
  render(audio, plan ? progress(0) : send, stream)
  stream.push(new Uint8Array(frames & 1), true)
  if (plan) {
    // A second deterministic pass keeps the master and stem ZIP entries
    // sequential, even when a session is longer than the loop memory limit.
    const writer = stemWriter(plan, entry, header)
    render(audio, progress(live ? 33 : 50), writer)
    writer.finish()
  }
  if (clips) {
    const writer = clipWriter(clips, entry, header)
    render(audio, progress(66), writer)
    writer.finish()
    send({ progress: 100 })
  }
  zip.end()
}

// Both outputs consume the same quantized samples. The worker retains only
// block-sized scratch space during export, even for long arrangements.
function render({ run, exact, moment, rate, start, frames, edge, full, window }, send, stream) {
  const buffer = window ? run.window(...window) : run.start(rate, false)
  const origin = run.stat(13)
  const pcm = stream ? null : new Float32Array(frames)
  const trace = []
  let last = -1
  const progress = (at) => {
    const n = Math.floor((100 * (at - origin)) / (start + frames - origin))
    if (n !== last) send({ progress: n })
    last = n
  }
  // Full prefix for exports, or one silent bar for a bounded song proposal.
  for (let pos = origin; pos < start; ) {
    const n = Math.min(start - pos, buffer.length)
    run.render(n)
    pos += n
    progress(pos)
  }
  if (pcm) run.stat(15) // discard the peak of the skipped prefix
  for (let offset = 0; offset < frames; ) {
    const count = Math.min(frames - offset, 65536)
    const data = stream ? new Uint8Array(count * 3) : null
    let dst = 0
    for (let i = 0; i < count; i += buffer.length) {
      const n = Math.min(buffer.length, count - i)
      run.render(n)
      // Live replay uses the original floats, including any recorded stop fade.
      if (exact) pcm.set(buffer.subarray(0, n), offset + i)
      else for (let j = 0; j < n; j++) {
        let v = buffer[j]
        if (edge) {
          const index = offset + i + j
          const distance = Math.min(index, frames - 1 - index)
          if (distance < edge) v = Math.fround(v * (0.5 - 0.5 * Math.cos((Math.PI * distance) / edge)))
        }
        // Performance comparisons preserve the played floats inside the taper.
        if (moment) {
          pcm[offset + i + j] = v
          continue
        }
        if (!(Math.abs(v) < 1))
          throw Error('A sample exceeds the WAV range. Reduce the controls and try again.')
        // The CLI scales in f32 and rounds half away from zero.
        const x = Math.sign(v) * Math.round(Math.fround(Math.abs(v) * 8388607))
        if (pcm) pcm[offset + i + j] = x / 8388608
        else {
          data[dst++] = x
          data[dst++] = x >> 8
          data[dst++] = x >> 16
        }
      }
      if (pcm) {
        const { peak, values, mix, bar, pattern, step } = run.status()
        trace.push({ peak, values, mix, bar, pattern, step })
      }
    }
    if (stream) stream.push(data)
    offset += count
    progress(offset)
  }
  if (run.stat(13) !== start + frames || (full && !run.stat(11))) throw Error('The render did not finish.')
  if (pcm) send({ pcm, trace, rate, stride: buffer.length })
}
