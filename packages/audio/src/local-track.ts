import type { PlatterCommand, PlatterReport } from "./platter";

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

/** The name the platter processor registers under. Its module must be added to the context first. */
export const platterProcessor = "platter";
const platterNode = (context: AudioContext) =>
  new AudioWorkletNode(context, platterProcessor, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });

/**
 * A decoded track on a platter. The AudioContext decodes and resamples the track to the
 * analyzer's 48 kHz clock; the platter plays it at whatever rate the motor or a hand asks.
 */
export function localTrack(
  context: AudioContext,
  buffer: AudioBuffer,
  ended: () => void,
  createNode: (context: AudioContext) => AudioWorkletNode = platterNode,
) {
  if (buffer.sampleRate !== 48000 || !buffer.length)
    throw new Error("Expected non-empty 48 kHz decoded audio");
  const left = buffer.getChannelData(0),
    right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  // What is heard passes the filter and then the fader. The analyzer reads the buffer
  // at the platter's position, so the picture follows a scratch but not either of these.
  const filter = context.createBiquadFilter(),
    gain = context.createGain(),
    node = createNode(context);
  filter.type = "allpass";
  node.connect(filter);
  filter.connect(gain);
  gain.connect(context.destination);
  const send = (command: PlatterCommand, transfer: Transferable[] = []) =>
    node.port.postMessage(command, transfer);
  // The audio thread keeps its own copy; the page still needs the samples to analyze.
  const copyLeft = left.slice(),
    copyRight = right === left ? copyLeft : right.slice();
  send({ type: "load", left: copyLeft, right: copyRight }, [
    ...new Set([copyLeft.buffer, copyRight.buffer]),
  ]);

  // The playhead as last heard from the platter, or as last set from here.
  let at = 0,
    jump = 0,
    playing = false,
    watcher: ((seconds: number) => void) | undefined;
  node.port.onmessage = ({ data }: MessageEvent<PlatterReport>) => {
    // A report from before the latest jump describes a place the needle has left.
    if (data.jump !== jump) return;
    const moved = data.seconds !== at;
    at = data.seconds;
    if (moved) watcher?.(at);
    if (data.ended && playing) {
      playing = false;
      send({ type: "motor", on: false });
      at = buffer.duration;
      ended();
    }
  };
  function seek(seconds: number) {
    at = clamp(seconds, 0, buffer.duration);
    send({ type: "seek", seconds: at, jump: ++jump });
  }
  function pause() {
    playing = false;
    send({ type: "motor", on: false });
  }
  return {
    play() {
      if (playing) return;
      if (at >= buffer.duration) seek(0);
      playing = true;
      send({ type: "motor", on: true });
    },
    pause,
    reset() {
      pause();
      seek(0);
    },
    step() {
      pause();
      seek(at + 1 / 60);
    },
    setLevel(level: number) {
      gain.gain.value = levelGain(level);
    },
    setFilter(value: number) {
      const setting = filterSetting(value);
      filter.type = setting.type;
      filter.frequency.value = setting.frequency;
    },
    /** A hand lands on the record, or lifts off it. */
    hold(held: boolean) {
      send({ type: held ? "grab" : "release" });
    },
    /** The hand moves the record by `seconds`; the platter follows, in either direction. */
    scrub(seconds: number) {
      send({ type: "move", seconds });
    },
    /** The track's length in seconds. */
    duration: buffer.duration,
    /** Puts the needle down at `seconds`, held within the track. Playback carries on if it was running. */
    seek,
    /** Where the needle is, in seconds, as last reported or last set. */
    position: () => at,
    read(pcm: Float32Array) {
      const end = Math.floor(at * buffer.sampleRate);
      for (let i = 0; i < 800; i++) {
        const j = end - 800 + i;
        pcm[2 * i] = left[j] ?? 0;
        pcm[2 * i + 1] = right[j] ?? 0;
      }
      return at;
    },
    /** Calls `listener` whenever the platter reports the needle somewhere new. */
    watch(listener: (seconds: number) => void) {
      watcher = listener;
    },
    /** Takes the track off the platter and frees the audio thread's copy. */
    close() {
      watcher = undefined;
      node.port.onmessage = null;
      node.disconnect();
      filter.disconnect();
      gain.disconnect();
    },
  };
}
