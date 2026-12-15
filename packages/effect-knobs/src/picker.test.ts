import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";

import { Picker, PickerEvent } from "./picker.ts";

const props = {
  label: "Genre",
  legend: "GENRE",
  value: "",
  options: [
    { value: "", text: "All" },
    { value: "Techno", text: "Techno (12)" },
    { value: "Ambient", text: "Ambient (3)" },
  ],
};
const window = HtmlLocator.label("Genre");

it.effect("lists each choice as it is shown, with the one made chosen", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Picker, props);
    s.expect(window)
      .toHaveAccessibleName("Genre")
      .expect(HtmlLocator.role("option"))
      .toHaveCount(3)
      .expect(HtmlLocator.role("option", { name: "Techno (12)" }))
      .toHaveAttribute("value", "Techno")
      .expect(Locator.text("GENRE"))
      .toHaveAttribute("aria-hidden", "true");
  }),
);

it.effect("reports the value of the choice made, and shows the one passed back", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Picker, props);
    s.fire(window, "change", { value: "Ambient" })
      .emitted(PickerEvent.Picked({ value: "Ambient" }))
      // The caller keeps the choice and passes it back.
      .props({ ...props, value: "Ambient" })
      .expect(window)
      .toHaveValue("Ambient");
  }),
);

it.effect("takes nothing while it is out of use", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Picker, { ...props, disabled: true });
    s.expect(window).toHaveAttribute("disabled", "");
  }),
);
