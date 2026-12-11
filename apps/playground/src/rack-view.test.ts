import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import {
  discoAfter,
  emptyRackProps,
  firstRack,
  milkKeys,
  mixLength,
  nothingToPlay,
  rackLine,
  RackMessage,
  RackView,
  rackUpdate,
  type RackModel,
} from "./rack-view";
import { Measure } from "@opsydyn/effect-knobs";
import { socketsIn } from "./rack-shelf";

// The Rack view's own step: patching, refusals, moving modules, the Mix and files.

const send = (model: RackModel, ...messages: ReadonlyArray<typeof RackMessage.Type>) =>
  messages.reduce(
    (state, message) => {
      const next = rackUpdate(state.model, message);
      return { model: next.model, events: [...state.events, ...next.events] };
    },
    { model, events: [] as ReadonlyArray<{ readonly _tag: string }> },
  );
const press = (port: string) => RackMessage.Plugged({ port, move: "Pressed" });
const file = (name: string) => new File(["x"], name);

it("patches by two presses and tells the session the cables, once they change", () => {
  const held = send(firstRack, press("milk-c-out"));
  expect(held.model.holding).toBe("milk-c-out");
  expect(held.events).toEqual([]);
  const joined = send(held.model, press("main-in"));
  expect(joined.model.cables).toEqual([{ from: "milk-c-out", to: "main-in" }]);
  expect(joined.model.holding).toBeNull();
  expect(joined.model.said).toBe(
    "Milk C picture out to Main in, in place of its default, Mix out.",
  );
  expect(joined.events).toEqual([
    { _tag: "Patch", cables: [{ from: "milk-c-out", to: "main-in" }] },
  ]);
  const out = send(joined.model, RackMessage.Unpatched({ from: "milk-c-out", to: "main-in" }));
  expect(out.model.cables).toEqual([]);
  expect(out.events).toEqual([{ _tag: "Patch", cables: [] }]);
});

it("refuses the Mix its own picture, and a picture into an audio input, keeping the cable", () => {
  const loop = send(firstRack, press("mix-out"), press("mix-a-in"));
  expect(loop.model.said).toBe(
    "Mix cannot take its own picture. Choose another input, or press Escape.",
  );
  expect(loop.model.holding).toBe("mix-out");
  expect(loop.events).toEqual([]);
  const kind = send(firstRack, press("milk-a-out"), press("milk-b-in"));
  expect(kind.model.said).toMatch(/^Milk B audio in is not for a picture/);
  expect(kind.model.holding).toBe("milk-a-out");
  // Escape puts it down.
  expect(send(kind.model, RackMessage.Dropped()).model.holding).toBeNull();
});

it("moves a module along its row, and refuses one where the row has no room", () => {
  const moved = send(firstRack, RackMessage.Moved({ id: "milk-c", row: 1, index: 0 }));
  expect(moved.model.rows[1]!.map((module) => module.id)).toEqual([
    "milk-c",
    "milk-a",
    "milk-b",
    "beat",
  ]);
  expect(moved.model.layout).toBe(1);
  // The session hears the new places, to keep them.
  expect(moved.events).toEqual([{ _tag: "Arranged", rows: moved.model.rows }]);
  // The top row's 38 units are full.
  const full = send(firstRack, RackMessage.Moved({ id: "milk-a", row: 0, index: 0 }));
  expect(full.model.rows).toEqual(firstRack.rows);
  expect(full.model.layout).toBe(0);
  expect(full.events).toEqual([]);
});

it("resets to a fresh rack, and asks the session to put back its half", () => {
  const changed = send(
    firstRack,
    RackMessage.Moved({ id: "milk-c", row: 1, index: 0 }),
    press("beat-out"),
    press("mix-fade-in"),
    RackMessage.Mixed({ value: 0.9 }),
    RackMessage.Blended({ value: "Add" }),
  );
  const reset = send(changed.model, RackMessage.ResetRack());
  expect(reset.model).toEqual({
    ...firstRack,
    layout: changed.model.layout + 1,
    said: "Reset the rack: every module in its first place, nothing patched.",
    // It has spoken once more than it had, whatever else went back to the start.
    spoke: changed.model.spoke + 1,
  });
  expect(reset.events).toEqual([{ _tag: "Reset" }]);
});

