import { HtmlLocator, HtmlPlay, HtmlScene, TestImages } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import {
  LineFocus,
  TrackTable,
  TrackTableEvent,
  sortedBy,
  sortedTracks,
  trackTime,
} from "./track-table.ts";

const rows = [
  { id: "a1", title: "Night Signal", artist: "Kites", album: "Low Orbit", year: 2021 },
  { id: "b2", title: "afterglow", artist: "Halden", format: "flac" },
  { id: "c3", title: "Slipstream 10", year: 1998 },
  { id: "d4", title: "Slipstream 9", artist: "kites" },
];
const props = { label: "Tracks", rows, empty: "No matches" };
const grid = HtmlLocator.role("grid", { name: "Tracks" });
const line = (id: string) => Locator.attr("data-id", id);
const lines = Locator.attr("data-id");
const heading = (name: string) => HtmlLocator.role("button", { name });
const ids = (sorted: ReadonlyArray<{ readonly id: string }>) => sorted.map((row) => row.id);

it.effect("lists a line to a track under a heading for each column", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, props);
    s.expectMount(LineFocus());
    s.expect(grid)
      .toExist()
      .expect(HtmlLocator.role("columnheader"))
      .toHaveCount(7)
      .expect(lines)
      .toHaveCount(4)
      .expect(Locator.inside(line("a1"), Locator.text("Low Orbit")))
      .toExist()
      // A kind of file is printed as a deck prints it.
      .expect(Locator.inside(line("b2"), Locator.text("FLAC")))
      .toExist();
  }),
);

it.effect("reports a line pressed as picked, and one entered as asked for", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, props);
    s.expectMount(LineFocus());
    s.click(line("b2"))
      .emitted(TrackTableEvent.Selected({ id: "b2" }))
      .keydown(line("d4"), "Enter")
      .emitted(TrackTableEvent.Chosen({ id: "d4" }));
  }),
);

it.effect("reports the line the arrow keys moved focus to as picked", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, props);
    s.expectMount(LineFocus())
      .mounted(LineFocus, "c3")
      .emitted(TrackTableEvent.Selected({ id: "c3" }));
  }),
);

it.effect("reports the column whose heading was pressed, and marks the one it stands by", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, {
      ...props,
      sort: { column: "Artist", descending: true },
    });
    s.expectMount(LineFocus());
    s.click(heading("Year"))
      .emitted(TrackTableEvent.Sorted({ column: "Year" }))
      .expect(HtmlLocator.role("columnheader", { name: "Artist" }))
      .toHaveAttribute("aria-sort", "descending")
      .expect(HtmlLocator.role("columnheader", { name: "Year" }))
      .toHaveAttribute("aria-sort", "none");
  }),
);

it.effect("marks the picked line and the current track, and stops Tab on the picked line", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, { ...props, selected: "c3", current: "a1" });
    s.expectMount(LineFocus());
    s.expect(line("c3"))
      .toHaveAttribute("aria-selected", "true")
      .expect(line("c3"))
      .toHaveAttribute("tabindex", "0")
      .expect(line("a1"))
      .toHaveAttribute("aria-selected", "false")
      .expect(line("a1"))
      .toHaveAttribute("tabindex", "-1")
      .expect(line("a1"))
      .toHaveAttribute("aria-current", "true")
      .expect(line("c3"))
      .toHaveAttribute("aria-current", false);
  }),
);

it.effect("stops Tab on the first line while none of them is picked", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, { ...props, selected: "gone" });
    s.expectMount(LineFocus());
    s.expect(line("a1")).toHaveAttribute("tabindex", "0");
  }),
);

it.effect("says what it was given to say while it lists nothing", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, { ...props, rows: [] });
    s.expectMount(LineFocus());
    s.expect(lines)
      .toHaveCount(0)
      .expect(Locator.inside(grid, Locator.text("No matches")))
      .toExist();
  }),
);

it.effect("takes nothing while it is out of use", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackTable, { ...props, disabled: true });
    s.expectMount(LineFocus());
    s.click(line("a1")).expectIgnored().keydown(line("a1"), "Enter").expectIgnored();
  }),
);

const timed = [
  { id: "a1", title: "Night Signal", seconds: 215.4, genre: "Deep House", picture: "blob:night" },
  { id: "b2", title: "afterglow", seconds: 3725, genre: "Techno" },
  { id: "c3", title: "Slipstream 10" },
];
const sleeves = Locator.attr("data-layout", "Cover");
const sleeveOn = (id: string) => Locator.inside(line(id), sleeves);

it.effect("prints how long a track runs, and shows no artwork unless told to", () =>
  Effect.gen(function* () {
    const plain = yield* HtmlScene.make(TrackTable, { ...props, rows: timed });
    plain.expectMount(LineFocus());
    plain
      .expect(Locator.inside(line("a1"), Locator.text("3:35")))
      .toExist()
      .expect(Locator.inside(line("b2"), Locator.text("1:02:05")))
      .toExist()
      .expect(sleeves)
      .toHaveCount(0);
  }),
);

