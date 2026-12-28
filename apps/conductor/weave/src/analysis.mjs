// The Wasm arena is fixed regardless of source format, length or sample rate.
// Rebind after a memory.grow in another part of the engine, e.g. score edits.
export function createAnalysis(wasm) {
  const capacity = 16384,
    words = 495,
    maxFrames = 0xffffffff;
  const ptr = wasm.blood_alloc(capacity * 8 + words * 8, 16) >>> 0;
  if (!ptr) throw new Error('Unable to allocate the stereo analyser');
  const rp = ptr + capacity * 4,
    sp = rp + capacity * 4;
  let leftBlock, rightBlock, state;
  function refresh() {
    const heap = wasm.memory.buffer;
    if (state?.buffer === heap) return;
    leftBlock = new Float32Array(heap, ptr, capacity);
    rightBlock = new Float32Array(heap, rp, capacity);
    state = new Float64Array(heap, sp, words);
  }
  function accumulate(left, right, at, length) {
    if (
      !(left instanceof Float32Array && right instanceof Float32Array) ||
      left.length !== right.length
    ) {
      throw new TypeError('Expected equal planar Float32 channels');
    }
    if (
      !Number.isSafeInteger(at) ||
      !Number.isSafeInteger(length) ||
      at < 0 ||
      length < 1 ||
      length > maxFrames ||
      at > left.length - length
    ) {
      throw new RangeError('Passage lies outside the decoded track');
    }
    refresh();
    for (let offset = 0; offset < length; offset += capacity) {
      const n = Math.min(capacity, length - offset);
      const start = at + offset;
      leftBlock.set(left.subarray(start, start + n));
      rightBlock.set(right.subarray(start, start + n));
      if (!wasm.mleko_weave_measure(ptr, n, rp, n, offset, length, sp, words)) {
        throw new RangeError('Invalid or non-finite audio in this passage');
      }
    }
  }
  // Stage samples this every frame. Read the four control lanes directly
  // from the same Blood measurement, without building 96 visual bins in JS.
  function controls(left, right, at, length) {
    accumulate(left, right, at, length);
    const power = state[2] + state[3];
    return {
      sideEnergy: state[10],
      midEnergy: power ? state[2] / power : 0,
      level: Math.min(1, Math.sqrt(power)),
      correlation: state[9],
    };
  }
  function measure(left, right, at, length) {
    accumulate(left, right, at, length);
    const power = Array.from(state.subarray(0, 4));
    const peaks = Array.from(state.subarray(4, 8));
    const [l, r, mid, side] = power;
    const audible = mid > 0 || side > 0;
    const env = Array.from({ length: 96 }, (_, j) =>
      Array.from(state.subarray(13 + j * 5, 17 + j * 5))
    );
    return {
      at,
      length,
      power,
      peaks,
      env,
      cross: state[8],
      corr: l > 0 && r > 0 ? state[9] : NaN,
      ratio: audible ? state[10] : NaN,
      fold: !audible ? NaN : mid > 0 ? state[11] : -Infinity,
      peak: audible ? state[12] : -Infinity,
    };
  }
  function starts(frames, rate, seconds) {
    if (
      ![frames, rate].every((n) => Number.isInteger(n) && n > 0 && n <= maxFrames) ||
      !Number.isFinite(seconds) ||
      seconds <= 0 ||
      !wasm.mleko_weave_starts(frames, rate, seconds, sp, words)
    ) {
      throw new RangeError('Invalid track duration, sample rate or passage length');
    }
    refresh();
    return Array.from(state.subarray(0, 9));
  }
  function matrix(mode) {
    const id = ['stereo', 'mono', 'side'].indexOf(mode);
    if (id < 0 || !wasm.mleko_weave_matrix(id, sp, words)) {
      throw new RangeError('Unknown monitor mode');
    }
    refresh();
    return Array.from(state.subarray(0, 4));
  }
  return { measure, controls, starts, matrix };
}
