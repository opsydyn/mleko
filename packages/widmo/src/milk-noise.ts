// projectM 4.1.3 seeded 256² noise, using the pinned macOS reference's libc++ engine.
export type NoiseQuality = "lq" | "mq" | "hq";

function createNoisePixels(quality: NoiseQuality) {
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
  function draw() {
    return bits(15) * 65536 + bits(16);
  }
  const range = quality === "lq" ? 256 : 216;
  const channel = () => (draw() % range) + range / 2;
  const data = new Uint8ClampedArray(size * size * 4);
  const row = new Uint32Array(size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++)
      row[x] = (channel() << 24) | (channel() << 16) | (channel() << 8) | channel();
    for (let x = 0; x < size; x++) {
      const a = draw() % size,
        b = draw() % size,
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
  if (quality !== "lq") {
    const step = quality === "mq" ? 4 : 8;
    // Wrap four lattice points on each axis. The native intermediate is RGBA8.
    const f = Math.fround;
    function interpolate(offset: number, stride: number, position: number) {
      const base = position - (position % step);
      const t = (position % step) / step;
      for (let lane = 0; lane < 4; lane++) {
        const sample = (delta: number) =>
          f(data[offset + ((base + delta + size) % size) * stride + lane]! / 255);
        const y0 = sample(-step),
          y1 = sample(0),
          y2 = sample(step),
          y3 = sample(2 * step);
        const a0 = f(f(f(y3 - y2) - y0) + y1);
        const a1 = f(f(y0 - y1) - a0),
          a2 = f(y2 - y0);
        // Match the native float products and fused multiply-add rounding boundaries.
        const t2 = t * t;
        const cubic = f(f(a0 * t) * t2 + f(a1 * t2));
        const value = f(f(cubic + a2 * t) + y1);
        data[offset + position * stride + lane] = Math.trunc(f(value * 255));
      }
    }
    for (let y = 0; y < size; y += step)
      for (let x = 0; x < size; x++) if (x % step) interpolate(y * size * 4, 4, x);
    for (let x = 0; x < size; x++)
      for (let y = 0; y < size; y++) if (y % step) interpolate(x * 4, size * 4, y);
  }
  return { width: size, height: size, data };
}
const pixels: Partial<Record<NoiseQuality, ReturnType<typeof createNoisePixels>>> = {};
export const milkNoisePixels = (quality: NoiseQuality) =>
  (pixels[quality] ??= createNoisePixels(quality));
