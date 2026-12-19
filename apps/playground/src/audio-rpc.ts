import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { Transferable } from "effect/workers";

// The calls the page makes of its audio workers, by Effect's typed RPC
// (docs/adr/0034-audio-work-off-the-page.md). The page and each worker share these
// schemas, and samples cross by transfer, not by copy. Only this module, the page's
// client in `audio-workers.ts` and the workers' own entries know RPC or workers exist.

/** One channel's samples, moved into the worker, not copied. */
const Samples = Transferable.schema(
  Schema.instanceOf(globalThis.Float32Array<ArrayBufferLike>),
  (samples) => [samples.buffer as ArrayBuffer],
);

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

/** An encoded frame of a track, its bytes moved into the worker, not copied. */
const Frame = Schema.Struct({
  from: Schema.Number,
  to: Schema.Number,
  bytes: Transferable.Uint8Array,
});

/** What a track's head says its decoder needs, as `streamable` gave it. */
const Track = Schema.Struct({
  head: Schema.Struct({
    codec: Schema.Literals(["mp3", "flac"]),
    sampleRate: Schema.Number,
    numberOfChannels: Schema.Number,
    // A FLAC's description block, copied: the page keeps its own, to decode on the page if
    // the worker cannot. A bare instanceOf has no form to cross by, and fails every FLAC.
    description: Schema.optionalKey(Schema.Uint8Array),
    bitsPerSample: Schema.optionalKey(Schema.Number),
    totalSamples: Schema.optionalKey(Schema.Number),
    span: Schema.optionalKey(Schema.Struct({ from: Schema.Number, bytes: Schema.Number })),
    trim: Schema.optionalKey(Schema.Struct({ start: Schema.Number, length: Schema.Number })),
  }),
  rate: Schema.Number,
  own: Schema.Number,
  length: Schema.Number,
});

/**
 * One run of a track's samples at the deck's rate. A mono track's are one array, given as
 * `left` alone: one buffer cannot be transferred twice.
 */
const Piece = Schema.Struct({ left: Samples, right: Schema.UndefinedOr(Samples) });

/** Why a track could not be decoded as it arrived. */
export class DecodeFailure extends Schema.TaggedError<DecodeFailure>()("DecodeFailure", {
  message: Schema.String,
}) {}

/**
 * Decoding a track as it arrives, one track to a worker. `Ready` answers once the worker
 * is running, so a worker that cannot start is known before a track depends on it.
 * `Decode` answers with the track's pieces at the deck's rate. A call cannot be given a stream, so the encoded
 * frames are fed by calls of their own: `Frames` as they come, in order, and `End` once
 * there are no more.
 */
export class DecodeRpcs extends RpcGroup.make(
  Rpc.make("Ready"),
  Rpc.make("Decode", {
    payload: { track: Track },
    success: Piece,
    error: DecodeFailure,
    stream: true,
  }),
  Rpc.make("Frames", { payload: { frames: Schema.Array(Frame) } }),
  Rpc.make("End"),
) {}
