// @vitest-environment happy-dom
import { BrowserHost } from "effect/ui/html";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { Effect, identity } from "effect";
import { cueMarks, DjControls, initialDjDesk, type DjAction } from "./dj-controls";
import { keptIn, refusing, storage } from "./test-storage";

// happy-dom lacks CSS cascade layers. Keep the actual controls and input subscriptions;
// Playwright exercises their production styles in Chromium.
vi.mock("@pleat/ui", () => ({ css: () => identity }));

const painted = Effect.promise(
  () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
);

// A finger's press and lift on a library button: the desk acts as it goes down.
const tap = (target: Element) => {
  target.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 2, bubbles: true }));
  target.dispatchEvent(new PointerEvent("pointerup", { button: 0, pointerId: 2, bubbles: true }));
};
// A press on one of a library switch's printed names, which goes straight to it.
const pick = (page: Element, label: string, option: string) =>
  tap(
    [...page.querySelectorAll(`[role="slider"][aria-label="${label}"] span`)].find(
      (name) => name.textContent === option,
    )!,
  );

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
      // A press that reaches a disabled button anyway asks for nothing.
      tap(button("Play deck A"));
      tap(button("Clear a hot cue on deck A"));
      expect(actions).toEqual([]);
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
      tap(button("Match deck B BPM to deck A"));
      expect(actions.splice(0)).toEqual([{ _tag: "MatchBpm", side: "B" }]);
      tap(button("Play deck B"));
      tap(button("Enable headphone output"));
      expect(actions).toEqual([{ _tag: "Play", side: "B" }, { _tag: "Headphones" }]);
      root.setProps({
        ...props,
        cueOutput: true,
        masterLeft: 0.5,
        masterRight: 0,
        channelA: 0.5,
      });
      yield* Effect.promise(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
      expect(page.querySelector("#dj-program-slot > canvas")).toBe(canvas);
      // The screen's glass is laid beside the picture, not in its slot, and is lit.
      const glass = page.querySelector(".dj-program > .dj-glass > [data-pane]");
      expect(glass?.getAttribute("data-lit")).toBe("");
      expect(glass?.getAttribute("aria-hidden")).toBe("true");
      expect(page.querySelector('[aria-label="Master left"]')?.getAttribute("aria-valuetext")).toBe(
        "-6.0 dB",
      );
      expect(
        page.querySelector('[aria-label="Master right"]')?.getAttribute("aria-valuetext"),
      ).toBe("silent");
      // The wide desk has a meter beside each channel's fader, and prints the master's scale.
      expect(
        page.querySelector('[aria-label="Deck A level meter"]')?.getAttribute("aria-valuetext"),
      ).toBe("-6.0 dB");
      expect(
        page.querySelector('[aria-label="Deck B level meter"]')?.getAttribute("aria-valuetext"),
      ).toBe("silent");
      expect(page.querySelector(".dj-master [data-meter-scale]")?.textContent).toBe("40302010630");
      // Its faders print their scales: a level in decibels below full, the tempo's range.
      const figures = (label: string) =>
        [...page.querySelectorAll(`[aria-label="${label}"] [data-fader-figure]`)].map(
          (each) => each.textContent,
        );
      expect(figures("Deck A level")).toEqual(["0", "6", "12", "20", "∞"]);
      expect(figures("Deck B tempo")).toEqual(["+8", "+4", "0", "−4", "−8"]);
      // A desk whose unit is too small to read them prints none.
      root.setProps({ ...props, unit: 6 });
      yield* Effect.promise(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
      expect(figures("Deck A level")).toEqual([]);
      root.setProps({ ...props, cueOutput: true });
      yield* Effect.promise(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
      const cueMix = page.querySelector<HTMLElement>('[aria-label="Cue / master"]')!;
      cueMix.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      expect(actions.at(-1)).toEqual({ _tag: "CueMix", value: 1 });
      tap(button("Headphone cue deck B"));
      expect(actions.at(-1)).toEqual({ _tag: "Pfl", side: "B" });
      expect(button("Disable headphone output").getAttribute("data-lit")).toBe("");
    }).pipe(Effect.provide(keptIn(storage()))),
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
  }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect("shows each deck's track load in its disc slot, and its preset on a cartridge", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const actions: DjAction[] = [];
    const props = {
      ...initialDjDesk,
      A: {
        ...initialDjDesk.A,
        load: { _tag: "Loading", name: "night signal.mp3", stage: "decoding" } as const,
        preset: "Afterglow.milk",
      },
      // B still plays what it held before the track that failed.
      B: {
        ...initialDjDesk.B,
        track: "live-set.mp3",
        load: { _tag: "Failed", name: "bad.mp3", reason: "Unable to decode" } as const,
      },
    };
    const root = yield* BrowserHost.mountEffect(DjControls, props, page, {
      onEmit: (event) => void actions.push(event),
    });
    const slot = (label: string) =>
      page.querySelector(`input[aria-label="${label}"]`)!.closest("label")!;
    const readout = (label: string) =>
      slot(label).querySelector('[data-part="readout"]')?.textContent;
    expect(slot("Load track for deck A").dataset.state).toBe("Reading");
    expect(readout("Load track for deck A")).toBe("decoding");
    expect(slot("Load track for deck B").dataset.state).toBe("Failed");
    expect(slot("Load track for deck B").title).toBe("bad.mp3: Unable to decode");
    // The disc B still plays stays in its slot, by its title.
    const edge = (label: string) => slot(label).querySelector('[data-part="edge"]')!;
    expect(edge("Load track for deck B").hasAttribute("data-held")).toBe(true);
    expect(
      page
        .querySelector('input[aria-label="Load track for deck B"]')!
        .getAttribute("aria-description"),
    ).toBe("Failed: bad.mp3: Unable to decode. Still holds live-set");
    expect(slot("Load preset for deck A").dataset.state).toBe("Loaded");
    expect(slot("Load preset for deck A").title).toBe("Afterglow.milk");
    expect(slot("Load preset for deck B").dataset.state).toBe("Empty");
    expect(readout("Load preset for deck B")).toBe("LOAD");
    // A preset that takes a while to go in seats a cartridge in deck A's port.
    root.setProps({
      ...props,
      A: {
        ...props.A,
        presetLoad: { _tag: "Loading", name: "Nightfall.milk", step: "compiling" },
      },
    });
    yield* painted;
    expect(slot("Load preset for deck A").dataset.state).toBe("Reading");
    // The cartridge going in carries its own name, not the one it replaces.
    expect(
      slot("Load preset for deck A").querySelector('[data-part="cartridge"]')?.textContent,
    ).toBe("Nightfall.milk");
    expect(
      page
        .querySelector('input[aria-label="Load preset for deck A"]')!
        .getAttribute("aria-description"),
    ).toBe("Reading Nightfall.milk: compiling");
    expect(slot("Load preset for deck B").dataset.state).toBe("Empty");
    // A refused preset lights deck A's port red, over the preset it still plays.
    root.setProps({
      ...props,
      A: {
        ...props.A,
        presetLoad: { _tag: "Failed", reason: "notes.txt: Choose a .milk preset" },
      },
    });
    yield* painted;
    expect(slot("Load preset for deck A").dataset.state).toBe("Failed");
    expect(slot("Load preset for deck A").title).toBe("notes.txt: Choose a .milk preset");
    expect(
      slot("Load preset for deck A").querySelector('[data-part="cartridge"]')?.textContent,
    ).toBe("Afterglow.milk");
    expect(slot("Load preset for deck B").dataset.state).toBe("Empty");
    // Once the load is done the slot shows the track by its title, not its file name.
    root.setProps({
      ...props,
      A: {
        ...props.A,
        track: "night signal.mp3",
        load: { _tag: "Ready", name: "night signal.mp3" },
      },
    });
    yield* painted;
    expect(slot("Load track for deck A").dataset.state).toBe("Loaded");
    expect(readout("Load track for deck A")).toBe("night signal");
    // A deck that held nothing has nothing to keep when its first track fails.
    root.setProps({
      ...props,
      A: { ...props.A, load: { _tag: "Failed", name: "bad.mp3", reason: "Unable to decode" } },
    });
    yield* painted;
    expect(slot("Load track for deck A").dataset.state).toBe("Failed");
    expect(edge("Load track for deck A").hasAttribute("data-held")).toBe(false);
    expect(readout("Load track for deck A")).toBe("ERROR");
    const picker = page.querySelector<HTMLInputElement>(
      'input[aria-label="Load track for deck A"]',
    )!;
    const file = new File(["ID3"], "next.mp3", { type: "audio/mpeg" });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    picker.files = transfer.files;
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    expect(actions).toEqual([{ _tag: "Audio", side: "A", files: [file] }]);
  }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect("lights each deck's beat of the bar, and counts down what is left of it", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    // A beat every half second from the track's start: 20 seconds in is beat 1 of a bar,
    // and 21.2 seconds in is the third beat of one.
    const beatSpans = [{ from: 0, bpm: 120, beat: 0 }];
    const loaded = { track: "a.mp3", duration: 90, bpm: 120, beatSpans };
    yield* BrowserHost.mountEffect(
      DjControls,
      {
        ...initialDjDesk,
        A: {
          ...initialDjDesk.A,
          ...loaded,
          position: 21.2,
          playing: true,
          cues: [12, ...initialDjDesk.A.cues.slice(1)],
        },
        B: { ...initialDjDesk.B, ...loaded, position: 20, downbeat: 0.5 },
      },
      page,
      { onEmit: () => undefined },
    );
    const lit = (side: string) =>
      [...page.querySelectorAll(`.dj-beats[data-side="${side}"] [data-lamp]`)].map((lamp) =>
        lamp.hasAttribute("data-lit"),
      );
    expect(lit("A")).toEqual([false, false, true, false]);
    expect(page.querySelector('.dj-beats[data-side="A"]')!.getAttribute("aria-label")).toBe(
      "Deck A beat 3 of 4",
    );
    // Bar 1 set a beat later moves every bar with it: 20 seconds in is then its last beat.
    expect(lit("B")).toEqual([false, false, false, true]);
    expect(
      [...page.querySelectorAll(".dj-remain")].map((remaining) => remaining.textContent),
    ).toEqual(["−01:08", "−01:10"]);
    // A hot cue's pad is marked as set, for its number to be printed dark on the light.
    expect(page.querySelectorAll(".dj-pad[data-set]")).toHaveLength(1);
    expect(page.querySelector(".dj-pad[data-set]")!.textContent).toBe("1");
  }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect(
  "carries the beat lamps on the mixer of a wide desk, and on each deck of a narrower one",
  () =>
    Effect.gen(function* () {
      const beatSpans = [{ from: 0, bpm: 120, beat: 0 }];
      const deck = { track: "a.mp3", duration: 90, bpm: 120, beatSpans, position: 20.6 };
      const desk = { ...initialDjDesk, A: { ...initialDjDesk.A, ...deck } };
      const where = (page: HTMLElement, within: string) =>
        [...page.querySelectorAll(`${within} .dj-beats`)].map((row) =>
          row.getAttribute("aria-label"),
        );
      const both = ["Deck A beat 2 of 4", "Deck B beat, none"];
      const wide = document.createElement("div");
      yield* BrowserHost.mountEffect(DjControls, desk, wide, { onEmit: () => undefined });
      expect(where(wide, ".dj-mixer")).toEqual(both);
      expect(where(wide, ".dj-clock")).toEqual([]);
      // Each is drawn once, wherever it is: a hidden second copy would be named twice.
      for (const [layout, place] of [
        ["Tall", ".dj-clock"],
        ["Square", ".dj-clock"],
        // The low desk's waveform is too narrow for them: they are in each deck's heading.
        ["Low", ".dj-summary > .dj-heading"],
      ] as const) {
        const narrow = document.createElement("div");
        yield* BrowserHost.mountEffect(DjControls, { ...desk, layout }, narrow, {
          onEmit: () => undefined,
        });
        expect(where(narrow, place)).toEqual(both);
        expect(narrow.querySelectorAll(".dj-beats")).toHaveLength(2);
      }
    }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect("stands each filter knob at the foot of its channel's strip on the low desk", () =>
  Effect.gen(function* () {
    const knobs = (page: HTMLElement, within: string) =>
      [...page.querySelectorAll(`${within} [aria-label$=" filter"]`)].map((knob) =>
        knob.getAttribute("aria-label"),
      );
    // Elsewhere the two knobs stand either side of the switch that says what they add.
    const wide = document.createElement("div");
    yield* BrowserHost.mountEffect(DjControls, initialDjDesk, wide, { onEmit: () => undefined });
    expect(knobs(wide, ".dj-dial-row:last-child")).toEqual(["Deck A filter", "Deck B filter"]);
    expect(knobs(wide, ".dj-level")).toEqual([]);
    // The low desk's mixer is too narrow for that: the switch has the row to itself.
    const low = document.createElement("div");
    yield* BrowserHost.mountEffect(DjControls, { ...initialDjDesk, layout: "Low" }, low, {
      onEmit: () => undefined,
    });
    expect(knobs(low, ".dj-dial-row:last-child")).toEqual([]);
    expect(knobs(low, '.dj-level[data-side="A"]')).toEqual(["Deck A filter"]);
    expect(knobs(low, '.dj-level[data-side="B"]')).toEqual(["Deck B filter"]);
    expect(
      low.querySelector('.dj-dial-row:last-child [aria-label="Filter knob effect"]'),
    ).not.toBeNull();
    // Each knob is drawn once.
    expect(knobs(low, ".dj-mixer")).toHaveLength(2);
  }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect("marks each set hot cue on its deck's waveform, and no pad that is empty", () =>
  Effect.gen(function* () {
    const marks = (page: HTMLElement, side: string) =>
      page.querySelectorAll(`[aria-label="Deck ${side} position"] [data-part="mark"]`).length;
    const page = document.createElement("div");
    yield* BrowserHost.mountEffect(
      DjControls,
      {
        ...initialDjDesk,
        A: {
          ...initialDjDesk.A,
          duration: 200,
          cues: [50, null, 100, null, null, null, null, 200],
        },
      },
      page,
      { onEmit: () => undefined },
    );
    expect(marks(page, "A")).toBe(3);
    // A deck with no cue set has no mark.
    expect(marks(page, "B")).toBe(0);
  }).pipe(Effect.provide(keptIn(storage()))),
);

it("places each cue where it lies in the track, in its pad's colour, and none with no track", () => {
  // The first pad's cue a quarter of the way in, the third's half way, the eighth's at the end.
  expect(cueMarks([50, null, 100, null, null, null, null, 200], 200)).toEqual([
    { at: 0.25, color: "#ff6265" },
    { at: 0.5, color: "#f4cc56" },
    { at: 1, color: "#dd94be" },
  ]);
  expect(cueMarks([], 180)).toEqual([]);
  // A deck with no track has no length for a cue to lie in.
  expect(cueMarks([10, null, 20], 0)).toEqual([]);
});

it.effect("has no beat lamp lit on an empty deck", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    yield* BrowserHost.mountEffect(DjControls, initialDjDesk, page, { onEmit: () => undefined });
    expect(page.querySelectorAll(".dj-beats [data-lamp][data-lit]")).toHaveLength(0);
    expect(page.querySelector('.dj-beats[data-side="B"]')!.getAttribute("aria-label")).toBe(
      "Deck B beat, none",
    );
  }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect("dresses both jog wheels from the platter choice without telling the session", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const actions: DjAction[] = [];
    yield* BrowserHost.mountEffect(
      DjControls,
      {
        ...initialDjDesk,
        A: { ...initialDjDesk.A, track: "a.mp3", duration: 90, position: 9, playing: true },
      },
      page,
      { onEmit: (event) => void actions.push(event) },
    );
    const jogs = () => [
      ...page.querySelectorAll<HTMLElement>('[aria-roledescription="jog wheel"]'),
    ];
    const wheels = () => jogs().map((wheel) => wheel.dataset.ring + " " + wheel.dataset.surface);
    // Where each wheel's tonearm is: on the record while its deck has a track, its lamp lit
    // while the deck plays, and parked beside an empty deck.
    const arms = () =>
      jogs().map((wheel) => {
        const arm = wheel.querySelector('[data-part="arm"]');
        if (arm === null) return "no arm";
        return (
          (arm.hasAttribute("data-parked") ? "parked" : "on record") +
          (arm.hasAttribute("data-lamp") ? ", lit" : "")
        );
      });
    expect(page.querySelector<HTMLElement>(".dj-desk")!.dataset.platter).toBe("Classic");
    expect(wheels()).toEqual(["Segment Machined", "Segment Machined"]);
    expect(arms()).toEqual(["no arm", "no arm"]);
    // The library's slide switch, its positions printed beside it.
    const choice = page.querySelector<HTMLElement>('[role="slider"][aria-label="Platter style"]')!;
    expect(choice.getAttribute("aria-valuemax")).toBe("3");
    expect([...choice.querySelectorAll("span")].map((name) => name.textContent)).toEqual([
      "Classic",
      "Needle",
      "Halo",
      "Turntable",
    ]);
    for (const [platter, look, arm] of [
      ["Needle", "Needle Machined", ["on record, lit", "parked"]],
      ["Halo", "Halo Machined", ["no arm", "no arm"]],
      ["Turntable", "Halo Turntable", ["no arm", "no arm"]],
    ] as const) {
      pick(page, "Platter style", platter);
      yield* painted;
      expect(page.querySelector<HTMLElement>(".dj-desk")!.dataset.platter).toBe(platter);
      expect(choice.getAttribute("aria-valuetext")).toBe(platter);
      expect(wheels()).toEqual([look, look]);
      expect(arms()).toEqual(arm);
    }
    // The turntable's readout shows the deck's position.
    expect(page.querySelector('[aria-label="Deck A jog"]')!.textContent).toBe("00:09.0");
    expect(actions).toEqual([]);
  }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect("offers the colours in the filter's place and names the one on each turned knob", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const actions: DjAction[] = [];
    const root = yield* BrowserHost.mountEffect(DjControls, initialDjDesk, page, {
      onEmit: (event) => void actions.push(event),
    });
    // The library's slide switch, spoken as the colour it rests on.
    const choice = page.querySelector<HTMLElement>(
      '[role="slider"][aria-label="Filter knob effect"]',
    )!;
    expect(choice.getAttribute("aria-valuetext")).toBe("Filter");
    expect(choice.getAttribute("aria-valuemax")).toBe("2");
    // It sits in the filter row, between the two decks' knobs.
    expect(
      [...choice.closest(".dj-dial-row")!.querySelectorAll('[role="slider"]')].map((slider) =>
        slider.getAttribute("aria-label"),
      ),
    ).toEqual(["Deck A filter", "Filter knob effect", "Deck B filter"]);
    const press = (key: string) =>
      choice.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    press("ArrowUp");
    press("End");
    expect(actions.splice(0)).toEqual([
      { _tag: "Colour", colour: "Echo" },
      { _tag: "Colour", colour: "Gate" },
    ]);
    const said = (side: string) =>
      page
        .querySelector(`[role="slider"][aria-label="Deck ${side} filter"]`)!
        .getAttribute("aria-valuetext");
    for (const [colour, a, b] of [
      ["Filter", "Low pass 50%", "Off"],
      ["Echo", "Echo · low pass 50%", "Off"],
      ["Gate", "Gate · low pass 50%", "Gate · high pass 100%"],
    ] as const) {
      root.setProps({
        ...initialDjDesk,
        colour,
        A: { ...initialDjDesk.A, filter: -0.5 },
        B: { ...initialDjDesk.B, filter: colour === "Gate" ? 1 : 0 },
      });
      yield* painted;
      expect([said("A"), said("B")]).toEqual([a, b]);
      expect(choice.getAttribute("aria-valuetext")).toBe(colour);
    }
  }).pipe(Effect.provide(keptIn(storage()))),
);

it.effect("corrects a deck's beat count on a switch that only shows once there is a tempo", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const actions: DjAction[] = [];
    const props = { ...initialDjDesk, B: { ...initialDjDesk.B, track: "b.mp3", bpm: 127 } };
    const root = yield* BrowserHost.mountEffect(DjControls, props, page, {
      onEmit: (event) => void actions.push(event),
    });
    const count = (side: string) =>
      page.querySelector(`[role="slider"][aria-label="Beat count for deck ${side}"]`);
    expect(count("A")).toBeNull();
    expect(count("B")!.getAttribute("aria-valuetext")).toBe("1×");
    pick(page, "Beat count for deck B", "2×");
    pick(page, "Beat count for deck B", "½×");
    expect(actions).toEqual([
      { _tag: "BeatCount", side: "B", count: 2 },
      { _tag: "BeatCount", side: "B", count: 0.5 },
    ]);
    root.setProps({ ...props, B: { ...props.B, beatCount: 2 } });
    yield* painted;
    expect(count("B")!.getAttribute("aria-valuetext")).toBe("2×");
  }).pipe(Effect.provide(keptIn(storage()))),
);

