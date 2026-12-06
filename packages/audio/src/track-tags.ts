import { Effect, Schema } from "effect";
import { id3v2Length, maxTag, readId3v1, readId3v2, type TrackTags } from "./id3";

/** A file's tags could not be looked for, because the file itself could not be read. */
export class TagFailure extends Schema.TaggedError<TagFailure>()("TagFailure", {
  message: Schema.String,
}) {}
const tagFailure = (cause: unknown) =>
  new TagFailure({ message: cause instanceof Error ? cause.message : String(cause) });

const part = (file: Blob, start: number, end: number) =>
  Effect.tryPromise({
    try: () => file.slice(start, end).arrayBuffer(),
    catch: tagFailure,
  }).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const wanted = ["title", "artist", "album", "genre", "year"] as const;
const complete = (tags: TrackTags) => wanted.every((field) => tags[field] !== undefined);

/** `tags`, with whatever they leave out taken from `others`. */
export const filledFrom = (tags: TrackTags, others: TrackTags): TrackTags => ({
  ...others,
  ...tags,
});

/**
 * A file's tags: the ID3v2 tag at its start, and whatever that leaves out from the
 * ID3v1 tag at its end. Only the tags are read, never the audio between them, so a
 * long track costs no more than a short one. A file with no tags gives none, and that
 * is not a failure: the only failure is a file that cannot be read.
 */
export const readTags = (file: Blob) =>
  Effect.gen(function* () {
    // The first ten bytes say whether a tag opens the file, and how long it is.
    const length = id3v2Length(yield* part(file, 0, 10));
    const readable = length > 0 && length - 10 <= maxTag;
    const first = readable ? readId3v2(yield* part(file, 0, Math.min(length, file.size))) : {};
    if (complete(first) || file.size < 128) return first;
    return filledFrom(first, readId3v1(yield* part(file, file.size - 128, file.size)));
  });

/**
 * An address an `<img>` can load the picture from. It holds for as long as the scope
 * is open, and is revoked when the scope closes: close the scope a track's picture
 * was made in only after whatever shows it has been given another, or none.
 */
export const pictureUrl = (picture: NonNullable<TrackTags["picture"]>) =>
  Effect.acquireRelease(
    Effect.sync(() => URL.createObjectURL(new Blob([picture.bytes], { type: picture.type }))),
    (url) => Effect.sync(() => URL.revokeObjectURL(url)),
  );
