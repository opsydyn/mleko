import { estimateBeatOffset, estimateBpm, trackBeats } from "@mleko/audio";
import { envelope } from "@opsydyn/effect-knobs";

const analyse = (samples: Float32Array, sampleRate: number) => {
  const tempo = estimateBpm(samples, sampleRate);
  return {
    tempo,
    offset: tempo === undefined ? 0 : (estimateBeatOffset(samples, sampleRate, tempo) ?? 0),
    spans: tempo === undefined ? [] : trackBeats(samples, sampleRate, tempo),
    waveform: envelope(samples, 600),
  };
};
export type TrackAnalysis = ReturnType<typeof analyse>;
self.onmessage = ({ data }: MessageEvent<{ samples: Float32Array; sampleRate: number }>) =>
  self.postMessage(analyse(data.samples, data.sampleRate));