it("hands the Mix to the session as it moves", () => {
  const mixed = send(firstRack, RackMessage.Mixed({ value: 0.25 }));
  expect(mixed.model.mix).toBe(0.25);
  expect(mixed.events).toEqual([{ _tag: "Mix", value: 0.25 }]);
});

it("takes an MP3 on the Track and a preset on a Milk, and refuses any other file there", () => {
  const mp3 = file("song.mp3");
  const track = send(firstRack, RackMessage.FileDropped({ module: "track", files: [mp3] }));
  expect(track.events).toEqual([{ _tag: "Track", files: [mp3] }]);
  const milk = file("glow.MILK");
  const preset = send(firstRack, RackMessage.FileDropped({ module: "milk-b", files: [milk] }));
  expect(preset.events).toEqual([{ _tag: "Preset", milk: "B", files: [milk] }]);
  const wrong = send(
    firstRack,
    RackMessage.FileEntered({ target: "track" }),
    RackMessage.FileDropped({ module: "track", files: [milk] }),
  );
  expect(wrong.events).toEqual([]);
  expect(wrong.model.said).toBe("Track takes an MP3. glow.MILK is not one.");
  expect(wrong.model.fileOver).toBeNull();
  expect(
    send(firstRack, RackMessage.FileDropped({ module: "milk-a", files: [mp3] })).model.said,
  ).toBe("Milk A takes a .milk preset. song.mp3 is not one.");
});

it("knows where a dragged file is, and forgets a leave from somewhere it has left", () => {
  const over = send(firstRack, RackMessage.FileEntered({ target: "milk-a" }));
  expect(over.model.fileOver).toBe("milk-a");
  expect(send(over.model, RackMessage.FileLeft({ target: "rack" })).model.fileOver).toBe("milk-a");
  expect(send(over.model, RackMessage.FileLeft({ target: "milk-a" })).model.fileOver).toBeNull();
});

it("passes the transport and a seek straight to the session", () => {
  expect(
    send(
      firstRack,
      RackMessage.Transport({ action: "Resume" }),
      RackMessage.Seek({ position: 0.5 }),
    ).events,
  ).toEqual([
    { _tag: "Transport", action: "Resume" },
    { _tag: "Seek", position: 0.5 },
  ]);
});

it("says why nothing is heard when Play is pressed with no track, and still resumes the pictures", () => {
  const quiet = send(firstRack, RackMessage.NothingToPlay());
  expect(quiet.model.said).toBe(nothingToPlay);
  // The rack has said why itself: the Player's own answer to the press is not wanted too.
  expect(quiet.events).toEqual([{ _tag: "Transport", action: "Resume", answered: true }]);
});

it("takes a file chosen at a module's slot, or refuses it, as it would a dropped one", () => {
  const mp3 = file("song.mp3");
  const milk = file("glow.milk");
  expect(send(firstRack, RackMessage.TrackChosen({ files: [mp3] })).events).toEqual([
    { _tag: "Track", files: [mp3] },
  ]);
  expect(send(firstRack, RackMessage.PresetChosen({ milk: "C", files: [milk] })).events).toEqual([
    { _tag: "Preset", milk: "C", files: [milk] },
  ]);
  const wrongPreset = send(firstRack, RackMessage.PresetChosen({ milk: "C", files: [mp3] }));
  expect(wrongPreset.events).toEqual([]);
  expect(wrongPreset.model.said).toBe("Milk C takes a .milk preset. song.mp3 is not one.");
  const wrongTrack = send(firstRack, RackMessage.TrackChosen({ files: [milk] }));
  expect(wrongTrack.events).toEqual([]);
  expect(wrongTrack.model.said).toBe("Track takes an MP3. glow.milk is not one.");
});

