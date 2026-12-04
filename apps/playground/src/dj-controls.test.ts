// @vitest-environment happy-dom
import { BrowserHost } from "effect/ui/html";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { Effect, identity } from "effect";
import { DjControls, initialDjDesk, type DjAction } from "./dj-controls";

// happy-dom lacks CSS cascade layers. Keep the actual controls and input subscriptions;
// Playwright exercises their production styles in Chromium.
vi.mock("@pleat/ui", () => ({ css: () => identity }));

it.effect(
  "routes B's play and headphone controls independently of A and keeps the audience surface mounted",
  () =>
    Effect.gen(function* () {
      const page = document.createElement("div");
      const actions: DjAction[] = [];
      const props = {
        ...initialDjDesk,
        canCueOutput: true,
        B: { ...initialDjDesk.B, track: "live-set.mp3", duration: 200, bpm: 127 },
      };
      const root = yield* BrowserHost.mountEffect(DjControls, props, page, {
        onEmit: (event) => {
          actions.push(event);
        },
      });
      const button = (label: string) =>
        page.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
      const canvas = document.createElement("canvas");
      page.querySelector("#dj-program-slot")!.append(canvas);
      expect(button("Play deck A").disabled).toBe(true);
      expect(button("Headphone cue deck B").disabled).toBe(true);
      const nudge = button("Nudge deck B faster");
      nudge.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
      nudge.dispatchEvent(new Event("blur"));
      nudge.dispatchEvent(
        new PointerEvent("pointerdown", { button: 0, pointerId: 1, bubbles: true }),
      );
      nudge.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true }));
      expect(actions.splice(0)).toEqual([
        { _tag: "Nudge", side: "B", bend: 0.02 },
        { _tag: "Nudge", side: "B", bend: 0 },
        { _tag: "Nudge", side: "B", bend: 0.02 },
        { _tag: "Nudge", side: "B", bend: 0 },
      ]);
      button("Match deck B BPM to deck A").click();
      expect(actions.splice(0)).toEqual([{ _tag: "MatchBpm", side: "B" }]);
      button("Play deck B").click();
      button("Enable headphone output").click();
      expect(actions).toEqual([{ _tag: "Play", side: "B" }, { _tag: "Headphones" }]);
      root.setProps({ ...props, cueOutput: true, masterLeft: 0.5, masterRight: 0 });
      yield* Effect.promise(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
      expect(page.querySelector("#dj-program-slot > canvas")).toBe(canvas);
      expect(page.querySelector('[aria-label="Master left"]')?.getAttribute("aria-valuetext")).toBe(
        "-6.0 dB",
      );
      expect(
        page.querySelector('[aria-label="Master right"]')?.getAttribute("aria-valuetext"),
      ).toBe("silent");
      const cueMix = page.querySelector<HTMLElement>('[aria-label="Cue / master"]')!;
      cueMix.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      expect(actions.at(-1)).toEqual({ _tag: "CueMix", value: 1 });
      button("Headphone cue deck B").click();
      expect(actions.at(-1)).toEqual({ _tag: "Pfl", side: "B" });
    }),
);

it.effect("delivers an actual selected file to the indicated deck and picker", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const actions: DjAction[] = [];
    yield* BrowserHost.mountEffect(DjControls, initialDjDesk, page, {
      onEmit: (event) => {
        actions.push(event);
      },
    });
    const picker = page.querySelector<HTMLInputElement>(
      'input[aria-label="Load preset for deck B"]',
    )!;
    const file = new File(["[preset00]"], "fixture.milk");
    const transfer = new DataTransfer();
    transfer.items.add(file);
    picker.files = transfer.files;
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    expect(actions).toEqual([{ _tag: "Preset", side: "B", files: [file] }]);
  }),
);

it.effect("dresses both jog wheels from the platter choice without telling the session", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const actions: DjAction[] = [];
    yield* BrowserHost.mountEffect(
      DjControls,
      { ...initialDjDesk, A: { ...initialDjDesk.A, track: "a.mp3", duration: 90, position: 9 } },
      page,
      { onEmit: (event) => void actions.push(event) },
    );
    const painted = Effect.promise(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    const wheels = () =>
      [...page.querySelectorAll<HTMLElement>('[aria-roledescription="jog wheel"]')].map(
        (wheel) => wheel.dataset.ring + " " + wheel.dataset.surface,
      );
    expect(page.querySelector<HTMLElement>(".dj-desk")!.dataset.platter).toBe("Classic");
    expect(wheels()).toEqual(["Segment Machined", "Segment Machined"]);
    const choice = page.querySelector<HTMLSelectElement>('select[aria-label="Platter style"]')!;
    expect([...choice.options].map((option) => option.value)).toEqual([
      "Classic",
      "Needle",
      "Halo",
      "Turntable",
    ]);
    for (const [platter, look] of [
      ["Needle", "Needle Machined"],
      ["Halo", "Halo Machined"],
      ["Turntable", "Halo Turntable"],
    ] as const) {
      choice.value = platter;
      choice.dispatchEvent(new Event("change", { bubbles: true }));
      yield* painted;
      expect(page.querySelector<HTMLElement>(".dj-desk")!.dataset.platter).toBe(platter);
      expect(wheels()).toEqual([look, look]);
    }
    // The turntable's readout shows the deck's position.
    expect(page.querySelector('[aria-label="Deck A jog"]')!.textContent).toBe("00:09.0");
    expect(actions).toEqual([]);
  }),
);
