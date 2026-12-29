import { strToU8, zipSync } from 'fflate'
import { loadTake } from './take.js'

const rate = 48000
const dB = power => -0.691 + 10 * Math.log10(power)

// BS.1770 mono K-weighting at 48 kHz. Gate 400 ms windows at 100 ms hops.
export function measure(samples, { allowSilence = false } = {}) {
  const hop = rate / 10
  const blocks = []
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0
  let peak = 0, sum = 0
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]
    peak = Math.max(peak, Math.abs(x))
    const y = 1.53512485958697*x - 2.69169618940638*x1 + 1.19839281085285*x2
      + 1.69065929318241*y1 - 0.73248077421585*y2
    const z = y - 2*y1 + y2 + 1.99004745483398*z1 - 0.99007225036621*z2
    x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z
    sum += z*z
    if ((i + 1) % hop === 0) { blocks.push(sum / hop); sum = 0 }
  }
  if (blocks.length < 4) throw new Error('Record at least 0.4 seconds to match loudness.')
  const windows = []
  for (let i = 3; i < blocks.length; i++) {
    const power = (blocks[i-3] + blocks[i-2] + blocks[i-1] + blocks[i]) / 4
    if (dB(power) > -70) windows.push(power)
  }
  if (!windows.length && allowSilence && Number.isFinite(peak)) return null
  if (!windows.length || !Number.isFinite(peak)) throw new Error('Cannot level-match a silent take.')
  const mean = a => a.reduce((acc, v) => acc + v, 0) / a.length
  const gate = mean(windows) / 10
  return { lufs: dB(mean(windows.filter(v => v > gate))), peakDbfs: 20*Math.log10(peak) }
}

export function wave(samples, gainDb) {
  const length = samples.length * 3
  const data = new Uint8Array(44 + length + length % 2)
  const view = new DataView(data.buffer)
  const u16 = (i, v) => view.setUint16(i, v, true)
  const u32 = (i, v) => view.setUint32(i, v, true)
  data.set(strToU8('RIFF'), 0)
  u32(4, data.length - 8)
  data.set(strToU8('WAVEfmt '), 8)
  u32(16, 16); u16(20, 1); u16(22, 1); u32(24, rate)
  u32(28, rate * 3); u16(32, 3); u16(34, 24)
  data.set(strToU8('data'), 36)
  u32(40, length)
  const scale = 8388608 * 10 ** (gainDb / 20)
  let cursor = 44
  for (const v of samples) {
    const n = Math.round(v * scale)
    if (Math.abs(n) >= 8388608) throw new Error('WAV exceeds sample headroom.')
    data[cursor++] = n; data[cursor++] = n >> 8; data[cursor++] = n >> 16
  }
  return data
}

export function renderPair({ module, take, accent, square, fitted = false, line }) {
  const api = new WebAssembly.Instance(module).exports
  let ptr, frames
  const files = {}
  if (line) {
    const score = strToU8(JSON.stringify(line.score))
    if (score.length > 32768) throw new Error('The score exceeds 32 KiB.')
    new Uint8Array(api.memory.buffer, api.line_ptr(), score.length).set(score)
    ptr = api.init_line(score.length, fitted)
    if (!ptr) throw new Error('Cannot play this score.')
    frames = api.frames()
    if (line.motion) {
      take = line.motion.take
      frames = take.frames
      files['Pressure.motion.json'] = strToU8(JSON.stringify(line.motion))
    }
    files['Pressure.line.json'] = score
    files['Pressure.bank.json'] = strToU8(JSON.stringify(line.bank))
  } else {
    ptr = api.init(fitted)
    frames = take.frames
    files['Pressure.take.json'] = strToU8(JSON.stringify(take))
  }
  const pcm = new Float32Array(api.memory.buffer, ptr, 512)
  api.compare_accent(accent)
  if (line && !line.motion) api.play(1)
  else if (!loadTake(api, take) || !api.replay()) throw new Error('Invalid Pressure take.')
  const tracks = [new Float32Array(frames), new Float32Array(frames)]
  const offset = square ? 2 : 0
  for (let i = 0; i < frames; i += 128) {
    const n = Math.min(128, frames - i)
    api.render_stems(n)
    for (let j = 0; j < n; j++) {
      tracks[0][i+j] = pcm[4*j + offset]
      tracks[1][i+j] = pcm[4*j + offset + 1]
    }
  }
  const levels = tracks.map(measure)
  // One constant gain per pass. Lower both targets if either lacks headroom.
  const target = Math.min(-22, ...levels.map(m => m.lufs - m.peakDbfs - 1.5))
  const names = fitted ? ['Direct', 'Fitted'] : accent ? ['Direct', 'Sweep'] : ['Original', 'Revised']
  const waveName = square ? 'Square' : 'Saw'
  for (let i = 0; i < 2; i++) {
    const gain = target - levels[i].lufs
    const name = 'Pressure-' + (i ? 'B-' : 'A-') + names[i] + '-' + waveName + '.wav'
    files[name] = wave(tracks[i], gain)
    levels[i] = { name, ...levels[i], gainDb: gain }
  }
  files['levels.json'] = strToU8(JSON.stringify({rate, frames, targetLUFS: target, levels}, null, 2))
  return zipSync(files, {level: 0})
}
