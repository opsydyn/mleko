// Bounded per-deck Wasm workspace. Only the neighbourhood of each grain
// crosses the boundary. The stereo source stays in its original AudioBuffer.
export function createCarbonStretch(wasm, reserve, refreshViews) {
  const hop = 960, rate = 48000, width = 5 * hop;
  const input = reserve(Float32Array, 2 * width);
  const tail = reserve(Float32Array, 2 * hop);
  const output = reserve(Float32Array, 2 * hop);
  // Only shifted decks need the larger source window and resampling bank.
  let raw, tuned, bank, bankShift, pitch;
  function prepare(shift) {
    if (!bank) {
      raw = reserve(Float32Array, 24 * hop);
      tuned = reserve(Float32Array, 16 * hop);
      bank = reserve(Float32Array, 512 * 32);
      refreshViews();
    }
    if (bankShift !== shift) {
      const kernel = Number.isInteger(shift) ? wasm.mleko_carbon_kernel : wasm.mleko_carbon_glide_kernel;
      pitch = kernel(shift, bank.ptr, bank.size);
      if (!pitch) throw Error('Invalid Carbon pitch kernel');
      bankShift = shift;
    }
  }

  return function attach(buffer) {
    if (buffer?.sampleRate !== rate || !(buffer?.length > 0) || !(buffer.numberOfChannels >= 1))
      throw RangeError('Carbon stretch requires decoded 48 kHz audio');
    // A fresh deck using the same workspace must not inherit an old tail.
    const saved = new Float32Array(2 * hop);
    let last = null, next = null;
    function reset() {
      last = next = null;
      saved.fill(0);
    }
    function render(positions,phrase=false,shifts=undefined,glide=false) {
      const count = positions?.length;
      if (!Number.isInteger(count) || count < 1 || count > 128)
        throw RangeError('Use 1 to 128 Carbon grain positions');
      if (shifts !== undefined && shifts?.length !== count)
        throw RangeError('Expected one semitone offset per Carbon grain');
      for (let i = 0; i < count; i++) {
        if (shifts !== undefined && (!Number.isFinite(shifts[i]) || (!glide && !Number.isInteger(shifts[i])) || Math.abs(shifts[i]) > 6))
          throw RangeError('Carbon tuning requires whole semitones from -6 to 6');
        if (!Number.isFinite(positions[i]) || Math.abs(positions[i]) > Number.MAX_SAFE_INTEGER / rate)
          throw RangeError('Invalid Carbon grain position');
      }
      // Browsers may detach channel views when an AudioBuffer is
      // acquired by a source node. Borrow the current views for this block.
      const left = buffer.getChannelData(0);
      const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
      refreshViews();
      tail.view.set(saved);
      const l = new Float32Array(count * hop), r = new Float32Array(count * hop);
      for (let i = 0; i < count; i++) {
        const exact = positions[i] * rate;
        const centre = Math.round(exact);
        const shift = shifts?.[i] ?? 0;
        if (shift) prepare(shift);
        const source = shift ? raw : input;
        const plane = shift ? 12 * hop : width;
        const first = centre - (shift ? 2112 : hop), stop = first + plane;
        const at = i * hop;
        if (centre >= buffer.length || centre <= -hop) {
          // A track can finish part way through a scheduled chunk.
          last = next = null;
          continue;
        }
        const speed = last === null ? 1 : (exact - last) / hop;
        const wrap = speed < 0.25 || speed > 2.25;
        const mode = last === null ? 0 : wrap ? (phrase?4:2) : !shift && next === centre && Math.abs(speed-1) < 1e-7 ? 3 : 1;
        const lo = Math.max(0, first), hi = Math.min(stop, buffer.length);
        if (first < 0 || stop > buffer.length) source.view.fill(0);
        source.view.set(left.subarray(lo,hi),lo-first);
        source.view.set(right.subarray(lo,hi),plane+lo-first);
        if (shift && wasm.mleko_carbon_resample(raw.ptr,raw.size,bank.ptr,bank.size,
            pitch,exact-centre,tuned.ptr,tuned.size) !== 8 * hop)
          throw Error('Invalid Carbon resampling block');
        const block = shift ? tuned : input;
        const ratio = wrap ? 1 : shift ? speed / pitch : speed;
        const pos = wasm.mleko_carbon_stretch(block.ptr,block.size,ratio,mode,
          tail.ptr,tail.size,output.ptr,output.size);
        if (!pos) throw Error('Invalid Carbon stretch frame');
        last = exact;
        next = shift ? null : first + pos - 1 + hop;
        l.set(output.view.subarray(0,hop),at);
        r.set(output.view.subarray(hop),at);
      }
      saved.set(tail.view);
      return [l,r];
    }
    return Object.freeze({hop,render,reset});
  };
}
