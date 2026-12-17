import { Data, Effect, Match, Option } from "effect";

import type { Actor } from "./actor.ts";

// The server's door (docs/adr/0019-who-is-asking.md). Every request is first named as one
// of the things below, and each of those says who may ask for it. Nothing is answered
// that was not named here, so a route cannot be added without saying who it is for.

/** What a request asks for. */
export type Asked = Data.TaggedEnum<{
  /** A browser asking leave to send the real request. It carries no key, by design of CORS. */
  Preflight: {};
  /** What this server is. */
  Server: {};
  ListTracks: {};
  /** The values the list can be filtered by. */
  ListFacets: {};
  /** The albums the tracks make. */
  ListAlbums: {};
  /** The artists the tracks and albums are by. */
  ListArtists: {};
  /** Store a file as the track `id`. */
  StoreTrack: { readonly id: string };
  ReadTrack: { readonly id: string };
  /** Read the track's file's tags again. */
  RetagTrack: { readonly id: string };
  TrackAudio: { readonly id: string };
  /** A picture the bucket keeps, by its content's hash. */
  ReadPicture: { readonly hash: string };
  /** Give the track a picture, in place of any its file has. */
  GivePicture: { readonly id: string };
  /** Take back the picture the track was given. */
  WithdrawPicture: { readonly id: string };
  /** Take the track out of the library, and its file with it where no other track has it. */
  RemoveTrack: { readonly id: string };
  /** Make a key for a listener. */
  IssueKey: {};
  ListKeys: {};
  RevokeKey: { readonly id: string };
  /** Nothing this server has. */
  Nothing: {};
}>;
export const Asked = Data.taggedEnum<Asked>();

/** A path's part as it was written, or none where it cannot be read. */
const part = (encoded: string) =>
  Option.getOrUndefined(Option.liftThrowable(decodeURIComponent)(encoded));

const tracks = (method: string, id: string | undefined, leaf: string | undefined): Asked => {
  if (id === undefined) return method === "GET" ? Asked.ListTracks() : Asked.Nothing();
  if (leaf === undefined)
    return method === "PUT"
      ? Asked.StoreTrack({ id })
      : method === "GET"
        ? Asked.ReadTrack({ id })
        : method === "DELETE"
          ? Asked.RemoveTrack({ id })
          : Asked.Nothing();
  if (leaf === "tags") return method === "POST" ? Asked.RetagTrack({ id }) : Asked.Nothing();
  if (leaf === "picture")
    return method === "PUT"
      ? Asked.GivePicture({ id })
      : method === "DELETE"
        ? Asked.WithdrawPicture({ id })
        : Asked.Nothing();
  if (leaf === "audio")
    return method === "GET" || method === "HEAD" ? Asked.TrackAudio({ id }) : Asked.Nothing();
  return Asked.Nothing();
};

const keys = (method: string, id: string | undefined, leaf: string | undefined): Asked => {
  if (leaf !== undefined) return Asked.Nothing();
  if (id === undefined)
    return method === "POST"
      ? Asked.IssueKey()
      : method === "GET"
        ? Asked.ListKeys()
        : Asked.Nothing();
  return method === "DELETE" ? Asked.RevokeKey({ id }) : Asked.Nothing();
};

/** What a picture is kept under: the SHA-256 of its bytes, and nothing a path could hide in. */
const pictureHash = /^sha256-[0-9a-f]{64}$/;

/** What a request for `pathname` with `method` asks for. */
export const routeOf = (method: string, pathname: string): Asked => {
  if (method === "OPTIONS") return Asked.Preflight();
  const written = pathname.split("/").slice(1);
  // One slash at a path's end names the same thing.
  const parts = (written.at(-1) === "" ? written.slice(0, -1) : written).map(part);
  // A part that is empty, or cannot be read, names nothing.
  if (parts.length > 3 || parts.some((given) => given === undefined || given === ""))
    return Asked.Nothing();
  const [root, id, leaf] = parts;
  if (root === undefined) return method === "GET" ? Asked.Server() : Asked.Nothing();
  if (root === "tracks") return tracks(method, id, leaf);
  if (root === "keys") return keys(method, id, leaf);
  // Beside `/tracks` and not under it, where it would be a track of that name.
  if (root === "facets")
    return id === undefined && method === "GET" ? Asked.ListFacets() : Asked.Nothing();
  if (root === "albums")
    return id === undefined && method === "GET" ? Asked.ListAlbums() : Asked.Nothing();
  if (root === "artists")
    return id === undefined && method === "GET" ? Asked.ListArtists() : Asked.Nothing();
  if (root === "pictures")
    return id !== undefined && leaf === undefined && method === "GET" && pictureHash.test(id)
      ? Asked.ReadPicture({ hash: id })
      : Asked.Nothing();
  return Asked.Nothing();
};

/** Who may ask for it: anybody at all, any known actor, or the owner alone. */
export const needs: (asked: Asked) => "Nobody" | "Actor" | "Owner" = Asked.$match({
  Preflight: () => "Nobody" as const,
  Server: () => "Actor" as const,
  ListTracks: () => "Actor" as const,
  ListFacets: () => "Actor" as const,
  ListAlbums: () => "Actor" as const,
  ListArtists: () => "Actor" as const,
  ReadTrack: () => "Actor" as const,
  TrackAudio: () => "Actor" as const,
  ReadPicture: () => "Actor" as const,
  // To someone with no key, a route that is not there looks like every other.
  Nothing: () => "Actor" as const,
  StoreTrack: () => "Owner" as const,
  RetagTrack: () => "Owner" as const,
  GivePicture: () => "Owner" as const,
  WithdrawPicture: () => "Owner" as const,
  RemoveTrack: () => "Owner" as const,
  IssueKey: () => "Owner" as const,
  ListKeys: () => "Owner" as const,
  RevokeKey: () => "Owner" as const,
});

/** Whether to answer, to say the caller is not known, or to say this is not theirs to ask. */
export const ruling = (
  asked: Asked,
  actor: Option.Option<Actor>,
): "Answer" | "Unknown" | "NotTheirs" =>
  Match.value(needs(asked)).pipe(
    Match.when("Nobody", () => "Answer" as const),
    Match.when("Actor", () => (Option.isSome(actor) ? ("Answer" as const) : ("Unknown" as const))),
    Match.when("Owner", () =>
      Option.match(actor, {
        onNone: () => "Unknown" as const,
        onSome: (known) => (known._tag === "Owner" ? ("Answer" as const) : ("NotTheirs" as const)),
      }),
    ),
    Match.exhaustive,
  );

/** The key an Authorization header carries: `Bearer <key>`, and nothing else. */
export const bearer = (header: string | undefined): Option.Option<string> =>
  Option.fromNullishOr(header === undefined ? null : /^Bearer ([\w.~+/=-]+)$/i.exec(header)?.[1]);

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** A key's id: its SHA-256 in hex. The server keeps and compares these, never keys. */
export const keyIdOf = (key: string) =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))).pipe(
    Effect.map(hex),
  );

/** What every key this server makes starts with, so one that leaks can be recognised. */
export const keyPrefix = "mleko_";

/** A new key: 256 random bits. It exists here and in the answer that carries it, once. */
export const newKey = Effect.sync(() => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return keyPrefix + hex(bytes.buffer);
});

/** The fewest characters an owner's key may have. A shorter one could be guessed, and matches nothing. */
export const ownerKeyLength = 32;
