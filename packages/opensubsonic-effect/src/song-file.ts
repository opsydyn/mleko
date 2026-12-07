import { Effect, Stream } from "effect";

import type { connect } from "./client.ts";
import { unwrap } from "./envelope.ts";

/** A client for one server, as `connect` makes it. */
export type Client = Effect.Success<ReturnType<typeof connect>>;

/** What a song's file is called: its artist and title, and the extension it has on the server. */
const fileName = (song: {
  readonly title: string;
  readonly artist?: string | undefined;
  readonly suffix?: string | undefined;
}) =>
  (song.artist ? `${song.artist} - ${song.title}` : song.title) +
  (song.suffix ? `.${song.suffix}` : "");

/**
 * A song's file, all of it, as the server holds it: no transcoding, so a lossless original
 * stays lossless. It is named and typed as a file the user picked would be, so whatever
 * takes a picked file takes this one.
 *
 * The whole file is read before this succeeds. A player that decodes a track in full before
 * playing it, as the platter does, needs all of it anyway; one that starts sooner wants
 * `stream` instead.
 */
export const songFile = (client: Client) => (id: string) =>
  Effect.gen(function* () {
    const { song } = yield* Effect.flatMap(client.api.getSong({ params: { id } }), unwrap);
    const media = yield* client.stream({ id, format: "raw" });
    const chunks = yield* Stream.runCollect(media.bytes);
    // A chunk may sit over shared memory, which a File will not take, so each is copied.
    return new File(
      chunks.map((chunk) => Uint8Array.from(chunk)),
      fileName(song),
      {
        type: media.contentType || song.contentType || "",
      },
    );
  }).pipe(Effect.withSpan("OpenSubsonic.songFile"));
