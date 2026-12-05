import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";

import { Slot, SlotEvent, SlotStatus } from "./slot.ts";

const track = new File(["ID3"], "night signal.mp3", { type: "audio/mpeg" });
const other = new File(["ID3"], "slipstream.mp3", { type: "audio/mpeg" });
const props = {
  label: "Load track for deck A",
  legend: "LOAD TRACK",
  media: "Disc" as const,
  accept: [".mp3", "audio/mpeg"],
  status: SlotStatus.Empty(),
};
const picker = HtmlLocator.label("Load track for deck A");
const slot = Locator.tag("label");
const readout = Locator.inside(slot, Locator.attr("data-part", "readout"));

it.effect("takes a file chosen in its picker, and nothing when the picker is dismissed", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Slot, props);
    s.expect(picker)
      .toHaveAttributes({ type: "file", accept: ".mp3,audio/mpeg" })
      .change(picker, { files: [track] })
      .emitted(SlotEvent.Chosen({ files: [track] }))
      .change(picker, { files: [] });
  }),
);

it.effect("lights its mouth while files are held over it, and takes them when dropped", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Slot, props);
    s.expect(slot)
      .toHaveAttribute("data-over", false)
      .fire(slot, "dragenter", {})
      .expect(slot)
      .toHaveAttribute("data-over", "")
      .fire(slot, "dragleave", {})
      .expect(slot)
      .toHaveAttribute("data-over", false)
      .fire(slot, "dragenter", {})
      .drop(slot, { files: [track, other] })
      // Like a picker's choice, a drop is the caller's to check: it gets every file.
      .emitted(SlotEvent.Chosen({ files: [track, other] }))
      .expect(slot)
      .toHaveAttribute("data-over", false);
  }),
);

it.effect("shows and says what it holds, and how far it has got reading it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Slot, props);
    s.expect(slot)
      .toHaveAttribute("data-state", "Empty")
      .expect(readout)
      .toHaveText("LOAD TRACK")
      .expect(picker)
      .toHaveAttribute("aria-description", "Empty")
      .props({ ...props, status: SlotStatus.Reading({ step: "decoding" }) })
      .expect(slot)
      .toHaveAttribute("data-state", "Reading")
      .expect(readout)
      .toHaveText("decoding")
      .expect(picker)
      .toHaveAttribute("aria-description", "Reading: decoding")
      .props({ ...props, status: SlotStatus.Loaded({ name: "Night Signal" }) })
      .expect(slot)
      .toHaveAttributes({ "data-state": "Loaded", title: "Night Signal" })
      .expect(readout)
      .toHaveText("Night Signal")
      .expect(picker)
      .toHaveAttribute("aria-description", "Holds Night Signal")
      .props({ ...props, status: SlotStatus.Failed({ reason: "Unable to decode audio" }) })
      .expect(slot)
      .toHaveAttributes({ "data-state": "Failed", title: "Unable to decode audio" })
      .expect(readout)
      .toHaveText("ERROR")
      .expect(picker)
      .toHaveAttribute("aria-description", "Failed: Unable to decode audio");
  }),
);

it.effect("takes nothing while out of use, though a drop still lands on it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Slot, { ...props, disabled: true });
    s.expect(picker)
      .toBeDisabled()
      .expect(slot)
      .toHaveAttribute("data-disabled", "")
      .fire(slot, "dragenter", {})
      .expect(slot)
      .toHaveAttribute("data-over", false)
      // The drop is still caught, so the browser does not open the file in place of the page.
      .drop(slot, { files: [track] })
      .props(props)
      .expect(picker)
      .toBeDisabled(false)
      .drop(slot, { files: [track] })
      .emitted(SlotEvent.Chosen({ files: [track] }));
  }),
);

it.effect("a cartridge port prints what it holds on the cartridge's label", () =>
  Effect.gen(function* () {
    const cartridge = {
      ...props,
      label: "Load preset for deck B",
      legend: "LOAD",
      media: "Cartridge" as const,
      accept: [".milk"],
    };
    const inPort = Locator.inside(slot, Locator.attr("data-part", "cartridge"));
    const s = yield* HtmlScene.make(Slot, cartridge);
    s.expect(slot)
      .toHaveAttribute("data-media", "Cartridge")
      .expect(inPort)
      .toBeAbsent()
      // One going in carries its name on its label already, when the caller knows it.
      .props({ ...cartridge, status: SlotStatus.Reading({ step: "compiling", name: "Afterglow" }) })
      .expect(slot)
      .toHaveAttributes({ "data-state": "Reading", title: "Afterglow" })
      .expect(inPort)
      .toHaveText("Afterglow")
      .expect(HtmlLocator.label("Load preset for deck B"))
      .toHaveAttribute("aria-description", "Reading Afterglow: compiling")
      .props({ ...cartridge, status: SlotStatus.Reading({ step: "compiling" }) })
      .expect(inPort)
      .toHaveText("")
      .props({ ...cartridge, status: SlotStatus.Loaded({ name: "Afterglow" }) })
      .expect(inPort)
      .toHaveText("Afterglow");
    const disc = yield* HtmlScene.make(Slot, props);
    disc.expect(slot).toHaveAttribute("data-media", "Disc");
  }),
);

it.effect("a refused file leaves what the slot still holds in place, and says why", () =>
  Effect.gen(function* () {
    const reason = "notes.txt: Choose a .milk preset";
    const cartridge = {
      ...props,
      label: "Load preset for deck B",
      legend: "LOAD",
      media: "Cartridge" as const,
      accept: [".milk"],
      status: SlotStatus.Failed({ reason, held: "Afterglow" }),
    };
    const inPort = Locator.inside(slot, Locator.attr("data-part", "cartridge"));
    const port = yield* HtmlScene.make(Slot, cartridge);
    port
      .expect(slot)
      .toHaveAttributes({ "data-state": "Failed", title: reason })
      // The cartridge it still plays stays in the port, under the red lamp.
      .expect(inPort)
      .toHaveText("Afterglow")
      .expect(HtmlLocator.label("Load preset for deck B"))
      .toHaveAttribute("aria-description", "Failed: " + reason + ". Still holds Afterglow")
      // With nothing left in it, the port shows the error on its readout.
      .props({ ...cartridge, status: SlotStatus.Failed({ reason }) })
      .expect(inPort)
      .toBeAbsent()
      .expect(readout)
      .toHaveText("ERROR");
    const edge = Locator.inside(slot, Locator.attr("data-part", "edge"));
    const disc = yield* HtmlScene.make(Slot, {
      ...props,
      status: SlotStatus.Failed({ reason: "Unable to decode audio", held: "Night Signal" }),
    });
    disc
      .expect(readout)
      .toHaveText("ERROR")
      // The disc it still plays shows its edge in the mouth.
      .expect(edge)
      .toHaveAttribute("data-held", "")
      .expect(picker)
      .toHaveAttribute(
        "aria-description",
        "Failed: Unable to decode audio. Still holds Night Signal",
      )
      .props({ ...props, status: SlotStatus.Failed({ reason: "Unable to decode audio" }) })
      .expect(edge)
      .toHaveAttribute("data-held", false);
  }),
);