// A desk mounted on `store`, and its platter choice.
const mountDesk = (store: Storage) =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    yield* BrowserHost.mountEffect(DjControls, initialDjDesk, page).pipe(
      Effect.provide(keptIn(store)),
    );
    yield* painted;
    const desk = () => page.querySelector<HTMLElement>(".dj-desk")!.dataset.platter;
    const note = () => page.querySelector(".dj-setup-panel")!.textContent;
    const choose = (platter: string) =>
      Effect.gen(function* () {
        pick(page, "Platter style", platter);
        yield* painted;
      });
    return { desk, note, choose };
  });

it.effect("keeps the platter choice for the next visit, and the last choice wins", () =>
  Effect.gen(function* () {
    const store = storage();
    const first = yield* mountDesk(store);
    expect(first.desk()).toBe("Classic");
    yield* first.choose("Halo");
    yield* first.choose("Turntable");
    expect(first.note()).not.toContain("This visit only");
    expect((yield* mountDesk(store)).desk()).toBe("Turntable");
    // Only the one key is used, so the page's other storage is left alone.
    expect(store.length).toBe(1);
  }),
);

it.effect("starts Classic when storage holds something else, or refuses", () =>
  Effect.gen(function* () {
    for (const junk of ["Gold", "not json", '{"platter":"Halo"}'])
      expect((yield* mountDesk(storage({ "mleko/dj/platter": junk }))).desk()).toBe("Classic");
    // Storage that refuses still lets the choice dress the desk, and says it will not last.
    const desk = yield* mountDesk(refusing);
    expect(desk.desk()).toBe("Classic");
    expect(desk.note()).not.toContain("This visit only");
    yield* desk.choose("Needle");
    expect(desk.desk()).toBe("Needle");
    expect(desk.note()).toContain("This visit only");
  }),
);

