import { SleeveStatus } from "@opsydyn/effect-knobs";
import { expect, it, vi } from "@effect/vitest";
import { Effect, Exit, Scope } from "effect";

import { beatLines, deckGrid, showTags, sleeveStatus, TrackLoad, trackTitle } from "./track-load";

const tags = { title: "Night Signal", artist: "Kestrel", genre: "Techno" };

it("shows a deck's sleeve as the load under way, and otherwise as the track it holds", () => {
  expect(sleeveStatus(TrackLoad.Idle(), "", {})).toEqual(SleeveStatus.Empty());
  expect(
    sleeveStatus(TrackLoad.Loading({ name: "night signal.mp3", stage: "decoding" }), "", {}),
  ).toEqual(SleeveStatus.Reading({ name: "night signal" }));
  expect(
    sleeveStatus(TrackLoad.Ready({ name: "night signal.mp3" }), "night signal.mp3", tags),
  ).toEqual(SleeveStatus.Tagged({ tags: { name: "night signal", ...tags } }));
  // A track with no tags is still a track: it goes by its file's name.
  expect(sleeveStatus(TrackLoad.Ready({ name: "untitled 04.mp3" }), "untitled 04.mp3", {})).toEqual(
    SleeveStatus.Tagged({ tags: { name: "untitled 04" } }),
  );
});

it("keeps the sleeve of the track a deck still holds when a later load fails", () => {
  const failed = TrackLoad.Failed({ name: "bad.mp3", reason: "Unable to decode audio" });
  expect(sleeveStatus(failed, "night signal.mp3", tags)).toEqual(
    SleeveStatus.Tagged({ tags: { name: "night signal", ...tags } }),
  );
  expect(sleeveStatus(failed, "", {})).toEqual(
    SleeveStatus.Failed({ reason: "bad.mp3: Unable to decode audio" }),
  );
});

it("titles a track from its tags, and from its file's name without them", () => {
  expect(trackTitle("night signal.mp3", tags)).toBe("Night Signal");
  expect(trackTitle("night signal.mp3", { artist: "Kestrel" })).toBe("night signal");
  expect(trackTitle("", {})).toBe("");
});

it.effect("passes a track's words on as they are, and its picture as an address", () =>
  Effect.gen(function* () {
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    const scope = yield* Scope.make();
    const picture = {
      type: "image/png" as const,
      bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]),
    };
    const read = { ...tags, album: "Low Tide", year: "1997", picture };
    const showing = showTags(read).pipe(Scope.provide(scope));
    const shown = yield* showing;
    expect(shown).toEqual({ ...tags, album: "Low Tide", year: "1997", picture: shown.picture });
    expect(shown.picture).toMatch(/^blob:/);
    // The address lasts as long as the track does.
    expect(revoked).not.toHaveBeenCalled();
    yield* Scope.close(scope, Exit.void);
    expect(revoked).toHaveBeenCalledExactlyOnceWith(shown.picture);
    vi.restoreAllMocks();
    // No picture, no address to keep.
    const plain = showTags(tags).pipe(Effect.scoped);
    expect(yield* plain).toEqual(tags);
  }),
);

it("lays a deck's beat grid once for each way of counting it, and not again each frame", () => {
  const spans = [{ from: 0, bpm: 120, beat: 0 }];
  const once = beatLines(spans, 8, 1);
  expect(once).toHaveLength(16);
  // The same followed beat, length and count give the very same lines.
  expect(beatLines(spans, 8, 1)).toBe(once);
  expect(beatLines(spans, 8, 2)).toHaveLength(32);
  expect(beatLines(spans, 8, 2)).toBe(beatLines(spans, 8, 2));
  expect(beatLines(spans, 4, 1)).toHaveLength(8);
  // A deck with no beat found, or nothing loaded, has no grid.
  expect(beatLines([], 8, 1)).toEqual([]);
  expect(beatLines(spans, 0, 1)).toEqual([]);
});

it("counts a deck's bars from the beat nearest where the DJ set bar 1", () => {
  const spans = [{ from: 0, bpm: 120, beat: 0 }];
  // No bar 1 set: the grid counts from its first beat.
  expect(deckGrid(spans, 8, 1, null)).toEqual({ beats: beatLines(spans, 8, 1) });
  // Set at 1.1s, the nearest beat is the third, at 1.0s.
  expect(deckGrid(spans, 8, 1, 1.1).downbeat).toBe(2);
  // Counted in double time the same place is the fifth beat: bar 1 stays where it was set.
  expect(deckGrid(spans, 8, 2, 1.1).downbeat).toBe(4);
  expect(deckGrid([], 0, 1, 1.1)).toEqual({ beats: [], downbeat: 0 });
});
