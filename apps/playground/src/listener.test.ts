import { expect, it } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";
import { EventJournal } from "effect/eventlog";
import fc from "fast-check";
import {
  KeptNow,
  layerListener,
  listenerClient,
  nothingKept,
  playlistNamed,
  playlistRemoved,
  playlistTrackSet,
  starSet,
  type Kept,
} from "./listener";

/** One opening of the Player over `journal`: it writes with `use`, then says what is kept. */
const over = (journal: EventJournal.EventJournal["Service"]) =>
  Layer.provide(layerListener, Layer.succeed(EventJournal.EventJournal, journal));
const written = Effect.fnUntraced(function* <A, E>(
  use: (write: Effect.Success<typeof listenerClient>) => Effect.Effect<A, E>,
) {
  yield* use(yield* listenerClient);
  return yield* Ref.get(yield* KeptNow);
});
const opened = <A, E>(
  journal: EventJournal.EventJournal["Service"],
  use: (write: Effect.Success<typeof listenerClient>) => Effect.Effect<A, E>,
) => written(use).pipe(Effect.provide(over(journal)));

const plain = (kept: Kept) => ({
  starred: [...kept.starred].toSorted(),
  playlists: Object.fromEntries(kept.playlists),
});

it.effect("keeps a star and a playlist with no server", () =>
  Effect.gen(function* () {
    const journal = yield* EventJournal.makeMemory;
    const kept = yield* opened(journal, (write) =>
      Effect.gen(function* () {
        yield* write({ event: "StarSet", payload: { track: "t-1", starred: true } });
        yield* write({ event: "PlaylistNamed", payload: { playlist: "p-1", name: "Late" } });
        yield* write({
          event: "PlaylistTrackSet",
          payload: { playlist: "p-1", track: "t-2", present: true },
        });
        yield* write({
          event: "PlaylistTrackSet",
          payload: { playlist: "p-1", track: "t-1", present: true },
        });
      }),
    );
    expect(plain(kept)).toEqual({
      starred: ["t-1"],
      playlists: { "p-1": { name: "Late", tracks: ["t-2", "t-1"] } },
    });
  }),
);

it.effect("rebuilds what was kept from the journal when the Player opens again", () =>
  Effect.gen(function* () {
    const journal = yield* EventJournal.makeMemory;
    const first = yield* opened(journal, (write) =>
      Effect.gen(function* () {
        yield* write({ event: "StarSet", payload: { track: "t-1", starred: true } });
        yield* write({ event: "StarSet", payload: { track: "t-2", starred: true } });
        yield* write({ event: "StarSet", payload: { track: "t-1", starred: false } });
        yield* write({ event: "PlaylistNamed", payload: { playlist: "p-1", name: "Late" } });
        yield* write({ event: "PlaylistNamed", payload: { playlist: "p-1", name: "Later" } });
        yield* write({
          event: "PlaylistTrackSet",
          payload: { playlist: "p-1", track: "t-2", present: true },
        });
      }),
    );
    // A second opening has its own, empty memory: only the journal carries over.
    const second = yield* opened(journal, () => Effect.void);
    expect(plain(second)).toEqual(plain(first));
    expect(plain(second)).toEqual({
      starred: ["t-2"],
      playlists: { "p-1": { name: "Later", tracks: ["t-2"] } },
    });
    // A third opening writes on top of what the first left.
    const third = yield* opened(journal, (write) =>
      write({ event: "PlaylistRemoved", payload: { playlist: "p-1" } }),
    );
    expect(plain(third)).toEqual({ starred: ["t-2"], playlists: {} });
  }),
);

const id = fc.constantFrom("a", "b", "c");
const change = fc.oneof(
  fc.record({ track: id, starred: fc.boolean() }).map(starSet),
  fc.record({ playlist: id, name: fc.string() }).map(playlistNamed),
  fc.record({ playlist: id }).map(playlistRemoved),
  fc.record({ playlist: id, track: id, present: fc.boolean() }).map(playlistTrackSet),
);
const after = (kept: Kept, changes: ReadonlyArray<(kept: Kept) => Kept>) =>
  changes.reduce((now, apply) => apply(now), kept);

it("leaves the same thing kept when a change is applied twice, as a replay may", () => {
  fc.assert(
    fc.property(fc.array(change), change, (before, again) => {
      const once = again(after(nothingKept, before));
      expect(plain(again(once))).toEqual(plain(once));
    }),
  );
});

it("never lists a track twice in a playlist, nor in one that is gone", () => {
  fc.assert(
    fc.property(fc.array(change), (changes) => {
      const kept = after(nothingKept, changes);
      for (const playlist of kept.playlists.values())
        expect(new Set(playlist.tracks).size).toBe(playlist.tracks.length);
    }),
  );
});
