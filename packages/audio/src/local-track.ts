/** The AudioContext decodes and resamples the track to the analyzer's 48 kHz clock. */
export function localTrack(context: AudioContext, buffer: AudioBuffer, ended: () => void) {
  if (buffer.sampleRate !== 48000 || !buffer.length)
    throw new Error("Expected non-empty 48 kHz decoded audio");
  const left = buffer.getChannelData(0),
    right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  let source: AudioBufferSourceNode | undefined,
    at = 0,
    started = 0;
  function position() {
    return Math.min(buffer.duration, at + (source ? context.currentTime - started : 0));
  }
  function pause() {
    at = position();
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
      source = undefined;
    }
  }
  function play() {
    if (source) return;
    if (at >= buffer.duration) at = 0;
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    node.onended = () => {
      if (node !== source) return;
      source = undefined;
      node.disconnect();
      at = buffer.duration;
      ended();
    };
    started = context.currentTime;
    node.start(0, at);
    source = node;
  }
  return {
    play,
    pause,
    reset: () => {
      pause();
      at = 0;
    },
    step: () => {
      pause();
      at = Math.min(buffer.duration, at + 1 / 60);
    },
    read(pcm: Float32Array) {
      const time = position(),
        end = Math.floor(time * buffer.sampleRate);
      for (let i = 0; i < 800; i++) {
        const j = end - 800 + i;
        pcm[2 * i] = left[j] ?? 0;
        pcm[2 * i + 1] = right[j] ?? 0;
      }
      return time;
    },
  };
}
