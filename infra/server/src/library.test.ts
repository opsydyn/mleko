import { Story } from "@alchemy.run/domain/Story";
import { it } from "@effect/vitest";
import { Layer } from "effect";

import { CurrentActor, listener, ListenerId, NotOwner, owner } from "./actor.ts";
import {
  IssueKey,
  KeyId,
  KeyIssued,
  KeyRevoked,
  KeyRing,
  KeyTaken,
  NoSuchKey,
  RevokeKey,
  ring,
} from "./keys.ts";
import {
  AlreadyImported,
  CountAlbums,
  CountArtists,
  CountTracks,
  DescribeTrack,
  FindAlbums,
  FindArtists,
  FindTracks,
  GiveTrackPicture,
  ImportTrack,
  Library,
  LibraryHandlers,
  MemoryTrackStore,
  NotImported,
  RemoveTrack,
  Track,
  TrackDescribed,
  TrackId,
  TrackFacets,
  TrackImported,
  TrackPictureGiven,
  TrackPictureWithdrawn,
  TrackRemoved,
  TracksHolding,
  TracksShowing,
  TrackSummary,
  WithdrawTrackPicture,
} from "./library.ts";

const story = Story.make(Library, {
  layer: LibraryHandlers.pipe(Layer.provide(MemoryTrackStore)),
});
// The owner, who alone may change the library, unless a story says someone else is asking.
const asOwner = Story.provide(CurrentActor, owner);
const asListener = Story.provide(CurrentActor, listener("ada"));
const track = Track.ref(TrackId.make("t-1"));
const id = (id: string) => ({ id: TrackId.make(id) });
const file = { title: "Tone", media: "sha256-aa", contentType: "audio/flac", bytes: 1024 };

it.effect("imports a stored file as a track", () =>
  story(
    asOwner,
    Story.when(new ImportTrack({ trackId: track.id, ...file })),
    Story.then(track, new TrackImported(file)),
  ),
);

it.effect("changes nothing when the same file is imported again", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported(file)),
    Story.when(new ImportTrack({ trackId: track.id, ...file })),
  ),
);

it.effect("refuses a different file for a track already imported", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported(file)),
    Story.when(new ImportTrack({ trackId: track.id, ...file, media: "sha256-bb" })),
    Story.rejected(new AlreadyImported()),
  ),
);

const titled = (id: string, title: string) => {
  const ref = Track.ref(TrackId.make(id));
  const imported = { ...file, title, media: `sha256-${id}` };
  return [
    Story.when(new ImportTrack({ trackId: ref.id, ...imported })),
    Story.then(ref, new TrackImported(imported)),
  ] as const;
};

it.effect("lists every track by title, whatever its case, and finds those a text is in", () =>
  story(
    asOwner,
    ...titled("t-1", "Tone"),
    ...titled("t-2", "another tone"),
    ...titled("t-3", "Silence"),
    Story.query(FindTracks, { text: "" }, [id("t-2"), id("t-3"), id("t-1")]),
    Story.query(FindTracks, { text: " TONE " }, [
      { ...id("t-2"), title: "another tone" },
      { ...id("t-1"), title: "Tone" },
    ]),
    Story.query(FindTracks, { text: "nothing" }, []),
  ),
);

it.effect("gives a list a page at a time, each starting after the last", () =>
  story(
    asOwner,
    ...titled("t-1", "Tone"),
    ...titled("t-2", "Tone"),
    ...titled("t-3", "Silence"),
    Story.query(FindTracks, { text: "" }, [id("t-3"), id("t-1")], { take: 2 }),
    Story.query(FindTracks, { text: "" }, [id("t-2")], {
      take: 2,
      after: JSON.stringify(["title", false, "tone", "tone", "t-1"]),
    }),
    // A cursor that cannot be read starts from the beginning.
    Story.query(FindTracks, { text: "" }, [id("t-3")], { take: 1, after: "nonsense" }),
  ),
);

it.effect("keeps one row for a track imported twice", () =>
  story(
    asOwner,
    ...titled("t-1", "Tone"),
    Story.when(new ImportTrack({ trackId: track.id, ...file, media: "sha256-t-1" })),
    Story.query(FindTracks, { text: "" }, [id("t-1")]),
  ),
);