it("patches every input from every output of its kind by two presses, but the Mix into itself", () => {
  // The sockets of a fresh rack: the Line in is not in it.
  const sockets = socketsIn(firstRack.rows);
  const outs = sockets.filter((port) => port.direction === "Out");
  const ins = sockets.filter((port) => port.direction === "In");
  let patched = 0;
  for (const out of outs)
    for (const input of ins.filter((each) => each.kind === out.kind)) {
      const loop = out.id === "mix-out" && input.id.startsWith("mix-");
      const { model, events } = send(firstRack, press(out.id), press(input.id));
      expect(model.cables, `${out.id} to ${input.id}`).toEqual(
        loop ? [] : [{ from: out.id, to: input.id }],
      );
      expect(events.length).toBe(loop ? 0 : 1);
      if (!loop) patched++;
    }
  // Track out reaches three audio inputs; the Beat, the Mix's fade; four picture outputs
  // reach five inputs, less the Mix's two into itself.
  expect(patched).toBe(3 + 1 + 4 * 5 - 2);
  // Every input, and every output, took part.
  expect(ins.length + outs.length).toBe(15);
});

it("hands the Mix's blend and fade depth to the session as they change", () => {
  const blended = send(firstRack, RackMessage.Blended({ value: "Screen" }));
  expect(blended.model.blend).toBe("Screen");
  expect(blended.events).toEqual([{ _tag: "Blend", mode: "Screen" }]);
  const deeper = send(blended.model, RackMessage.Deepened({ value: 0.4 }));
  expect(deeper.model.depth).toBe(0.4);
  expect(deeper.events).toEqual([{ _tag: "Depth", value: 0.4 }]);
  // A position the selector does not have changes nothing.
  const odd = send(firstRack, RackMessage.Blended({ value: "Overlay" }));
  expect(odd).toEqual({ model: firstRack, events: [] });
});

it("hands the Beat's rate and shape to the session together, as either changes", () => {
  expect(firstRack.rate).toBe("Beat");
  expect(firstRack.shape).toBe("Swing");
  const bars = send(firstRack, RackMessage.Rated({ value: "Bar" }));
  expect(bars.events).toEqual([{ _tag: "Beat", rate: "Bar", shape: "Swing" }]);
  const pulsing = send(bars.model, RackMessage.Shaped({ value: "Pulse" }));
  expect(pulsing.model).toMatchObject({ rate: "Bar", shape: "Pulse" });
  expect(pulsing.events).toEqual([{ _tag: "Beat", rate: "Bar", shape: "Pulse" }]);
  expect(send(firstRack, RackMessage.Rated({ value: "3 bars" })).events).toEqual([]);
  expect(send(firstRack, RackMessage.Shaped({ value: "Saw" })).events).toEqual([]);
});

it("patches the Beat into the Mix's fade, and refuses it into a Milk", () => {
  const fade = send(firstRack, press("beat-out"), press("mix-fade-in"));
  expect(fade.events).toEqual([
    { _tag: "Patch", cables: [{ from: "beat-out", to: "mix-fade-in" }] },
  ]);
  const refused = send(firstRack, press("beat-out"), press("milk-a-in"));
  expect(refused.model.said).toBe(
    "Milk A listens to sound, not to a beat. Choose another input, or press Escape.",
  );
  expect(refused.model.holding).toBe("beat-out");
  expect(refused.events).toEqual([]);
});

it("opens with the Beat beside the Milks, filling the second row", () => {
  expect(firstRack.rows.map((row) => row.map((module) => module.id))).toEqual([
    ["track", "mix", "outputs"],
    ["milk-a", "milk-b", "milk-c", "beat"],
  ]);
  for (const row of firstRack.rows)
    expect(row.reduce((sum, module) => sum + module.width, 0)).toBe(38);
});

const remove = (id: string) => RackMessage.ModuleRemoved({ id });
const ids = (model: RackModel) => model.rows.map((row) => row.map((module) => module.id));

