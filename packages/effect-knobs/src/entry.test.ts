import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";

import { Entry, EntryEvent } from "./entry.ts";

const props = { label: "Library address", legend: "ADDRESS", value: "", kind: "Address" as const };
const field = HtmlLocator.label("Library address");

it.effect("reports what is typed, and Enter to act on it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Entry, props);
    s.type(field, "http://music.local")
      .emitted(EntryEvent.Changed({ value: "http://music.local" }))
      // The caller keeps what is typed and passes it back.
      .props({ ...props, value: "http://music.local" })
      .expect(field)
      .toHaveValue("http://music.local")
      .keydown(field, "Enter")
      .emitted(EntryEvent.Submitted({ value: "http://music.local" }))
      // Any other key only types.
      .keydown(field, "a")
      .expectIgnored();
  }),
);

it.effect("brings the input, the keyboard and the browser's help that suit each kind", () =>
  Effect.gen(function* () {
    const address = yield* HtmlScene.make(Entry, props);
    address.expect(field).toHaveAttributes({ type: "url", autocomplete: "url" });
    const secret = yield* HtmlScene.make(Entry, {
      label: "Password",
      legend: "PASSWORD",
      value: "",
      kind: "Secret",
    });
    secret
      .expect(HtmlLocator.label("Password"))
      .toHaveAttributes({ type: "password", autocomplete: "current-password" });
    const search = yield* HtmlScene.make(Entry, {
      label: "Search the library",
      legend: "SEARCH",
      value: "",
      kind: "Search",
    });
    search.expect(HtmlLocator.label("Search the library")).toHaveAttribute("type", "search");
    const words = yield* HtmlScene.make(Entry, { label: "Name", legend: "NAME", value: "" });
    words.expect(HtmlLocator.label("Name")).toHaveAttribute("type", "text");
  }),
);

it.effect("is named for assistive technology, and shows a hint while empty", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Entry, { ...props, placeholder: "http://music.local:4533" });
    s.expect(field)
      .toHaveAccessibleName("Library address")
      .expect(field)
      .toHaveAttribute("placeholder", "http://music.local:4533")
      .expect(Locator.text("ADDRESS"))
      .toHaveAttribute("aria-hidden", "true");
  }),
);

it.effect("takes nothing while out of use", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Entry, { ...props, disabled: true });
    s.expect(field).toBeDisabled();
  }),
);