const tagged = {
  ...file,
  title: "Tone",
  media: "sha256-tagged",
  artist: "The Tones",
  album: "First Light",
  genre: "Ambient",
  year: "2026",
  musicBrainz: "6b9a3f0c-1d2e-4f5a-8b7c-0123456789ab",
};

it.effect("records what a file's tags said, and shows it to a client and in the list", () => {
  const ref = Track.ref(TrackId.make("t-9"));
  return story(
    asOwner,
    Story.when(new ImportTrack({ trackId: ref.id, ...tagged })),
    Story.then(ref, new TrackImported(tagged)),
    Story.state(ref, { _tag: "Imported", ...tagged }),
    Story.view(TrackSummary, ref, tagged),
    Story.query(FindTracks, { text: "" }, [{ id: ref.id, ...tagged }]),
  );
});

it.effect(
  "lists in the order asked for, only the tracks of a genre, year or kind of file, and counts them",
  () => {
    const ref = Track.ref(TrackId.make("t-9"));
    const old = { ...file, title: "Zebra", media: "sha256-old", artist: "Abe", year: "1998" };
    const oldRef = Track.ref(TrackId.make("t-8"));
    return story(
      asOwner,
      ...titled("t-1", "Silence"),
      Story.when(new ImportTrack({ trackId: ref.id, ...tagged })),
      Story.then(ref, new TrackImported(tagged)),
      Story.when(new ImportTrack({ trackId: oldRef.id, ...old })),
      Story.then(oldRef, new TrackImported(old)),
      Story.query(FindTracks, { text: "" }, [id("t-1"), id("t-9"), id("t-8")]),
      // A track that names no artist or year is last, whichever way the list runs.
      Story.query(FindTracks, { text: "", sort: "artist" }, [id("t-8"), id("t-9"), id("t-1")]),
      Story.query(FindTracks, { text: "", sort: "year", descending: true }, [
        id("t-9"),
        id("t-8"),
        id("t-1"),
      ]),
      Story.query(FindTracks, { text: "", sort: "year" }, [id("t-9")], {
        take: 1,
        after: JSON.stringify(["year", false, 1998, "zebra", "t-8"]),
      }),
      Story.query(FindTracks, { text: "", genre: "ambient" }, [id("t-9")]),
      Story.query(FindTracks, { text: "", year: 1998 }, [id("t-8")]),
      Story.query(FindTracks, { text: "", format: "flac" }, [id("t-1"), id("t-9"), id("t-8")]),
      Story.query(CountTracks, { text: "" }, 3),
      Story.query(CountTracks, { text: "", year: 2026 }, 1),
      Story.query(CountTracks, { text: "zebra", year: 2026 }, 0),
      Story.query(
        TrackFacets,
        {},
        {
          genres: [{ value: "Ambient", tracks: 1 }],
          years: [
            { value: "1998", tracks: 1 },
            { value: "2026", tracks: 1 },
          ],
          formats: [{ value: "flac", tracks: 3 }],
        },
      ),
      // A listener may ask all of it.
      asListener,
      Story.query(CountTracks, { text: "" }, 3),
      Story.query(
        TrackFacets,
        {},
        {
          genres: [{ value: "Ambient", tracks: 1 }],
          years: [
            { value: "1998", tracks: 1 },
            { value: "2026", tracks: 1 },
          ],
          formats: [{ value: "flac", tracks: 3 }],
        },
      ),
    );
  },
);