it("takes a module out with its cables and any cable held from it, and puts it back unpatched", () => {
  const patched = send(firstRack, press("milk-c-out"), press("main-in"), press("milk-c-out"));
  expect(patched.model.holding).toBe("milk-c-out");
  const out = send(patched.model, remove("milk-c"));
  expect(ids(out.model)).toEqual([
    ["track", "mix", "outputs"],
    ["milk-a", "milk-b", "beat"],
  ]);
  expect(out.model.cables).toEqual([]);
  expect(out.model.holding).toBeNull();
  expect(out.model.said).toBe("Removed Milk C, and its 1 cable.");
  expect(out.model.layout).toBe(patched.model.layout + 1);
  expect(out.events).toEqual([
    { _tag: "Arranged", rows: out.model.rows },
    { _tag: "Patch", cables: [] },
  ]);
  const back = send(out.model, RackMessage.ModuleAdded({ id: "milk-c" }));
  expect(ids(back.model)).toEqual([
    ["track", "mix", "outputs"],
    ["milk-a", "milk-b", "beat", "milk-c"],
  ]);
  expect(back.model.cables).toEqual([]);
  expect(back.model.said).toBe("Added Milk C.");
  // No cable changed, so only the places are told.
  expect(back.events).toEqual([{ _tag: "Arranged", rows: back.model.rows }]);
});

it("refuses to take out a fixed module, or add one already in, and changes nothing", () => {
  for (const message of [remove("mix"), RackMessage.ModuleAdded({ id: "beat" })]) {
    const refused = send(firstRack, message);
    expect(refused.model.rows).toEqual(firstRack.rows);
    expect(refused.model.layout).toBe(firstRack.layout);
    expect(refused.model.said).not.toBe("");
    expect(refused.events).toEqual([]);
  }
});

it("patches nothing from a module taken out: its sockets are gone, and so are its defaults", () => {
  const out = send(firstRack, remove("milk-b"));
  // Milk B's default into the Mix's B input no longer counts, so the Mix's B is free.
  const tried = send(out.model, press("milk-b-out"));
  expect(tried.model.holding).toBeNull();
});

it("takes the Line in only where a module was taken out, and patches it into a Milk", () => {
  const full = send(firstRack, RackMessage.ModuleAdded({ id: "line" }));
  expect(full.model.said).toBe("No row has 8 units free for Line in. Remove a module first.");
  const added = send(firstRack, remove("milk-c"), RackMessage.ModuleAdded({ id: "line" }));
  expect(ids(added.model)[1]).toEqual(["milk-a", "milk-b", "beat", "line"]);
  const patched = send(added.model, press("line-out"), press("milk-a-in"));
  expect(patched.model.cables).toEqual([{ from: "line-out", to: "milk-a-in" }]);
  expect(patched.model.said).toBe(
    "Line in out to Milk A audio in, in place of its default, Track out.",
  );
});

it("asks the session for Disco, and steps Disco on, off, and its controls shown or hidden", () => {
  const asked = send(firstRack, RackMessage.Disco({ move: "Enter" }));
  expect(asked.model).toEqual(firstRack);
  expect(asked.events).toEqual([{ _tag: "Disco", move: "Enter" }]);
  expect(discoAfter("Off", "Enter")).toBe("Shown");
  expect(discoAfter("Shown", "Toggle")).toBe("Hidden");
  expect(discoAfter("Hidden", "Toggle")).toBe("Shown");
  expect(discoAfter("Hidden", "Leave")).toBe("Off");
  // Toggling does not turn Disco on, and entering again keeps the controls as they are.
  expect(discoAfter("Off", "Toggle")).toBe("Off");
  expect(discoAfter("Hidden", "Enter")).toBe("Hidden");
});

it.effect(
  "renders whole, with every module and Disco, its components' keys unique across the view",
  () =>
    Effect.gen(function* () {
      // The renderer refuses a view whose components share a key, but only outside a
      // production build, so the browser tests, on the build, never see it.
      for (const disco of ["Off", "Shown"] as const) {
        const s = yield* HtmlScene.make(RackView, { ...emptyRackProps, disco });
        s.expectMount(Measure());
        expect(s.all(Locator.attr("data-screen-slot"))).toHaveLength(3);
        expect(s.all(Locator.attr("data-rack-module")).length).toBeGreaterThan(5);
      }
    }),
);

