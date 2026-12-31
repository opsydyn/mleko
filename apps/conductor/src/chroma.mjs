// Send one second with the real adjacent samples on both sides to Blood.
// The retained 20 Hz fingerprint costs 960 bytes per second of audio.
export function createChroma(wasm, reserve, refreshViews) {
  let first, second;
  const result = reserve(Float32Array, 20 * 12);
  const grow = (old, n) => old && old.size >= n ? old :
    reserve(Float32Array, 2 ** Math.ceil(Math.log2(n)));
  return function analyse(left, right, sampleRate, fromSecond=0, seconds=Infinity) {
    right ??= left;
    if (!left?.subarray || !right?.subarray || left.length !== right.length ||
        !Number.isInteger(sampleRate) || sampleRate < 3000 || sampleRate > 384000)
      throw RangeError('Expected equal-length PCM channels at 3–384 kHz');
    const frames = Math.max(0,Math.min(20*seconds,Math.ceil(left.length * 20 / sampleRate)-20*fromSecond));
    const out = new Float32Array(frames * 12);
    if (!frames) return out;
    const guard = Math.floor((sampleRate + 1500) / 3000) * 258;
    const n = sampleRate + 2 * guard;
    refreshViews();
    first = grow(first, n);
    if (right !== left) second = grow(second, n);
    const other = right === left ? first : second;
    for (let i = 0; i < frames; i += 20) {
      const start = (i / 20+fromSecond) * sampleRate - guard;
      const from = Math.max(0, start), to = Math.min(left.length, start + n);
      const count = Math.min(20, frames - i);
      const copy = (target, source) => {
        target.fill(0, 0, from - start);
        target.set(source.subarray(from, to), from - start);
        target.fill(0, to - start, n);
      };
      copy(first.view, left);
      if (other !== first) copy(other.view, right);
      if (wasm.mleko_chroma(first.ptr, n, other.ptr, n, sampleRate,
          result.ptr, count * 12) !== count) throw Error('Invalid pitch analysis block');
      out.set(result.view.subarray(0, count * 12), i * 12);
    }
    return out;
  };
}