it.effect("reads albums and artists off the tracks, as they come and go, for any actor", () => {
  const imported = (id: string, more: object) => {
    const ref = Track.ref(TrackId.make(id));
    const made = { ...file, title: id, media: `sha256-${id}`, ...more };
    return [
      Story.when(new ImportTrack({ trackId: ref.id, ...made })),
      Story.then(ref, new TrackImported(made)),
    ];
  };
  const spoon = { album: "Intec 50", artist: "Carl Cox", year: "2001", seconds: 300 };
  return story(
    asOwner,
    ...imported("k-1", { ...spoon, trackNumber: 1 }),
    ...imported("k-2", { ...spoon, trackNumber: 2 }),
    ...imported("r-1", { album: "Remixes", artist: "Dj Q" }),
    ...imported("r-2", { album: "Remixes", artist: "Audio Soul Project" }),
    Story.query(FindAlbums, { text: "" }, [
      { name: "Intec 50", artist: "Carl Cox", year: "2001", tracks: 2, seconds: 600 },
      { name: "Remixes", tracks: 2, seconds: 0 },
    ]),
    Story.query(FindAlbums, { text: "", sort: "artist", descending: true }, [
      { name: "Intec 50", artist: "Carl Cox", year: "2001", tracks: 2, seconds: 600 },
      { name: "Remixes", tracks: 2, seconds: 0 },
    ]),
    Story.query(CountAlbums, { text: "", artist: "dj q" }, 1),
    Story.query(FindArtists, { text: "" }, [
      { name: "Audio Soul Project", albums: 1, tracks: 1 },
      { name: "Carl Cox", albums: 1, tracks: 2 },
      { name: "Dj Q", albums: 1, tracks: 1 },
    ]),
    Story.query(FindArtists, { text: "" }, [{ name: "Carl Cox", albums: 1, tracks: 2 }], {
      take: 1,
      after: JSON.stringify(["name", false, "audio soul project", "", ""]),
    }),
    // A track taken out is out of its album, and an artist with none left is gone.
    Story.when(new RemoveTrack({ trackId: TrackId.make("r-1") })),
    Story.then(Track.ref(TrackId.make("r-1")), new TrackRemoved({})),
    asListener,
    Story.query(CountAlbums, { text: "" }, 2),
    Story.query(CountArtists, { text: "" }, 2),
    Story.query(FindAlbums, { text: "remix" }, [
      { name: "Remixes", artist: "Audio Soul Project", tracks: 1, seconds: 0 },
    ]),
  );
});

it.effect("finds a track by its artist or its album as well as its title", () => {
  const ref = Track.ref(TrackId.make("t-9"));
  return story(
    asOwner,
    ...titled("t-1", "Silence"),
    Story.when(new ImportTrack({ trackId: ref.id, ...tagged })),
    Story.then(ref, new TrackImported(tagged)),
    Story.query(FindTracks, { text: "the tones" }, [id("t-9")]),
    Story.query(FindTracks, { text: "FIRST" }, [id("t-9")]),
    Story.query(FindTracks, { text: "tone" }, [id("t-9")]),
    // A text is looked for in each of them, never across two.
    Story.query(FindTracks, { text: "tone the" }, []),
    Story.query(FindTracks, { text: "ambient" }, []),
  );
});

const tags = {
  artist: "The Tones",
  album: "First Light",
  genre: "Ambient",
  year: "2026",
  musicBrainz: "6b9a3f0c-1d2e-4f5a-8b7c-0123456789ab",
};

it.effect("gives a track imported without tags what its file says, wherever a track is read", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported(file)),
    Story.when(new DescribeTrack({ trackId: track.id, title: "From The Tag", ...tags })),
    // The title was given when the track was imported, and is kept.
    Story.then(track, new TrackDescribed({ ...file, ...tags })),
    Story.state(track, { _tag: "Imported", ...file, ...tags }),
    Story.view(TrackSummary, track, { ...file, ...tags }),
    Story.query(FindTracks, { text: "the tones" }, [{ id: track.id, ...file, ...tags }]),
  ),
);

it.effect("names a track from its tags only where it was still called by its id", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, title: track.id })),
    Story.when(new DescribeTrack({ trackId: track.id, title: "From The Tag" })),
    Story.then(track, new TrackDescribed({ ...file, title: "From The Tag" })),
    Story.when(new DescribeTrack({ trackId: track.id, title: "Another" })),
    Story.then(track),
    Story.query(FindTracks, { text: "" }, [{ id: track.id, title: "From The Tag" }]),
  ),
);

it.effect(
  "drops a tag the file no longer gives, and changes nothing when told the same again",
  () =>
    story(
      asOwner,
      Story.given(track, new TrackImported({ ...file, ...tags })),
      Story.when(new DescribeTrack({ trackId: track.id, ...tags })),
      Story.then(track),
      Story.when(new DescribeTrack({ trackId: track.id, artist: "The Tones" })),
      Story.then(track, new TrackDescribed({ ...file, artist: "The Tones" })),
      Story.query(FindTracks, { text: "first light" }, []),
      Story.query(FindTracks, { text: "" }, [{ id: track.id }]),
    ),
);

const seen = { picture: `sha256-${"ab".repeat(32)}`, seconds: 215.25 };

