import { Effect, Layer, Match, Option, type Redacted, Ref, Schema } from "effect";
import { FetchHttpClient, type HttpClient } from "effect/http";
import { Command } from "effect/ui";
import {
  connect,
  saltedToken,
  songFile,
  unwrap,
  ProtocolFailure,
  type Client,
} from "@opsydyn/opensubsonic-effect";

// A music server the Player can reach, such as Navidrome: log in, look for tracks, and
// fetch one onto deck A. The password goes into a salted token at once and is kept
// nowhere; the server's address and the user's name stay only while the page is open.

/** What the Player calls itself to a server. */
const clientName = "mleko";

/** A track a search found, as a track list shows it. */
export const LibraryRow = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  detail: Schema.optionalKey(Schema.String),
});

/** Why the library could not do what was asked, as the panel prints it. */
const LibraryFailure = Schema.Struct({ reason: Schema.String });

export class ConnectLibrary extends Command.Service<ConnectLibrary>()("mleko/ConnectLibrary", {
  args: {
    url: Schema.String,
    username: Schema.String,
    password: Schema.Redacted(Schema.String),
  },
  // The server's name and version, as it gives them.
  success: Schema.String,
  error: LibraryFailure,
  mode: "switch",
}) {}

export class SearchLibrary extends Command.Service<SearchLibrary>()("mleko/SearchLibrary", {
  args: { query: Schema.String },
  success: Schema.Array(LibraryRow),
  error: LibraryFailure,
  mode: "switch",
}) {}

export class FetchSong extends Command.Service<FetchSong>()("mleko/FetchSong", {
  args: { id: Schema.String },
  error: LibraryFailure,
  mode: "switch",
}) {}

/** What to tell someone whose library did not answer as hoped. */
const refusal = (failure: ProtocolFailure) =>
  Match.value(failure.code).pipe(
    Match.when(40, () => "Wrong username or password"),
    Match.when(70, () => "The library has no such track"),
    Match.orElse(() => failure.message),
  );
const reasonFor = (error: { readonly _tag: string }) =>
  Match.value(error).pipe(
    Match.when(Match.instanceOf(ProtocolFailure), refusal),
    Match.when({ _tag: "NotConnected" }, () => "Connect to a library first"),
    Match.when({ _tag: "HttpClientError" }, () => "The library did not answer at that address"),
    Match.orElse(() => "The library's answer could not be read"),
  );
const failed = (error: { readonly _tag: string }) => ({ reason: reasonFor(error) });

/** An address as typed, without a trailing slash, with a scheme if none was given. */
export const serverAddress = (typed: string) => {
  const trimmed = typed.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
};

/** A song's second line: its artist and its album, where it has them. */
const detailOf = (song: {
  readonly artist?: string | undefined;
  readonly album?: string | undefined;
}) =>
  Option.liftPredicate(
    [song.artist, song.album].filter((part) => part !== undefined && part !== "").join(" · "),
    (detail) => detail !== "",
  );

/** A song as the results list shows it: its title, and a second line where there is one. */
const rowOf = (song: {
  readonly id: string;
  readonly title: string;
  readonly artist?: string | undefined;
  readonly album?: string | undefined;
}) =>
  Option.match(detailOf(song), {
    onNone: () => ({ id: song.id, title: song.title }),
    onSome: (detail) => ({ id: song.id, title: song.title, detail }),
  });

/**
 * One page's library: connect to a server, then search it and fetch from it. `load` takes
 * a fetched song's file as it would one the user picked, so a song from a server goes
 * through the same checks and loading as any other.
 */
export const makeLibrary = (
  load: (file: File) => Effect.Effect<void>,
  // How requests are sent: the browser's fetch, unless a test answers them itself.
  http: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer,
) => {
  // The server last connected to, which every search and fetch then goes to.
  const held = Ref.makeUnsafe(Option.none<Client>());
  const client = Effect.flatMap(Ref.get(held), (current) =>
    Option.match(current, {
      onNone: () => Effect.fail({ _tag: "NotConnected" as const }),
      onSome: Effect.succeed,
    }),
  );
  return {
    connect: ({
      url,
      username,
      password,
    }: {
      readonly url: string;
      readonly username: string;
      readonly password: Redacted.Redacted<string>;
    }) =>
      Effect.gen(function* () {
        // Until this server answers, nothing is connected: not it, nor the one before.
        yield* Ref.set(held, Option.none());
        const credentials = yield* saltedToken(username, password);
        const made = yield* connect({ url: serverAddress(url), clientName, credentials });
        const pong = yield* Effect.flatMap(made.api.ping(undefined), unwrap);
        yield* Ref.set(held, Option.some(made));
        return [pong.type, pong.serverVersion].filter(Boolean).join(" ");
      }).pipe(Effect.provide(http), Effect.mapError(failed), Effect.withSpan("Library.connect")),
    search: ({ query }: { readonly query: string }) =>
      Effect.gen(function* () {
        const { api } = yield* client;
        const { searchResult3 } = yield* Effect.flatMap(
          api.search3({
            params: { query: query.trim(), songCount: 50, artistCount: 0, albumCount: 0 },
          }),
          unwrap,
        );
        return (searchResult3.song ?? []).map(rowOf);
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.search")),
    fetch: ({ id }: { readonly id: string }) =>
      Effect.gen(function* () {
        const file = yield* Effect.flatMap(client, (held) => songFile(held)(id));
        yield* load(file);
      }).pipe(Effect.mapError(failed), Effect.withSpan("Library.fetch")),
  };
};

/** The library's Commands, for the Transport to issue. */
export const libraryLayer = (load: (file: File) => Effect.Effect<void>) => {
  const library = makeLibrary(load);
  return Layer.mergeAll(
    ConnectLibrary.toLayer(library.connect),
    SearchLibrary.toLayer(library.search),
    FetchSong.toLayer(library.fetch),
  );
};
