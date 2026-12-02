import { Schema } from "effect";

const channel = Schema.instanceOf(Float32Array);
const jump = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export const PlatterCommand = Schema.TaggedUnion({
  Load: { left: channel, right: channel },
  Motor: { on: Schema.Boolean },
  Grab: {},
  Release: {},
  Move: { seconds: Schema.Finite },
  Seek: { seconds: Schema.Finite, jump },
  Dispose: {},
});
export type PlatterCommand = typeof PlatterCommand.Type;

// Track position and the audio graph clock at the end of the same render block.
const stamp = { seconds: Schema.Finite, contextTime: Schema.Finite, jump };
export const PlatterReport = Schema.TaggedUnion({ Position: stamp, Ended: stamp });
export type PlatterReport = typeof PlatterReport.Type;