it.effect("keeps setup behind a key that says whether its panel is open", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    yield* BrowserHost.mountEffect(DjControls, initialDjDesk, page).pipe(
      Effect.provide(keptIn(storage())),
    );
    yield* painted;
    const key = page.querySelector<HTMLButtonElement>('button[aria-label="Desk setup"]')!;
    const panel = page.querySelector<HTMLElement>("#" + key.getAttribute("aria-controls")!)!;
    // The platter switch is set once and left, so it is out of the way until asked for.
    expect(panel.querySelector('[aria-label="Platter style"]')).not.toBeNull();
    expect(key.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hidden).toBe(true);
    tap(key);
    yield* painted;
    expect(key.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    tap(key);
    yield* painted;
    expect(panel.hidden).toBe(true);
    // Escape puts it away, and so does a press anywhere outside it.
    tap(key);
    yield* painted;
    expect(panel.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    yield* painted;
    expect(panel.hidden).toBe(true);
    // A pointer's press on the page, off the setup: heard on the document, taken by nothing.
    tap(key);
    yield* painted;
    document.body.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
    yield* painted;
    expect(panel.hidden).toBe(true);
    // A press from the keyboard has no place on the page, and leaves it open.
    tap(key);
    yield* painted;
    document.body.dispatchEvent(new MouseEvent("click", { detail: 0, bubbles: true }));
    yield* painted;
    expect(panel.hidden).toBe(false);
    tap(key);
    yield* painted;
    expect(panel.hidden).toBe(true);
    // A key that is not Escape leaves it open.
    tap(key);
    yield* painted;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    yield* painted;
    expect(panel.hidden).toBe(false);
  }),
);

