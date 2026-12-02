// The loudest the low end of a block gets: what would move a speaker cone you could see.
// A loop over samples, kept imperative for the reason the platter's render loop is.

/**
 * The peak of interleaved stereo `pcm` after everything above `cutoff` hertz has been
 * rolled off. The filter starts from rest each call, so one block is read on its own.
 */
export function lowBand(pcm: Float32Array, sampleRate: number, cutoff = 150): number {
  // One pole: each output moves a fixed share of the way to its input.
  const share = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
  let held = 0,
    peak = 0;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    held += share * ((pcm[i]! + pcm[i + 1]!) * 0.5 - held);
    const size = Math.abs(held);
    if (size > peak) peak = size;
  }
  return peak;
}
