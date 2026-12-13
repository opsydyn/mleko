import { Story } from "@alchemy.run/domain/Story";
import { it } from "@effect/vitest";
import { Layer } from "effect";

import {
  AlreadyImported,
  DescribeTrack,
  FindTracks,
  ImportTrack,
  Library,
  LibraryHandlers,
  MemoryTrackStore,
  NotImported,
  Track,
  TrackDescribed,
  TrackId,
  TrackImported,
  TrackSummary,
} from "./library.ts";

const story = Story.make(Library, {
  layer: LibraryHandlers.pipe(Layer.provide(MemoryTrackStore)),
});
const track = Track.ref(TrackId.make("t-1"));
const id = (id: string) => ({ id: TrackId.make(id) });
const file = { title: "Tone", media: "sha256-aa", contentType: "audio/flac", bytes: 1024 };

it.effect("imports a stored file as a track", () =>
  story(
    Story.when(new ImportTrack({ trackId: track.id, ...file })),
    Story.then(track, new TrackImported(file)),
  ),
);

it.effect("changes nothing when the same file is imported again", () =>
  story(
    Story.given(track, new TrackImported(file)),
    Story.when(new ImportTrack({ trackId: track.id, ...file })),
  ),
);

it.effect("refuses a different file for a track already imported", () =>
  story(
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
    ...titled("t-1", "Tone"),
    ...titled("t-2", "Tone"),
    ...titled("t-3", "Silence"),
    Story.query(FindTracks, { text: "" }, [id("t-3"), id("t-1")], { take: 2 }),
    Story.query(FindTracks, { text: "" }, [id("t-2")], {
      take: 2,
      after: JSON.stringify(["tone", "t-1"]),
    }),
    // A cursor that cannot be read starts from the beginning.
    Story.query(FindTracks, { text: "" }, [id("t-3")], { take: 1, after: "nonsense" }),
  ),
);

it.effect("keeps one row for a track imported twice", () =>
  story(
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
    Story.when(new ImportTrack({ trackId: ref.id, ...tagged })),
    Story.then(ref, new TrackImported(tagged)),
    Story.state(ref, { _tag: "Imported", ...tagged }),
    Story.view(TrackSummary, ref, tagged),
    Story.query(FindTracks, { text: "" }, [{ id: ref.id, ...tagged }]),
  );
});

it.effect("finds a track by its artist or its album as well as its title", () => {
  const ref = Track.ref(TrackId.make("t-9"));
  return story(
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
      Story.given(track, new TrackImported({ ...file, ...tags })),
      Story.when(new DescribeTrack({ trackId: track.id, ...tags })),
      Story.then(track),
      Story.when(new DescribeTrack({ trackId: track.id, artist: "The Tones" })),
      Story.then(track, new TrackDescribed({ ...file, artist: "The Tones" })),
      Story.query(FindTracks, { text: "first light" }, []),
      Story.query(FindTracks, { text: "" }, [{ id: track.id }]),
    ),
);

it.effect("refuses to describe a track that was never imported", () =>
  story(
    Story.when(new DescribeTrack({ trackId: track.id, ...tags })),
    Story.rejected(new NotImported()),
  ),
);
