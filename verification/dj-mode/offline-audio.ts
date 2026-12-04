import { Effect } from "effect";
import type { Colour } from "../../packages/audio/src/colour";
import { openDjMixer } from "../../packages/audio/src/dj-mixer";

const rate = 48000;

/** A deck's beat signal: how far into its beat each sample is, `perSecond` beats a second. */
function beatsAt(context: OfflineAudioContext, perSecond: number) {
  const phase = context.createBuffer(1, context.length, rate);
  const data = phase.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = ((i / rate) * perSecond) % 1;
  const source = context.createBufferSource();
  source.buffer = phase;
  source.start();
  return source;
}
/** A 220 Hz tone of `seconds`, faded in and out over 5 ms so its edges do not click. */
function hum(context: OfflineAudioContext, seconds: number) {
  const pcm = context.createBuffer(2, context.length, rate);
  const length = Math.round(seconds * rate),
    fade = 240;
  for (let ch = 0; ch < 2; ch++) {
    const data = pcm.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const edge = Math.min(1, i / fade, (length - i) / fade);
      data[i] = 0.25 * edge * Math.sin((2 * Math.PI * 220 * i) / rate);
    }
  }
  const source = context.createBufferSource();
  source.buffer = pcm;
  source.start();
  return source;
}
const rms = (data: Float32Array, from: number, to: number) => {
  let sum = 0;
  const start = Math.round(from * rate),
    end = Math.round(to * rate);
  for (let i = start; i < end; i++) sum += data[i]! ** 2;
  return Math.sqrt(sum / (end - start));
};

/**
 * Deck A through each colour, rendered by the browser's own audio graph. Echo: a 0.1 s
 * burst with the knob half turned, then back at centre once the burst is over, at a beat
 * of 0.4 s so the repeats come 0.3 s apart. Gate: a steady tone with a beat of 0.5 s, so
 * a sixteenth lasts 0.125 s, at half a turn (all of the gate) and a quarter (half of it).
 */
export async function renderColours() {
  const echo = (colour: Colour) => {
    const context = new OfflineAudioContext(2, rate * 1.2, rate);
    return Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const mixer = yield* openDjMixer(context);
          hum(context, 0.1).connect(mixer.inputs.A);
          mixer.setColour("A", colour);
          mixer.setBeat("A", 0.4);
          mixer.setFilter("A", -0.5);
          // A render quantum boundary just after the burst ends.
          void context.suspend(0.128).then(() => {
            mixer.setFilter("A", 0);
            return context.resume();
          });
          const left = (yield* Effect.promise(() => context.startRendering())).getChannelData(0);
          return {
            colour,
            burst: rms(left, 0.02, 0.08),
            between: [rms(left, 0.16, 0.28), rms(left, 0.42, 0.58)],
            repeats: [0.3, 0.6, 0.9].map((at) => rms(left, at + 0.02, at + 0.08)),
          };
        }),
      ),
    );
  };
  const gate = (value: number) => {
    const context = new OfflineAudioContext(2, rate, rate);
    return Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const mixer = yield* openDjMixer(context);
          hum(context, 1).connect(mixer.inputs.A);
          beatsAt(context, 2).connect(mixer.beats.A);
          mixer.setColour("A", "Gate");
          mixer.setFilter("A", value);
          const left = (yield* Effect.promise(() => context.startRendering())).getChannelData(0);
          const pulses = [1, 2, 3, 4, 5, 6].map((pulse) => pulse * 0.125);
          const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
          return {
            value,
            open: mean(pulses.map((at) => rms(left, at + 0.01, at + 0.05))),
            shut: mean(pulses.map((at) => rms(left, at + 0.075, at + 0.115))),
          };
        }),
      ),
    );
  };
  return {
    echo: [await echo("Echo"), await echo("Filter")],
    gate: [await gate(-0.5), await gate(-0.25)],
  };
}
const scenes = ["A", "B", "middle", "stereo cue", "neutral restore", "four-channel cue"] as const;
export async function renderMixes() {
  const rows = [];
  for (const scene of scenes) {
    const channels = scene === "four-channel cue" ? 4 : 2;
    const context = new OfflineAudioContext(channels, 24000, rate);
    const row = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const mixer = yield* openDjMixer(context);
          function tone(deck: "A" | "B", leftHz: number, rightHz: number) {
            const pcm = context.createBuffer(2, 24000, rate);
            for (const [ch, hz] of [leftHz, rightHz].entries()) {
              const data = pcm.getChannelData(ch);
              for (let i = 0; i < data.length; i++)
                data[i] = 0.25 * Math.sin((2 * Math.PI * i * hz) / rate);
            }
            const source = context.createBufferSource();
            source.buffer = pcm;
            source.connect(mixer.inputs[deck]);
            source.start();
            return pcm;
          }
          const a = tone("A", 2017, 20101);
          const b = tone("B", 1049, 9011);
          let cueEnabled = false;
          if (scene === "B") mixer.setCrossfader(1);
          if (scene === "middle") mixer.setCrossfader(0.5);
          if (scene === "stereo cue" || scene === "four-channel cue") {
            mixer.setLevel("B", 0);
            mixer.setCue("B", true);
            cueEnabled = mixer.enableHeadphones();
          }
          if (scene === "neutral restore") {
            mixer.setEq("A", "high", -12);
            mixer.setEq("A", "high", 0);
            // A gate at centre is no gate, even with the beat running into it.
            mixer.setColour("A", "Echo");
            mixer.setColour("A", "Gate");
            mixer.setBeat("A", 0.5);
            beatsAt(context, 2).connect(mixer.beats.A);
            mixer.setFilter("A", -1);
            mixer.setFilter("A", 0);
          }
          const out = yield* Effect.promise(() => context.startRendering());
          const errors = [];
          for (let channel = 0; channel < channels; channel++) {
            const data = out.getChannelData(channel);
            const left = a.getChannelData(channel % 2),
              right = b.getChannelData(channel % 2);
            let maxError = 0;
            // The 5 ms control ramps finish at sample 240. Compare the following whole blocks.
            for (let j = 256; j < data.length; j++) {
              let expected = left[j]!;
              if (channel > 1 || scene === "B") expected = right[j]!;
              if (scene === "middle") expected = Math.fround((left[j]! + right[j]!) * Math.SQRT1_2);
              maxError = Math.max(maxError, Math.abs(data[j]! - expected));
            }
            errors.push(maxError);
          }
          return { scene, channels, cueEnabled, maxAbsoluteError: errors };
        }),
      ),
    );
    rows.push(row);
  }
  return rows;
}