it.effect("records a file's picture and length, and gives them wherever a track is read", () =>
  story(
    asOwner,
    Story.when(new ImportTrack({ trackId: track.id, ...file, ...seen })),
    Story.then(track, new TrackImported({ ...file, ...seen })),
    Story.state(track, { _tag: "Imported", ...file, ...seen }),
    Story.view(TrackSummary, track, { ...file, ...seen }),
    Story.query(FindTracks, { text: "" }, [{ id: track.id, ...file, ...seen }]),
    Story.query(TracksShowing, { picture: seen.picture }, 1),
  ),
);

it.effect(
  "gives a track imported before either was read its picture and length, and drops them again",
  () =>
    story(
      asOwner,
      Story.given(track, new TrackImported(file)),
      Story.when(new DescribeTrack({ trackId: track.id, ...seen })),
      Story.then(track, new TrackDescribed({ ...file, ...seen })),
      Story.view(TrackSummary, track, { ...file, ...seen }),
      Story.query(TracksShowing, { picture: seen.picture }, 1),
      // Told the same again, nothing is recorded.
      Story.when(new DescribeTrack({ trackId: track.id, ...seen })),
      Story.then(track),
      // A file that has another picture now, and then none.
      Story.when(new DescribeTrack({ trackId: track.id, ...seen, picture: "sha256-other" })),
      Story.then(track, new TrackDescribed({ ...file, ...seen, picture: "sha256-other" })),
      Story.query(TracksShowing, { picture: seen.picture }, 0),
      Story.query(TracksShowing, { picture: "sha256-other" }, 1),
      Story.when(new DescribeTrack({ trackId: track.id })),
      Story.then(track, new TrackDescribed(file)),
      Story.state(track, { _tag: "Imported", ...file }),
      Story.query(TracksShowing, { picture: "sha256-other" }, 0),
    ),
);

const placed = { albumArtist: "Various Artists", trackNumber: 3, discNumber: 2 };

it.effect("records who a track's album is by and where it comes on it, wherever it is read", () =>
  story(
    asOwner,
    Story.when(new ImportTrack({ trackId: track.id, ...file, ...placed })),
    Story.then(track, new TrackImported({ ...file, ...placed })),
    Story.state(track, { _tag: "Imported", ...file, ...placed }),
    Story.view(TrackSummary, track, { ...file, ...placed }),
    Story.query(FindTracks, { text: "" }, [{ id: track.id, ...file, ...placed }]),
  ),
);

it.effect(
  "gives a track imported before they were read its album's artist and numbers, and drops them",
  () =>
    story(
      asOwner,
      Story.given(track, new TrackImported(file)),
      Story.when(new DescribeTrack({ trackId: track.id, ...placed })),
      Story.then(track, new TrackDescribed({ ...file, ...placed })),
      Story.view(TrackSummary, track, { ...file, ...placed }),
      Story.when(new DescribeTrack({ trackId: track.id, ...placed })),
      Story.then(track),
      // Renumbered, and then with none.
      Story.when(new DescribeTrack({ trackId: track.id, ...placed, trackNumber: 4 })),
      Story.then(track, new TrackDescribed({ ...file, ...placed, trackNumber: 4 })),
      Story.when(new DescribeTrack({ trackId: track.id })),
      Story.then(track, new TrackDescribed(file)),
      Story.query(FindTracks, { text: "" }, [{ id: track.id, ...file }]),
    ),
);

it.effect("counts the tracks that have a picture, as one of them is removed", () => {
  const twin = Track.ref(TrackId.make("t-2"));
  return story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, ...seen })),
    Story.given(twin, new TrackImported({ ...file, title: "Twin", media: "sha256-bb", ...seen })),
    Story.query(TracksShowing, { picture: seen.picture }, 2),
    Story.when(new RemoveTrack({ trackId: track.id })),
    Story.then(track, new TrackRemoved({})),
    Story.query(TracksShowing, { picture: seen.picture }, 1),
    Story.query(TracksShowing, { picture: "sha256-none" }, 0),
  );
});