it.effect("shows the headphone key dark, and says why, where there is only a stereo output", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const actions: DjAction[] = [];
    yield* BrowserHost.mountEffect(DjControls, initialDjDesk, page, {
      onEmit: (event) => {
        actions.push(event);
      },
    }).pipe(Effect.provide(keptIn(storage())));
    yield* painted;
    const key = page.querySelector<HTMLButtonElement>(
      'button[aria-label="Headphone output unavailable"]',
    )!;
    expect(key.disabled).toBe(true);
    expect(key.title).toContain("stereo output only");
    tap(key);
    expect(actions).toEqual([]);
    // The master's meters are the mixer's, beside its name.
    expect(page.querySelector('.dj-mixer [aria-label="Master left"]')).not.toBeNull();
  }),
);

it.effect("offers a match across half and double time, and none the tempo fader cannot make", () =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    const loaded = (bpm: number) => ({ track: "set.mp3", duration: 200, bpm });
    const props = (a: number, b: number) => ({
      ...initialDjDesk,
      A: { ...initialDjDesk.A, ...loaded(a) },
      B: { ...initialDjDesk.B, ...loaded(b) },
    });
    const root = yield* BrowserHost.mountEffect(DjControls, props(138, 71.7), page).pipe(
      Effect.provide(keptIn(storage())),
    );
    yield* painted;
    const key = () =>
      page.querySelector<HTMLButtonElement>('button[aria-label="Match deck A BPM to deck B"]')!;
    // 71.7 is 143.4 counted every other beat, which is in reach.
    expect(key().disabled).toBe(false);
    root.setProps(props(120, 150));
    yield* painted;
    expect(key().disabled).toBe(true);
    expect(key().title).toContain("more than 8% away");
  }),
);

it.effect("reads the previous platter setting without overwriting it", () =>
  Effect.gen(function* () {
    const store = storage({ "widmo/dj/platter": '"Halo"' });
    const desk = yield* mountDesk(store);
    expect(desk.desk()).toBe("Halo");
    yield* desk.choose("Turntable");
    expect(store.getItem("widmo/dj/platter")).toBe('"Halo"');
    expect((yield* mountDesk(store)).desk()).toBe("Turntable");
  }),
);