it.effect("lights the glass of each screen that has a picture, and of no other", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RackView, emptyRackProps);
    s.expectMount(Measure());
    type Drawn = {
      readonly attrs?: Readonly<Record<string, string | undefined>> | undefined;
      readonly children?: ReadonlyArray<Drawn> | undefined;
    };
    const holds = (node: Drawn, name: string): boolean =>
      node.attrs?.[name] !== undefined || (node.children ?? []).some((child) => holds(child, name));
    const bezels: ReadonlyArray<Drawn> = s.all(Locator.attr("data-bezel"));
    expect(bezels).toHaveLength(3);
    // A screen nothing reaches says so, and its glass stays dark: it strikes when patched.
    for (const bezel of bezels)
      expect(bezel.attrs?.["data-lit"] === "").toBe(!holds(bezel, "data-no-signal"));
    expect(bezels.some((bezel) => bezel.attrs?.["data-lit"] === "")).toBe(true);
  }),
);

it.effect("shows the track's tempo on the Beat, dark until a beat is found", () =>
  Effect.gen(function* () {
    const found = yield* HtmlScene.make(RackView, {
      ...emptyRackProps,
      beatFound: true,
      bpm: "124.0",
    });
    found.expectMount(Measure());
    expect(found.all(Locator.attr("aria-label", "BPM 124.0"))).toHaveLength(1);
    // The Player's dashes, and a tempo with no beat to follow, light nothing.
    for (const props of [
      { beatFound: true, bpm: "---.-" },
      { beatFound: false, bpm: "124.0" },
    ]) {
      const none = yield* HtmlScene.make(RackView, { ...emptyRackProps, ...props });
      none.expectMount(Measure());
      expect(none.all(Locator.attr("aria-label", "BPM"))).toHaveLength(1);
      expect(none.all(Locator.attr("aria-label", "BPM 124.0"))).toHaveLength(0);
    }
  }),
);

it.effect("prints a scale between the Track's two meters", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RackView, emptyRackProps);
    s.expectMount(Measure())
      .expect(Locator.attr("data-meter-scale", "Horizontal"))
      .toHaveText("40201060");
  }),
);

it("makes the Mix's fader as long as its panel has room for, and no longer than 130px", () => {
  // Not yet measured, and on any rack with the room: the length it was drawn for.
  expect(mixLength(0)).toBe(130);
  expect(mixLength(1200)).toBe(130);
  expect(mixLength(476)).toBe(130);
  // A phone's rack: its Mix is twelve of 38 units wide, 98px of 312, and the fader within.
  expect(mixLength(312)).toBe(85);
  expect(mixLength(342)).toBe(93);
  // Never so short that the cap has nowhere to go.
  expect(mixLength(120)).toBe(70);
  // On every rack a phone or a small window gives, it lies inside the panel's eleven units.
  for (const width of [312, 342, 400, 475])
    expect(mixLength(width)).toBeLessThan((width / 38) * 11);
});

it("keeps the rack's width as the page measures it, and nothing else changes", () => {
  const sized = rackUpdate(firstRack, RackMessage.Sized({ width: 312 }));
  expect(sized.model).toEqual({ ...firstRack, width: 312 });
  expect(sized.events).toEqual([]);
});

it("gives a Milk two skip keys where its panel is too narrow for five a finger can find", () => {
  // A Milk is eight of the rack's thirty-eight units: 72px of a phone's rack.
  expect(milkKeys(342)).toBe("Skip");
  expect(milkKeys(312)).toBe("Skip");
  // From a panel 100px wide it has its ten, as on a tablet or a desktop.
  expect(milkKeys(474)).toBe("Skip");
  expect(milkKeys(475)).toBe("Ten");
  expect(milkKeys(560)).toBe("Ten");
  expect(milkKeys(1200)).toBe("Ten");
  // Until the rack is measured it draws its ten, as it always has.
  expect(milkKeys(0)).toBe("Ten");
});

it.effect("draws a Milk's ten program keys before the rack is measured", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RackView, emptyRackProps);
    s.expectMount(Measure());
    expect(s.all(Locator.attr("data-keys", "Ten"))).toHaveLength(3);
    expect(s.all(Locator.attr("data-program-skip"))).toHaveLength(0);
  }),
);

const page = (text: string, turn: number) => ({ text, turn });