it.effect("orders the list by length either way, a track of unknown length last", () => {
  const long = Track.ref(TrackId.make("t-2"));
  const unknown = Track.ref(TrackId.make("t-3"));
  return story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, seconds: 61.5 })),
    Story.given(long, new TrackImported({ ...file, title: "Long", seconds: 600 })),
    Story.given(unknown, new TrackImported({ ...file, title: "Unknown" })),
    Story.query(FindTracks, { text: "", sort: "length" }, [id("t-1"), id("t-2"), id("t-3")]),
    Story.query(FindTracks, { text: "", sort: "length", descending: true }, [
      id("t-2"),
      id("t-1"),
      id("t-3"),
    ]),
  );
});

it.effect("refuses to describe a track that was never imported", () =>
  story(
    asOwner,
    Story.when(new DescribeTrack({ trackId: track.id, ...tags })),
    Story.rejected(new NotImported()),
  ),
);

it.effect(
  "lets a listener find tracks, and refuses one who would add, describe or remove a track",
  () =>
    story(
      Story.given(track, new TrackImported(file)),
      asListener,
      Story.query(FindTracks, { text: "" }, [{ id: track.id }]),
      Story.when(new ImportTrack({ trackId: TrackId.make("t-2"), ...file })),
      Story.rejected(new NotOwner()),
      Story.when(new DescribeTrack({ trackId: track.id, ...tags })),
      Story.rejected(new NotOwner()),
      Story.when(new RemoveTrack({ trackId: track.id })),
      Story.rejected(new NotOwner()),
      Story.state(track, { _tag: "Imported", ...file }),
      Story.query(FindTracks, { text: "" }, [{ id: track.id }]),
    ),
);

it.effect("removes a track from wherever a track is read", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, ...tags })),
    Story.when(new RemoveTrack({ trackId: track.id })),
    Story.then(track, new TrackRemoved({})),
    Story.state(track, { _tag: "Absent" }),
    Story.view(TrackSummary, track, { title: "", media: null, contentType: "", bytes: 0 }),
    Story.query(FindTracks, { text: "" }, []),
    Story.query(TracksHolding, { media: file.media }, 0),
  ),
);

it.effect(
  "changes nothing when a track that is not there is removed, or one is removed twice",
  () =>
    story(
      asOwner,
      Story.when(new RemoveTrack({ trackId: track.id })),
      Story.then(track),
      Story.given(track, new TrackImported(file)),
      Story.when(new RemoveTrack({ trackId: track.id })),
      Story.then(track, new TrackRemoved({})),
      Story.when(new RemoveTrack({ trackId: track.id })),
      Story.then(track),
    ),
);

it.effect(
  "leaves the other tracks, and counts those that still have the removed one's file",
  () => {
    const twin = Track.ref(TrackId.make("t-2"));
    const other = Track.ref(TrackId.make("t-3"));
    return story(
      asOwner,
      Story.given(track, new TrackImported(file)),
      Story.given(twin, new TrackImported({ ...file, title: "Twin" })),
      Story.given(other, new TrackImported({ ...file, title: "Other", media: "sha256-bb" })),
      Story.query(TracksHolding, { media: file.media }, 2),
      Story.when(new RemoveTrack({ trackId: track.id })),
      Story.then(track, new TrackRemoved({})),
      Story.query(TracksHolding, { media: file.media }, 1),
      Story.query(TracksHolding, { media: "sha256-bb" }, 1),
      Story.query(TracksHolding, { media: "sha256-none" }, 0),
      Story.query(FindTracks, { text: "" }, [id("t-3"), id("t-2")]),
      Story.state(twin, { _tag: "Imported", ...file, title: "Twin" }),
    );
  },
);

it.effect("takes a removed track's id for another file, and forgets the first", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, ...tags })),
    Story.when(new RemoveTrack({ trackId: track.id })),
    Story.then(track, new TrackRemoved({})),
    Story.when(new ImportTrack({ trackId: track.id, ...file, title: "Again", media: "sha256-cc" })),
    Story.then(track, new TrackImported({ ...file, title: "Again", media: "sha256-cc" })),
    Story.view(TrackSummary, track, { ...file, title: "Again", media: "sha256-cc" }),
    // Nothing of the first file's tags is left on the track.
    Story.query(FindTracks, { text: "the tones" }, []),
    Story.query(FindTracks, { text: "" }, [{ id: track.id, title: "Again", media: "sha256-cc" }]),
    Story.query(TracksHolding, { media: file.media }, 0),
  ),
);

