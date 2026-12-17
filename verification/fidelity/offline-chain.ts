import { Effect } from "effect";
import { openDjMixer } from "../../packages/audio/src/dj-mixer";
import { openTrack } from "../../packages/audio/src/local-track";

// What the Player hands the browser's output, played offline so every sample can be read
// (docs/adr/0033-audio-at-the-devices-rate.md). A decoded file goes onto a deck, the deck
// into the mixer as the Player leaves it, and the mixer out to the destination.

/**
 * Whether every sample is a 16-bit one, as the browser decodes them: a negative sample is
 * the whole number times 1/32768, and a positive one times 1/32767, each in 32-bit floats.
 * Each such float names its
 * whole number exactly, so a file decoded this way has lost nothing. A resampled one has.
 */
const onSixteenBitGrid = (channel: Float32Array) =>
  channel.every((sample) => {
    const scale = sample < 0 ? 32768 : 32767;
    return Math.fround(Math.round(sample * scale) * Math.fround(1 / scale)) === sample;
  });

/** Decodes `file` in a context at `rate`, and says whether its samples are still 16-bit ones. */
export async function decodeAt(file: ArrayBuffer, rate: number) {
  const context = new OfflineAudioContext(2, rate, rate);
  const decoded = await context.decodeAudioData(file);
  return {
    sampleRate: decoded.sampleRate,
    length: decoded.length,
    onGrid: [0, 1].map((channel) => onSixteenBitGrid(decoded.getChannelData(channel))),
  };
}

/** Where in `output` the run `source[from, from + span)` is found exactly, or -1. */
function find(output: Float32Array, source: Float32Array, from: number, span: number) {
  for (let at = 0; at + span <= output.length; at++) {
    let same = true;
    for (let i = 0; i < span && same; i++) same = output[at + i] === source[from + i];
    if (same) return at;
  }
  return -1;
}

/**
 * Plays `file`, decoded at `rate`, from a deck through the mixer, and compares what reaches
 * the destination with the decoded file, sample by sample. `start` is how the deck is
 * started: at once, as the DJ desk's transport does, or by the motor spinning up, as the
 * Player's Play does. `processor` is the platter worklet's code.
 */
export async function playThrough(
  file: ArrayBuffer,
  rate: number,
  processor: string,
  start: "at once" | "spun up",
) {
  const context = new OfflineAudioContext(2, Math.round(2.25 * rate), rate);
  const module = URL.createObjectURL(new Blob([processor], { type: "text/javascript" }));
  await context.audioWorklet.addModule(module);
  URL.revokeObjectURL(module);
  const decoded = await context.decodeAudioData(file);
  const sources = [decoded.getChannelData(0), decoded.getChannelData(1)];
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const mixer = yield* openDjMixer(context);
        // An offline context is driven the same way; only its clock runs ahead of the room.
        const track = yield* openTrack(context as unknown as AudioContext, decoded, mixer.inputs.A);
        // Rendering stops once the mixer's opening ramps are over, as they are long before a
        // listener presses Play, and the deck has its samples before the needle moves.
        void context.suspend(1024 / rate).then(async () => {
          if (start === "at once") track.playImmediate();
          else track.play();
          // The port's messages reach the worklet between blocks; give them the chance.
          await new Promise((settle) => setTimeout(settle, 50));
          return context.resume();
        });
        const out = yield* Effect.promise(() => context.startRendering());
        const outputs = [out.getChannelData(0), out.getChannelData(1)];
        // Where the deck's sound sits in the output: a stretch near the file's end, after
        // the motor has locked on, found in the right channel. That channel is noise, which
        // does not repeat; the left's tone repeats each second, and would match too early.
        const from = sources[1]!.length - 2048;
        const at = find(outputs[1]!, sources[1]!, from, 256);
        const offset = at - from;
        return {
          sampleRate: out.sampleRate,
          found: at >= 0,
          /** How many samples into the output the file's first sample would be. */
          offset,
          channels: outputs.map((output, channel) => {
            const source = sources[channel]!;
            // From the file's end back, how many of its samples reached the output as they
            // are. The first that does not is where the deck's start was still shaping it.
            let exact = 0;
            for (let i = source.length - 1; i >= 0 && at >= 0; i--) {
              if (output[i + offset] !== source[i]) break;
              exact++;
            }
            return {
              sourceLength: source.length,
              exact,
              // Nothing but silence once the file has ended.
              silentAfter:
                at >= 0 && output.subarray(source.length + offset).every((sample) => sample === 0),
            };
          }),
        };
      }),
    ),
  );
}
