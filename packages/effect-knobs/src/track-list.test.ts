import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";

import { TrackList, TrackListEvent } from "./track-list.ts";

const rows = [
  { id: "a1", title: "Night Signal", detail: "Kites · Low Orbit" },
  { id: "b2", title: "Slipstream" },
];
const props = { label: "Search results", rows, empty: "No matches" };
const list = HtmlLocator.role("list", { name: "Search results" });
const night = HtmlLocator.role("button", { name: "Night Signal · Kites · Low Orbit" });
const slip = HtmlLocator.role("button", { name: "Slipstream" });

it.effect("lists each track as a key, and reports the one pressed by its id", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackList, props);
    s.expect(list)
      .toExist()
      .expect(HtmlLocator.role("button"))
      .toHaveCount(2)
      .click(night)
      .emitted(TrackListEvent.Chosen({ id: "a1" }))
      .click(slip)
      .emitted(TrackListEvent.Chosen({ id: "b2" }));
  }),
);

it.effect("shows each track's title, and its detail on a second line", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackList, props);
    s.expect(Locator.inside(night, Locator.text("Night Signal")))
      .toExist()
      .expect(Locator.inside(night, Locator.text("Kites · Low Orbit")))
      .toExist()
      // The whole of a line that may be cut short is in its title.
      .expect(night)
      .toHaveAttribute("title", "Night Signal · Kites · Low Orbit");
  }),
);

it.effect("marks the current track, and only that one", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackList, { ...props, current: "b2" });
    s.expect(slip)
      .toHaveAttribute("aria-current", "true")
      .expect(night)
      .toHaveAttribute("aria-current", false);
  }),
);

it.effect("says what it was given to say while it lists nothing", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackList, { ...props, rows: [] });
    s.expect(HtmlLocator.role("button"))
      .toHaveCount(0)
      .expect(Locator.inside(list, Locator.text("No matches")))
      .toExist()
      // A new search's results take the note's place.
      .props(props)
      .expect(HtmlLocator.role("button"))
      .toHaveCount(2);
  }),
);

it.effect("takes no press while out of use", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TrackList, { ...props, disabled: true });
    s.expect(night).toBeDisabled().expect(slip).toBeDisabled();
  }),
);
