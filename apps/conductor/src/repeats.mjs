// Feed the same 10 ms RMS measurements as the onset scanner to Blood.
// No PCM, filenames or genre tags enter the phrase matcher.
export function createRefrainDetector(wasm, reserve, refreshViews) {
  let hops, edges, bins, work, result, changes;
  const grow = (old, Type, length) =>
    old && old.size >= length ? old : reserve(Type, 2 ** Math.ceil(Math.log2(length)));
  return function detect(input, timeline, config, measurements) {
    if (!input || !config || !timeline) return [];
    const { power, low, air, duration } = input;
    if (!power?.length || low?.length !== power.length || air?.length !== power.length ||
        !(duration > 0) || !Number.isFinite(duration)) return [];
    const { span, step, threshold } = config;
    if (!Number.isInteger(span) || span < 4 || span > 64 ||
        !Number.isInteger(step) || step < 1 || step > Math.min(16, span) ||
        !Number.isFinite(threshold) || threshold < 0.5 || threshold > 1)
      throw RangeError('Invalid phrase search settings');
    const end = timeline.beatAt(Math.min(duration, power.length / 100));
    const beats = Math.min(65536, Math.floor(end + 1e-8));
    if (!Number.isFinite(beats) || beats < 2*span) return [];
    refreshViews();
    edges ??= reserve(Float64Array, 257);
    bins = grow(bins, Float32Array, 12 * beats);
    const windows = 1 + Math.floor((beats-span)/step);
    work = grow(work, Float64Array, windows * 22);
    result ??= reserve(Float64Array, 3072);
    // Keep batches short even at slow tempos. Each bin gets exact
    // boundaries from the recording timeline, including tempo jumps.
    for (let at = 0; at < beats; at += 64) {
      const count = Math.min(64, beats - at) * 4;
      const start = Math.max(0, Math.floor(timeline.secondsAt(at) * 100));
      for (let i = 0; i <= count; i++) {
        const t = timeline.secondsAt(at + i/4) * 100;
        edges.view[i] = Math.min(power.length-start, Math.max(0, t-start));
      }
      const n = Math.ceil(edges.view[count]);
      if (!(n > 0 && n <= 384002)) return [];
      hops = grow(hops, Float32Array, n*3);
      hops.view.set(power.subarray(start, start + n));
      hops.view.set(low.subarray(start, start + n), n);
      hops.view.set(air.subarray(start, start + n), n*2);
      const written = wasm.mleko_repeat_bins(hops.ptr, n*3, edges.ptr, count+1,
        bins.ptr + at*12*4, count*3);
      if (written !== 3*count) throw Error('Invalid phrase features');
    }
    const rows = wasm.mleko_repeat_find(bins.ptr, 12*beats, span, step, threshold,
      work.ptr, work.size, result.ptr, result.size);
    if (!rows || rows > 1025) throw Error('Invalid phrase match record');
    if (measurements && rows > 1) {
      changes ??= reserve(Float64Array,5120);
      const count = rows - 1;
      if (wasm.mleko_return_changes(bins.ptr,12*beats,result.ptr,3*count,span,changes.ptr,
          changes.size) !== count) throw Error('Invalid musical changes');
      measurements.changes = changes.view.slice(0,5*count);
    }
    return Array.from({length:rows-1}, (_,i) => {
      const [from, at, similarity] = result.view.subarray(i*3,i*3+3);
      return { from, at, beats:span, similarity };
    });
  };
}