it.layer(Layer.mergeAll(TestHost.layer(), TestImages.layer), { buildPerTest: true })(
  "a table told its lines have artwork",
  (it) => {
    it.effect("draws each line its genre's face, and its picture once that has loaded", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(TrackTable, { ...props, rows: timed, pictured: true });
        yield* play.expect(sleeves).toHaveCount(3);
        // A track with no picture has the face of its genre, and one with no genre a plain one.
        yield* play
          .expect(sleeveOn("b2"))
          .toHaveAttributes({ "data-face": "Genre", "data-family": "Techno" });
        yield* play
          .expect(sleeveOn("c3"))
          .toHaveAttributes({ "data-face": "Genre", "data-family": "Unknown" });
        // A picture still to load leaves the genre showing, so no line is ever empty.
        yield* play
          .expect(sleeveOn("a1"))
          .toHaveAttributes({ "data-face": "Genre", "data-family": "House" });
        yield* TestImages.load({ src: "blob:night" });
        yield* TestHost.settle;
        yield* play.expect(sleeveOn("a1")).toHaveAttribute("data-face", "Art");
        yield* play
          .expect(Locator.inside(line("a1"), Locator.attr("src", "blob:night")))
          .toHaveCount(1);
        yield* play.expect(sleeveOn("b2")).toHaveAttribute("data-face", "Genre");
      }),
    );

    it.effect("keeps a line's artwork from assistive technology, whose cells say it already", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(TrackTable, { ...props, rows: timed, pictured: true });
        yield* play
          .expect(Locator.inside(line("b2"), Locator.attr("data-part", "art")))
          .toHaveAttribute("aria-hidden", "true");
      }),
    );

    it.effect("shows the genre where a line's picture cannot be drawn", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(TrackTable, { ...props, rows: timed, pictured: true });
        yield* TestImages.fail({ src: "blob:night" });
        yield* TestHost.settle;
        yield* play
          .expect(sleeveOn("a1"))
          .toHaveAttributes({ "data-face": "Genre", "data-art": "Broke" });
      }),
    );
  },
);

it("prints a length as minutes and seconds, with hours past the first", () => {
  expect([0, 0.4, 9, 59.5, 60, 600, 3599, 3600, 36_061].map(trackTime)).toEqual([
    "0:00",
    "0:00",
    "0:09",
    "1:00",
    "1:00",
    "10:00",
    "59:59",
    "1:00:00",
    "10:01:01",
  ]);
  expect(trackTime(-3)).toBe("0:00");
});

it("orders by length as a number, not as it is printed", () => {
  const timed = [
    { id: "a", title: "A", seconds: 600 },
    { id: "b", title: "B", seconds: 95 },
    { id: "c", title: "C" },
    { id: "d", title: "D", seconds: 3600 },
  ];
  expect(ids(sortedTracks(timed, { column: "Time", descending: false }))).toEqual([
    "b",
    "a",
    "d",
    "c",
  ]);
  expect(ids(sortedTracks(timed, { column: "Time", descending: true }))).toEqual([
    "d",
    "a",
    "b",
    "c",
  ]);
});

it("orders by words without regard to case, and by numbers as numbers", () => {
  expect(ids(sortedTracks(rows, { column: "Title", descending: false }))).toEqual([
    "b2",
    "a1",
    "d4",
    "c3",
  ]);
  expect(ids(sortedTracks(rows, { column: "Year", descending: false }))).toEqual([
    "c3",
    "a1",
    "b2",
    "d4",
  ]);
});

it("keeps tracks that say nothing in a column last, whichever way it runs", () => {
  // Two tracks name no year, and stand after those that do, in the order they came in.
  expect(ids(sortedTracks(rows, { column: "Year", descending: true }))).toEqual([
    "a1",
    "c3",
    "b2",
    "d4",
  ]);
  // Tracks level in a column keep the order they came in.
  expect(ids(sortedTracks(rows, { column: "Artist", descending: false }))).toEqual([
    "b2",
    "a1",
    "d4",
    "c3",
  ]);
  expect(sortedTracks(rows, undefined)).toBe(rows);
});

it("orders upward by a new column, and the other way by the one it stands in", () => {
  const up = sortedBy(undefined, "Title");
  expect(up).toEqual({ column: "Title", descending: false });
  expect(sortedBy(up, "Title")).toEqual({ column: "Title", descending: true });
  expect(sortedBy(sortedBy(up, "Title"), "Title")).toEqual(up);
  expect(sortedBy(sortedBy(up, "Title"), "Year")).toEqual({ column: "Year", descending: false });
});