it.effect("refuses to describe a track that was removed", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported(file), new TrackRemoved({})),
    Story.when(new DescribeTrack({ trackId: track.id, ...tags })),
    Story.rejected(new NotImported()),
  ),
);

const keys = KeyRing.ref(ring);
const key = KeyId.make("aa".repeat(32));
const ada = { id: ListenerId.make("ada") };
const at = "2026-12-13T09:00:00.000Z";
const later = "2026-12-14T09:00:00.000Z";

it.effect("issues a key to a listener, once", () =>
  story(
    asOwner,
    Story.clock(at),
    Story.when(new IssueKey({ keyId: key, listener: ada.id })),
    Story.then(keys, new KeyIssued({ keyId: key, listener: ada.id, at })),
    Story.when(new IssueKey({ keyId: key, listener: ada.id })),
    Story.then(keys),
    Story.state(keys, { keys: { [key]: { listener: ada.id, issued: at } } }),
  ),
);

it.effect("refuses a key that is already another listener's", () =>
  story(
    asOwner,
    Story.given(keys, new KeyIssued({ keyId: key, listener: ada.id, at })),
    Story.when(new IssueKey({ keyId: key, listener: ListenerId.make("bo") })),
    Story.rejected(new KeyTaken()),
  ),
);

it.effect("revokes a key for good: once, and never to be issued again", () =>
  story(
    asOwner,
    Story.given(keys, new KeyIssued({ keyId: key, listener: ada.id, at })),
    Story.clock(later),
    Story.when(new RevokeKey({ keyId: key })),
    Story.then(keys, new KeyRevoked({ keyId: key, at: later })),
    Story.when(new RevokeKey({ keyId: key })),
    Story.then(keys),
    Story.state(keys, { keys: { [key]: { listener: ada.id, issued: at, revoked: later } } }),
    Story.when(new IssueKey({ keyId: key, listener: ada.id })),
    Story.rejected(new KeyTaken()),
  ),
);

it.effect("refuses to revoke a key that was never issued", () =>
  story(asOwner, Story.when(new RevokeKey({ keyId: key })), Story.rejected(new NoSuchKey())),
);

it.effect("refuses a listener who would issue or revoke a key, their own too", () =>
  story(
    Story.given(keys, new KeyIssued({ keyId: key, listener: ada.id, at })),
    asListener,
    Story.when(new IssueKey({ keyId: KeyId.make("bb".repeat(32)), listener: ada.id })),
    Story.rejected(new NotOwner()),
    Story.when(new RevokeKey({ keyId: key })),
    Story.rejected(new NotOwner()),
    Story.state(keys, { keys: { [key]: { listener: ada.id, issued: at } } }),
  ),
);

// --- A picture the owner gives a track, in place of any its file has -------------------

const cover = `sha256-${"cd".repeat(32)}`;
const scan = `sha256-${"ef".repeat(32)}`;

it.effect("gives a track a picture, shows it wherever the track is read, and replaces it", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, ...seen })),
    Story.when(new GiveTrackPicture({ trackId: track.id, picture: cover })),
    Story.then(track, new TrackPictureGiven({ ...file, ...seen, picture: cover })),
    Story.state(track, { _tag: "Imported", ...file, ...seen, picture: cover, given: true }),
    Story.view(TrackSummary, track, { ...file, ...seen, picture: cover }),
    Story.query(FindTracks, { text: "" }, [{ id: track.id, ...file, ...seen, picture: cover }]),
    // The file's own is shown by no track now, and so may be cleared.
    Story.query(TracksShowing, { picture: seen.picture }, 0),
    Story.query(TracksShowing, { picture: cover }, 1),
    // Given the same again, nothing is recorded.
    Story.when(new GiveTrackPicture({ trackId: track.id, picture: cover })),
    Story.then(track),
    Story.when(new GiveTrackPicture({ trackId: track.id, picture: scan })),
    Story.then(track, new TrackPictureGiven({ ...file, ...seen, picture: scan })),
    Story.query(TracksShowing, { picture: cover }, 0),
    Story.query(TracksShowing, { picture: scan }, 1),
  ),
);

it.effect("records as given a picture that is the one the file already has", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, ...seen })),
    Story.when(new GiveTrackPicture({ trackId: track.id, picture: seen.picture })),
    Story.then(track, new TrackPictureGiven({ ...file, ...seen })),
    Story.state(track, { _tag: "Imported", ...file, ...seen, given: true }),
  ),
);

