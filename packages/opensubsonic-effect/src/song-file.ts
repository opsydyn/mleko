import { Effect, Stream } from "effect";

import type { connect } from "./client.ts";
import type { Child } from "./generated/httpclient.ts";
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
  Effect.flatMap(client.api.getSong({ params: { id } }), unwrap).pipe(
    Effect.flatMap(({ song }) => songFileOf(client)(song)),
  );

/**
 * As `songFile`, for a song whose details are already in hand, such as from `getSong` or
 * a search: its file is fetched without asking for them again.
 */
export const songFileOf = (client: Client) => (song: Child) =>
  Effect.gen(function* () {
    const media = yield* client.stream({ id: song.id, format: "raw" });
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
