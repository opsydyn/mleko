import { Context, Effect, Layer, Ref, Schema } from "effect";
import { EventGroup, EventLog, EventLogEncryption } from "effect/eventlog";

// What a listener writes, kept on their own device first: the tracks they starred and the
// playlists they made. Each change is an event in a journal on the device, so it is taken
// with no network, and what the Player shows is rebuilt from the journal when it opens.
// Nothing here talks to a server (docs/adr/0015-listener-log.md).

/** A playlist: its name, and its tracks in the order they were added. */
type Playlist = { readonly name: string; readonly tracks: ReadonlyArray<string> };

/** What the listener has kept. A track or a playlist is known by an id its source gave it. */
export type Kept = {
  readonly starred: ReadonlySet<string>;
  readonly playlists: ReadonlyMap<string, Playlist>;
};

export const nothingKept: Kept = { starred: new Set(), playlists: new Map() };

// One event for each thing that can be set, keyed by what it sets. The journal only finds
// two writes in conflict when they are the same event with the same key, so "star" and
// "unstar" are one event with a flag, not two events that would never meet.
const Listener = EventGroup.empty
  .add({
    tag: "StarSet",
    primaryKey: (star) => star.track,
    payload: Schema.Struct({ track: Schema.String, starred: Schema.Boolean }),
  })
  .add({
    tag: "PlaylistNamed",
    primaryKey: (named) => named.playlist,
    payload: Schema.Struct({ playlist: Schema.String, name: Schema.String }),
  })
  .add({
    tag: "PlaylistRemoved",
    primaryKey: (removed) => removed.playlist,
    payload: Schema.Struct({ playlist: Schema.String }),
  })
  .add({
    tag: "PlaylistTrackSet",
    primaryKey: (set) => `${set.playlist}/${set.track}`,
    payload: Schema.Struct({
      playlist: Schema.String,
      track: Schema.String,
      present: Schema.Boolean,
    }),
  });

const listenerSchema = EventLog.schema(Listener);

/** Writes one of the listener's events to the log. */
export const listenerClient = EventLog.makeClient(listenerSchema);

// Each change is a plain function of what was kept, and applying one twice leaves what
// applying it once does: the journal may hand a handler the same entry again.

export const starSet =
  (star: { readonly track: string; readonly starred: boolean }) =>
  (kept: Kept): Kept => {
    const starred = new Set(kept.starred);
    if (star.starred) starred.add(star.track);
    else starred.delete(star.track);
    return { ...kept, starred };
  };

export const playlistNamed =
  (named: { readonly playlist: string; readonly name: string }) =>
  (kept: Kept): Kept => ({
    ...kept,
    playlists: new Map(kept.playlists).set(named.playlist, {
      name: named.name,
      tracks: kept.playlists.get(named.playlist)?.tracks ?? [],
    }),
  });

export const playlistRemoved =
  (removed: { readonly playlist: string }) =>
  (kept: Kept): Kept => {
    const playlists = new Map(kept.playlists);
    playlists.delete(removed.playlist);
    return { ...kept, playlists };
  };

/** A track joins the end of a playlist, or leaves it. A playlist that is gone takes none. */
export const playlistTrackSet =
  (set: { readonly playlist: string; readonly track: string; readonly present: boolean }) =>
  (kept: Kept): Kept => {
    const playlist = kept.playlists.get(set.playlist);
    if (playlist === undefined) return kept;
    const without = playlist.tracks.filter((track) => track !== set.track);
    const tracks =
      set.present && without.length === playlist.tracks.length
        ? [...playlist.tracks, set.track]
        : set.present
          ? playlist.tracks
          : without;
    return {
      ...kept,
      playlists: new Map(kept.playlists).set(set.playlist, { ...playlist, tracks }),
    };
  };

/** What the listener has kept, as the journal's events have left it. */
export class KeptNow extends Context.Service<KeptNow, Ref.Ref<Kept>>()("mleko/KeptNow") {
  static readonly layer = Layer.effect(KeptNow, Ref.make(nothingKept));
}

const handlers = EventLog.group(Listener, (handle) =>
  Effect.map(KeptNow, (kept) =>
    handle
      .handle("StarSet", ({ payload }) => Ref.update(kept, starSet(payload)))
      .handle("PlaylistNamed", ({ payload }) => Ref.update(kept, playlistNamed(payload)))
      .handle("PlaylistRemoved", ({ payload }) => Ref.update(kept, playlistRemoved(payload)))
      .handle("PlaylistTrackSet", ({ payload }) => Ref.update(kept, playlistTrackSet(payload))),
  ),
);

// The log wants an identity, which only a remote uses. With no remote it is made afresh
// each time and never kept; a synced log must keep one, and move it to a second device.
const identity = Layer.effect(EventLog.Identity, EventLog.makeIdentity).pipe(
  Layer.provide(EventLogEncryption.layerSubtle),
);

/**
 * The listener's log over whatever journal it is given, with what was kept rebuilt from
 * that journal before anything else is written.
 */
export const layerListener = EventLog.layer(listenerSchema, handlers, { replay: true }).pipe(
  Layer.provideMerge(KeptNow.layer),
  Layer.provide(identity),
);
