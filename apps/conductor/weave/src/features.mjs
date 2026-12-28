// Fixed scratch storage for two input blocks, four integrators and seven
// features per hop. Only the compact time series survives on the JS side.
export function createFeatures(wasm) {
  const capacity = 65536,
    maxRows = 512,
    stride = 7;
  const lp = wasm.blood_alloc(capacity * 8 + (4 + maxRows * stride) * 8, 16) >>> 0;
  if (!lp) throw Error('Unable to allocate the discovery analyser');
  const rp = lp + capacity * 4,
    sp = rp + capacity * 4,
    op = sp + 32;
  let leftBlock, rightBlock, state, rows;
  function refresh() {
    const heap = wasm.memory.buffer;
    if (state?.buffer === heap) return;
    leftBlock = new Float32Array(heap, lp, capacity);
    rightBlock = new Float32Array(heap, rp, capacity);
    state = new Float64Array(heap, sp, 4);
    rows = new Float64Array(heap, op, maxRows * stride);
  }

  async function scan({ left, right, frames, rate }, report) {
    if (!(left instanceof Float32Array && right instanceof Float32Array))
      throw TypeError('Expected planar Float32 channels');
    if (
      !frames ||
      frames !== left.length ||
      frames !== right.length ||
      !Number.isInteger(rate) ||
      rate < 3000 ||
      rate > 384000
    )
      throw RangeError('Invalid discovery input length or sample rate');
    report?.(0);
    const hop = Math.round(rate / 200),
      count = Math.ceil(frames / hop);
    const batch = Math.min(maxRows, Math.floor(capacity / hop));
    const level = new Float64Array(count),
      bass = new Float64Array(count);
    const mid = new Float64Array(count),
      treble = new Float64Array(count);
    const side = new Float64Array(count),
      peak = new Float64Array(count);
    const offset = new Uint16Array(count);
    // Keep a private copy across yields, since another file can begin a
    // scan or another engine call can grow linear memory while we're idle.
    const carry = new Float64Array(4);
    let deadline = performance.now() + 20;
    for (let k = 0; k < count; k += batch) {
      const first = k * hop,
        last = Math.min(frames, first + batch * hop);
      const n = last - first,
        windows = Math.min(count - k, batch);
      refresh();
      leftBlock.set(left.subarray(first, last));
      rightBlock.set(right.subarray(first, last));
      state.set(carry);
      const done = wasm.mleko_features(lp, n, rp, n, rate, sp, 4, op, windows * stride);
      if (done !== windows) throw RangeError('Invalid or non-finite discovery samples');
      carry.set(state);
      for (let i = 0, j = 0; i < done; i++, j += stride) {
        level[k + i] = rows[j];
        bass[k + i] = rows[j + 1];
        mid[k + i] = rows[j + 2];
        treble[k + i] = rows[j + 3];
        side[k + i] = rows[j + 4];
        peak[k + i] = rows[j + 5];
        offset[k + i] = rows[j + 6];
      }
      if (last < frames && performance.now() >= deadline) {
        if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
        else await new Promise((resolve) => setTimeout(resolve, 0));
        report?.(last / frames);
        deadline = performance.now() + 20;
      }
    }
    report?.(1);
    return { hop, count, level, bass, mid, treble, side, peak, offset };
  }

  return { scan };
}
