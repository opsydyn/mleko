// projectM 4.1.3 generate2D(256, 1), using the pinned macOS reference's libc++ engine.
function createNoisePixels() {
  const size = 256;
  let state = 1;
  function bits(count: number) {
    const span = 2 ** count;
    const limit = Math.floor(2147483646 / span) * span;
    do {
      state = (state * 48271) % 2147483647;
    } while (state - 1 >= limit);
    return (state - 1) % span;
  }
  // uniform_int_distribution(0, INT32_MAX) joins a 15-bit and a 16-bit draw.
  // The generator and its row swaps only use the low eight bits.
  function byte() {
    bits(15);
    return bits(16) & 255;
  }
  const data = new Uint8ClampedArray(size * size * 4);
  const row = new Uint32Array(size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++)
      row[x] =
        ((byte() + 128) << 24) | ((byte() + 128) << 16) | ((byte() + 128) << 8) | (byte() + 128);
    for (let x = 0; x < size; x++) {
      const a = byte(),
        b = byte(),
        value = row[a]!;
      row[a] = row[b]!;
      row[b] = value;
    }
    for (let x = 0; x < size; x++) {
      const word = row[x]!,
        i = 4 * (y * size + x);
      data[i] = (word >>> 16) & 255;
      data[i + 1] = (word >>> 8) & 255;
      data[i + 2] = word & 255;
      data[i + 3] = word >>> 24;
    }
  }
  return { width: size, height: size, data };
}
let pixels: ReturnType<typeof createNoisePixels> | undefined;
export const milkNoisePixels = () => (pixels ??= createNoisePixels());
