import { Story } from "@alchemy.run/domain/Story";
import { it } from "@effect/vitest";
import { Layer } from "effect";

import {
  AlreadyImported,
  FindTracks,
  ImportTrack,
  Library,
  LibraryHandlers,
  MemoryTrackStore,
  Track,
  TrackId,
  TrackImported,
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