it("says on its one line whichever spoke last, the page or the rack", () => {
  expect(rackLine(firstRack, undefined)).toBe("Ready");
  const loaded = page("Milk A loaded green.milk", 1);
  expect(rackLine(firstRack, loaded)).toBe("Milk A loaded green.milk");
  // The rack speaks after the page has: its own words.
  const refused = rackUpdate(firstRack, RackMessage.ModuleRemoved({ id: "track" }), loaded);
  expect(rackLine(refused.model, loaded)).toBe("Track stays in the rack.");
  // The page speaks again, and then the rack says the very same thing: news each time.
  const demo = page("Demo playing", 2);
  expect(rackLine(refused.model, demo)).toBe("Demo playing");
  const again = rackUpdate(refused.model, RackMessage.ModuleRemoved({ id: "track" }), demo);
  expect(rackLine(again.model, demo)).toBe("Track stays in the rack.");
  // The page saying the same words again is news too.
  expect(rackLine(again.model, page("Demo playing", 3))).toBe("Demo playing");
});

it("leaves the page's words on the line through what the rack does without a word", () => {
  const demo = page("Demo playing", 4);
  const mixed = rackUpdate(firstRack, RackMessage.Mixed({ value: 0.3 }), demo);
  expect(rackLine(mixed.model, demo)).toBe("Demo playing");
  const sized = rackUpdate(mixed.model, RackMessage.Sized({ width: 900 }), demo);
  expect(rackLine(sized.model, demo)).toBe("Demo playing");
  // A patch move speaks at each step: the line is the rack's until the page speaks again.
  const held = rackUpdate(sized.model, press("milk-c-out"), demo);
  expect(rackLine(held.model, demo)).toMatch(/^Holding a cable from /);
  const dropped = rackUpdate(held.model, RackMessage.Dropped(), demo);
  expect(rackLine(dropped.model, demo)).toBe("Put the cable down.");
});

it("says a fresh rack's reset over whatever the page had said", () => {
  const demo = page("Demo playing", 7);
  const reset = rackUpdate(firstRack, RackMessage.ResetRack(), demo);
  expect(rackLine(reset.model, demo)).toBe(
    "Reset the rack: every module in its first place, nothing patched.",
  );
});

it.effect("shows what the page said on the rack's own status line", () =>
  Effect.gen(function* () {
    const line = Locator.inside(Locator.attr("data-rack-status"), HtmlLocator.role("status"));
    const s = yield* HtmlScene.make(RackView, {
      ...emptyRackProps,
      told: page("Milk C loaded green.milk", 1),
    });
    s.expectMount(Measure())
      .expect(line)
      .toHaveText("Milk C loaded green.milk")
      .props({ ...emptyRackProps, told: page("Paused night signal", 2) })
      .expect(line)
      .toHaveText("Paused night signal");
  }),
);

it.effect("says it is ready on its status line until it has something else to say", () =>
  Effect.gen(function* () {
    // A display with nothing on it beside the word STATUS reads as one that is broken.
    const line = Locator.inside(Locator.attr("data-rack-status"), HtmlLocator.role("status"));
    const s = yield* HtmlScene.make(RackView, emptyRackProps);
    s.expectMount(Measure()).expect(line).toHaveText("Ready");
    // A rack that opens with something to say says that.
    const restored = yield* HtmlScene.make(RackView, {
      ...emptyRackProps,
      opening: {
        said: "Restored the rack as it was left.",
        rows: firstRack.rows,
        cables: firstRack.cables,
        mix: firstRack.mix,
        blend: firstRack.blend,
        depth: firstRack.depth,
        rate: firstRack.rate,
        shape: firstRack.shape,
        tv: firstRack.tv,
      },
    });
    restored.expectMount(Measure()).expect(line).toHaveText("Restored the rack as it was left.");
  }),
);

it.effect("stacks the marks of the Mix's two defaults, which stand side by side", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(RackView, emptyRackProps);
    s.expectMount(Measure());
    const marks = s.all(Locator.attr("data-normal-from"));
    const stacked = marks.filter((mark) => mark.attrs?.["data-normal-mark"] === "Stacked");
    // Milk A into the Mix's A, and Milk B into its B: every other default has room in a line.
    expect(stacked.map((mark) => mark.attrs?.["data-normal-from"])).toEqual(["milk-a", "milk-b"]);
    expect(marks.length).toBeGreaterThan(stacked.length);
  }),
);
