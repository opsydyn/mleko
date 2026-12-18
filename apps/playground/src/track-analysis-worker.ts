import { BrowserWorkerRunner } from "@effect/platform-browser";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";
import { estimateBeatOffset, estimateBpm, trackBeats } from "@mleko/audio";
import { envelope } from "@opsydyn/effect-knobs";
import { AnalysisRpcs } from "./audio-rpc";

// The track analysis worker: it answers the page's `Analyse` calls
// (docs/adr/0034-audio-work-off-the-page.md).

const analyse = (samples: Float32Array, sampleRate: number) => {
  const tempo = estimateBpm(samples, sampleRate);
  return {
    tempo,
    offset: tempo === undefined ? 0 : (estimateBeatOffset(samples, sampleRate, tempo) ?? 0),
    spans: tempo === undefined ? [] : trackBeats(samples, sampleRate, tempo),
    waveform: envelope(samples, 600),
  };
};

const handlers = AnalysisRpcs.toLayer({
  Analyse: ({ samples, sampleRate }) => Effect.sync(() => analyse(samples, sampleRate)),
});

RpcServer.layer(AnalysisRpcs).pipe(
  Layer.provide(handlers),
  Layer.provide(RpcServer.layerProtocolWorkerRunner),
  Layer.provide(BrowserWorkerRunner.layer),
  Layer.launch,
  Effect.runFork,
);
