import { Story } from "@alchemy.run/domain/Story";
import { it } from "@effect/vitest";

import { AlreadyImported, ImportTrack, Library, Track, TrackId, TrackImported } from "./library.ts";

const story = Story.make(Library, {});
const track = Track.ref(TrackId.make("t-1"));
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
