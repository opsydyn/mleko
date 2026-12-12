import * as Domain from "@alchemy.run/domain";
import { Schema } from "effect";

// The smallest model that says whether Alchemy Domain can carry Mleko's library: a track
// is imported once, and a view says what a client may know of it. The audio itself never
// passes through here: the model records where a track's bytes are, not the bytes.

export const TrackId = Schema.String.pipe(Schema.brand("TrackId"));
export type TrackId = typeof TrackId.Type;

/** What is recorded of a track when its file has been stored. */
const stored = {
  title: Schema.String,
  /** The file's key in the bucket: its content's hash, so the same file is stored once. */
  media: Schema.String,
  contentType: Schema.String,
  bytes: Schema.Int,
};

export class TrackImported extends Domain.Event("TrackImported", stored) {}

/** The track is already in the library, with another file. */
export class AlreadyImported extends Domain.Rejection("AlreadyImported") {}

/** Add a stored file to the library as a track. Sending it again for the same file changes nothing. */
export class ImportTrack extends Domain.Command("ImportTrack", {
  input: { trackId: TrackId, ...stored },
  events: [TrackImported],
  rejects: [AlreadyImported],
}) {}

const TrackState = Schema.Union([
  Schema.TaggedStruct("Absent", {}),
  Schema.TaggedStruct("Imported", stored),
]);

export class Track extends Domain.Aggregate("Track", {
  id: TrackId,
  state: TrackState,
  initial: { _tag: "Absent" },
  commands: [ImportTrack],
  keyOf: (command) => command.trackId,
  decide: {
    ImportTrack: (track, file) =>
      track._tag === "Absent"
        ? [
            new TrackImported({
              title: file.title,
              media: file.media,
              contentType: file.contentType,
              bytes: file.bytes,
            }),
          ]
        : track.media === file.media
          ? []
          : new AlreadyImported(),
  },
  evolve: {
    TrackImported: (_, event) => ({
      _tag: "Imported" as const,
      title: event.title,
      media: event.media,
      contentType: event.contentType,
      bytes: event.bytes,
    }),
  },
}) {}

/** What a client may read of a track: enough to list it and to fetch its audio. */
export class TrackSummary extends Domain.View("TrackSummary", {
  from: [Track],
  key: Track,
  state: Schema.Struct({
    title: Schema.String,
    media: Schema.NullOr(Schema.String),
    contentType: Schema.String,
    bytes: Schema.Int,
  }),
  initial: { title: "", media: null, contentType: "", bytes: 0 },
  evolve: {
    TrackImported: (_, event) => ({
      title: event.title,
      media: event.media,
      contentType: event.contentType,
      bytes: event.bytes,
    }),
  },
}) {}

export class Library extends Domain.Model("Library", {
  aggregates: [Track],
  views: [TrackSummary],
}) {}
