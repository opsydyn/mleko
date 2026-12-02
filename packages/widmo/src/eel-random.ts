// projectM-eval's MT19937 sequence. Keep the stream local to a replayable preset.
export function eelRandom() {
  let words: Uint32Array | undefined;
  let index = 624;
  function next(limit: number) {
    if (!words) {
      words = new Uint32Array(624);
      words[0] = 0x4141f00d;
      for (let i = 1; i < words.length; i++) {
        const previous = words[i - 1]!;
        words[i] = Math.imul(1812433253, previous ^ (previous >>> 30)) + i;
      }
    }
    if (index === words.length) {
      for (let i = 0; i < words.length; i++) {
        const bits = (words[i]! & 0x80000000) | (words[(i + 1) % 624]! & 0x7fffffff);
        words[i] = words[(i + 397) % 624]! ^ (bits >>> 1) ^ (bits & 1 ? 0x9908b0df : 0);
      }
      index = 0;
    }
    let value = words[index++]!;
    value ^= value >>> 11;
    value ^= (value << 7) & 0x9d2c5680;
    value ^= (value << 15) & 0xefc60000;
    value ^= value >>> 18;
    return (value >>> 0) * (1 / 0xffffffff) * Math.max(1, Math.floor(limit));
  }
  return {
    next,
    reset() {
      words = undefined;
      index = 624;
    },
  };
}