it.effect("leaves a given picture standing when the file's tags are read again", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported(file)),
    Story.given(track, new TrackPictureGiven({ ...file, picture: cover })),
    // The file has a picture of its own, a length and an artist: all but the picture are taken.
    Story.when(new DescribeTrack({ trackId: track.id, ...seen, artist: "Ada" })),
    Story.then(
      track,
      new TrackDescribed({ ...file, artist: "Ada", seconds: seen.seconds, picture: cover }),
    ),
    Story.state(track, {
      _tag: "Imported",
      ...file,
      artist: "Ada",
      seconds: seen.seconds,
      picture: cover,
      given: true,
    }),
    Story.query(TracksShowing, { picture: seen.picture }, 0),
    // Read again and saying the same, nothing is recorded; nor when the file has no picture.
    Story.when(new DescribeTrack({ trackId: track.id, ...seen, artist: "Ada" })),
    Story.then(track),
    Story.when(new DescribeTrack({ trackId: track.id, seconds: seen.seconds, artist: "Ada" })),
    Story.then(track),
    Story.view(TrackSummary, track, {
      ...file,
      artist: "Ada",
      seconds: seen.seconds,
      picture: cover,
    }),
  ),
);

it.effect("takes a given picture back, for the file's own and then for none", () => {
  const bare = Track.ref(TrackId.make("t-2"));
  const other = { ...file, title: "Bare", media: "sha256-bb" };
  return story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, ...seen })),
    Story.given(track, new TrackPictureGiven({ ...file, ...seen, picture: cover })),
    Story.given(bare, new TrackImported(other)),
    Story.given(bare, new TrackPictureGiven({ ...other, picture: cover })),
    Story.query(TracksShowing, { picture: cover }, 2),
    Story.when(new WithdrawTrackPicture({ trackId: track.id, picture: seen.picture })),
    Story.then(track, new TrackPictureWithdrawn({ ...file, ...seen })),
    Story.state(track, { _tag: "Imported", ...file, ...seen }),
    Story.view(TrackSummary, track, { ...file, ...seen }),
    // The other track given it still shows it.
    Story.query(TracksShowing, { picture: cover }, 1),
    Story.when(new WithdrawTrackPicture({ trackId: bare.id })),
    Story.then(bare, new TrackPictureWithdrawn(other)),
    Story.state(bare, { _tag: "Imported", ...other }),
    Story.query(TracksShowing, { picture: cover }, 0),
    // Its file's tags are its own again.
    Story.when(new DescribeTrack({ trackId: bare.id, picture: scan })),
    Story.then(bare, new TrackDescribed({ ...other, picture: scan })),
  );
});

it.effect("records nothing when a track given no picture has one taken back", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported({ ...file, ...seen })),
    Story.when(new WithdrawTrackPicture({ trackId: track.id })),
    Story.then(track),
    Story.state(track, { _tag: "Imported", ...file, ...seen }),
  ),
);

it.effect("gives and takes back no picture for a track that is not there, or for a listener", () =>
  story(
    asOwner,
    Story.when(new GiveTrackPicture({ trackId: track.id, picture: cover })),
    Story.rejected(new NotImported()),
    Story.when(new WithdrawTrackPicture({ trackId: track.id })),
    Story.rejected(new NotImported()),
    Story.given(track, new TrackImported(file)),
    asListener,
    Story.when(new GiveTrackPicture({ trackId: track.id, picture: cover })),
    Story.rejected(new NotOwner()),
    Story.when(new WithdrawTrackPicture({ trackId: track.id })),
    Story.rejected(new NotOwner()),
    Story.state(track, { _tag: "Imported", ...file }),
  ),
);

it.effect("forgets a picture was given when its track is removed and imported again", () =>
  story(
    asOwner,
    Story.given(track, new TrackImported(file)),
    Story.given(track, new TrackPictureGiven({ ...file, picture: cover })),
    Story.given(track, new TrackRemoved({})),
    Story.given(track, new TrackImported(file)),
    Story.when(new DescribeTrack({ trackId: track.id, picture: scan })),
    Story.then(track, new TrackDescribed({ ...file, picture: scan })),
  ),
);
