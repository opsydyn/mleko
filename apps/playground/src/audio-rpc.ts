import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { Transferable } from "effect/workers";

// The calls the page makes of its audio workers, by Effect's typed RPC
// (docs/adr/0034-audio-work-off-the-page.md). The page and each worker share these
// schemas, and samples cross by transfer, not by copy. Only this module, the page's
// client in `audio-workers.ts` and the workers' own entries know RPC or workers exist.

/** One channel's samples, moved into the worker, not copied. */
const Samples = Transferable.schema(Schema.instanceOf(Float32Array), (samples) => [
  samples.buffer as ArrayBuffer,
]);

const BeatSpan = Schema.Struct({ from: Schema.Number, bpm: Schema.Number, beat: Schema.Number });

/** What the analysis finds in a track: its tempo, where a beat falls, and its shape. */
const TrackAnalysis = Schema.Struct({
  tempo: Schema.UndefinedOr(Schema.Number),
  offset: Schema.Number,
  spans: Schema.Array(BeatSpan),
  // The waveform's columns, mutable as the decks keep them.
  waveform: Schema.Struct({
    low: Schema.mutable(Schema.Array(Schema.Number)),
    high: Schema.mutable(Schema.Array(Schema.Number)),
  }),
});

/** Track analysis: tempo, beat grid and waveform, from one channel. */
export class AnalysisRpcs extends RpcGroup.make(
  Rpc.make("Analyse", {
    payload: { samples: Samples, sampleRate: Schema.Number },
    success: TrackAnalysis,
  }),
) {}
