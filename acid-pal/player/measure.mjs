// Build-time render from the same module the worklet will use. The timeline
// always shows the original performance, even when controls are held.
export function measure(module, references, accent = false, fitted = false) {
  const api = new WebAssembly.Instance(module).exports
  const address = api.init(fitted)
  const pcm = new Float32Array(api.memory.buffer, address, 512)
  const columns = 840
  const frames = api.frames()
  const waves = Array.from({length: 4}, () => ({
    low: Array(columns).fill(0), high: Array(columns).fill(0)
  }))
  const error = [0, 0, 0, 0]
  const peak = [0, 0, 0, 0]
  const start = performance.now()
  api.compare_accent(accent)
  api.play(1)
  for (let i = 0; i < frames; i += 128) {
    const n = Math.min(128, frames - i)
    api.render_stems(n)
    for (let j = 0; j < n; j++) {
      const col = Math.floor((i + j) * columns / frames)
      for (let k = 0; k < 4; k++) {
        const sample = pcm[j * 4 + k]
        const {low, high} = waves[k]
        low[col] = Math.min(low[col], sample)
        high[col] = Math.max(high[col], sample)
        peak[k] = Math.max(peak[k], Math.abs(sample))
        if (references) {
          const ref = references[k].readIntLE(3 * (i + j), 3) / 8388608
          error[k] = Math.max(error[k], Math.abs(ref - sample))
        }
      }
    }
  }
  console.log('Pressure · %d frames × 4 · %d ms', frames, Math.round(performance.now() - start))
  for (const [k, {low, high}] of waves.entries()) {
    for (const series of [low, high]) {
      for (let i = 0; i < series.length; i++) series[i] = +(series[i] / peak[k]).toFixed(3)
    }
  }
  return { waves, frames, error, peak }
}
