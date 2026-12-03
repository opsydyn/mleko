import { Effect } from "effect";
import { openDjMixer } from "../../packages/audio/src/dj-mixer";

const rate = 48000;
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
