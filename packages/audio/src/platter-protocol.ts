import { Schema } from "effect";

const channel = Schema.instanceOf(Float32Array);
const jump = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const positive = Schema.Finite.check(Schema.isGreaterThan(0));
const span = Schema.Struct({ from: Schema.Finite, bpm: positive, beat: Schema.Finite });

export const PlatterCommand = Schema.TaggedUnion({
  /** The track's samples; `complete` is false while more of them are still decoding. */
  Load: { left: channel, right: channel, complete: Schema.Boolean },
  /** Room for a track whose samples will come in pieces: `length` of them a channel. */
  Open: { length: jump },
  /**
   * The next piece of an opened track; `last` once no more will come. With `next`, it is
   * for the track queued to follow, not the one playing.
   */
  Append: {
    left: channel,
    right: channel,
    last: Schema.Boolean,
    next: Schema.optional(Schema.Boolean),
  },
  /**
   * Room for the track to follow the one playing, `length` samples a channel, its pieces
   * to come by `Append` with `next`. When the playing track runs off its end, the next
   * plays from the very next sample, in the same block. A length of 0 lets it go.
   */
  Queue: { length: jump },
  /** The beat through the track and how the DJ counts it, for the beat output. */
  Grid: { spans: Schema.Array(span), count: positive },
  Motor: { on: Schema.Boolean },
  Transport: { on: Schema.Boolean },
  Tempo: { ratio: Schema.Finite.check(Schema.isBetween({ minimum: 0.5, maximum: 2 })) },
  Nudge: { bend: Schema.Finite.check(Schema.isBetween({ minimum: -0.08, maximum: 0.08 })) },
  Grab: {},
  Release: {},
  Move: { seconds: Schema.Finite },
  Seek: { seconds: Schema.Finite, jump },
  Dispose: {},
});
export type PlatterCommand = typeof PlatterCommand.Type;

// Track position and the audio graph clock at the end of the same render block.
// `underruns` is how many blocks so far the moving needle had nothing to play.
const stamp = { seconds: Schema.Finite, contextTime: Schema.Finite, jump, underruns: jump };
// `Turned`: the track playing ended, and the one queued after it took its place on the
// sample. Its seconds are the new track's (docs/adr/0032-listening-like-a-streaming-service.md).
export const PlatterReport = Schema.TaggedUnion({ Position: stamp, Ended: stamp, Turned: stamp });
export type PlatterReport = typeof PlatterReport.Type;
