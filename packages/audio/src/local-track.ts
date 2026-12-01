const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A fader's travel in [0, 1] as gain. Squared, so the top of the run is not all the loudness. */
export const levelGain = (level: number) => clamp(level, 0, 1) ** 2;

/**
 * One knob for two filters: turned down from rest it closes a low-pass from the top of
 * the spectrum, turned up it opens a high-pass from the bottom, and at rest it passes all.
 */
export function filterSetting(value: number): { type: BiquadFilterType; frequency: number } {
  const amount = clamp(value, -1, 1);
  if (amount === 0) return { type: "allpass", frequency: 1000 };
  return amount < 0
    ? { type: "lowpass", frequency: 20000 * Math.pow(120 / 20000, -amount) }
    : { type: "highpass", frequency: 20 * Math.pow(6000 / 20, amount) };
}

/** The AudioContext decodes and resamples the track to the analyzer's 48 kHz clock. */
export function localTrack(context: AudioContext, buffer: AudioBuffer, ended: () => void) {
  if (buffer.sampleRate !== 48000 || !buffer.length)
    throw new Error("Expected non-empty 48 kHz decoded audio");
  const left = buffer.getChannelData(0),
    right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  // What is heard passes the filter and then the fader. The analyzer reads the buffer
  // itself, so the picture does not follow either.
  const filter = context.createBiquadFilter(),
    gain = context.createGain();
  filter.type = "allpass";
  filter.connect(gain);
  gain.connect(context.destination);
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
    node.connect(filter);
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
    setLevel(level: number) {
      gain.gain.value = levelGain(level);
    },
    setFilter(value: number) {
      const setting = filterSetting(value);
      filter.type = setting.type;
      filter.frequency.value = setting.frequency;
    },
    /** Moves the playhead by `seconds`, and carries on playing from there if it was. */
    scrub(seconds: number) {
      const playing = source !== undefined;
      pause();
      at = clamp(at + seconds, 0, buffer.duration);
      if (playing) play();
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
