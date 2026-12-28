// Bounded per-deck Wasm workspace. Only the neighbourhood of each grain
// crosses the boundary. The stereo source stays in its original AudioBuffer.
export function createCarbonStretch(wasm, reserve, refreshViews) {
  const hop = 960, rate = 48000, width = 5 * hop;
  const input = reserve(Float32Array, 2 * width);
  const tail = reserve(Float32Array, 2 * hop);
  const output = reserve(Float32Array, 2 * hop);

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
    function render(positions,phrase=false) {
      const count = positions?.length;
      if (!Number.isInteger(count) || count < 1 || count > 128)
        throw RangeError('Use 1 to 128 Carbon grain positions');
      for (let i = 0; i < count; i++) {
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
        const first = centre - hop, stop = first + width;
        const at = i * hop;
        if (centre >= buffer.length || centre <= -hop) {
          // A track can finish part way through a scheduled chunk.
          last = next = null;
          continue;
        }
        const speed = last === null ? 1 : (exact - last) / hop;
        const wrap = speed < 0.25 || speed > 2.25;
        const mode = last === null ? 0 : wrap ? (phrase?4:2) : next === centre && Math.abs(speed-1) < 1e-7 ? 3 : 1;
        const lo = Math.max(0, first), hi = Math.min(stop, buffer.length);
        if (first < 0 || stop > buffer.length) input.view.fill(0);
        input.view.set(left.subarray(lo,hi),lo-first);
        input.view.set(right.subarray(lo,hi),width+lo-first);
        const pos = wasm.mleko_carbon_stretch(input.ptr,input.size,wrap ? 1 : speed,mode,
          tail.ptr,tail.size,output.ptr,output.size);
        if (!pos) throw Error('Invalid Carbon stretch frame');
        last = exact;
        next = first + pos - 1 + hop;
        l.set(output.view.subarray(0,hop),at);
        r.set(output.view.subarray(hop),at);
      }
      saved.set(tail.view);
      return [l,r];
    }
    return Object.freeze({hop,render,reset});
  };
}
