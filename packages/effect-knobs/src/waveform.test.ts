import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { expect, it } from "@effect/vitest";
import { Style } from "@pleat/core";
import { Effect, Option } from "effect";
import fc from "fast-check";

import {
  envelope,
  gridBeatAt,
  gridBeats,
  gridPath,
  gridRoom,
  gridTiers,
  markNeighbours,
  markReach,
  marksInOrder,
  placedMarks,
  Seek,
  Waveform,
  WaveformEvent,
  waveformPath,
} from "./waveform.ts";

it("keeps each column's lowest and highest sample, so no peak is lost in the reduction", () => {
  // Quiet throughout, with one loud sample up and one down.
  const samples = new Float32Array(1000).fill(0.1);
  samples[250] = 0.9;
  samples[777] = -0.8;
  const { low, high } = envelope(samples, 10);
  expect(low).toHaveLength(10);
  expect(high).toHaveLength(10);
  expect(high[2]).toBeCloseTo(0.9, 6);
  expect(low[7]).toBeCloseTo(-0.8, 6);
  expect(high[0]).toBeCloseTo(0.1, 6);
  expect(low.every((value, column) => value <= high[column]!)).toBe(true);
});

it("handles silence, and a clip with fewer samples than columns", () => {
  expect(envelope(new Float32Array(100), 4)).toEqual({ low: [0, 0, 0, 0], high: [0, 0, 0, 0] });
  const short = envelope(Float32Array.of(0.5, -0.5), 4);
  expect(short.low).toHaveLength(4);
  expect(Math.max(...short.high)).toBeCloseTo(0.5, 6);
  expect(Math.min(...short.low)).toBeCloseTo(-0.5, 6);
  expect(envelope(new Float32Array(0), 3)).toEqual({ low: [0, 0, 0], high: [0, 0, 0] });
});

it("draws the envelope as one closed shape, taller where the sound is louder", () => {
  const path = waveformPath([-0.2, -0.9, -0.1], [0.2, 0.9, 0.1], 100);
  expect(path.startsWith("M")).toBe(true);
  expect(path.endsWith("Z")).toBe(true);
  // Full scale sits 3 units inside the 100-unit box, so 0.9 of it reaches 7.7 and 92.3.
  const heights = [...path.matchAll(/[ML,]\s*[\d.]+[ ,]([\d.]+)/g)].map((match) =>
    Number(match[1]),
  );
  expect(Math.min(...heights)).toBeCloseTo(7.7, 1);
  expect(Math.max(...heights)).toBeCloseTo(92.3, 1);
  expect(waveformPath([], [], 100)).toBe("");
});

const props = {
  label: "Track position",
  valueText: "0:30 of 2:00",
  low: [-0.2, -0.9, -0.1, -0.4],
  high: [0.2, 0.9, 0.1, 0.4],
  progress: 0.25,
};
const bar = HtmlLocator.role("slider");

it.effect("is a seek bar: it says where the track is and can be moved from the keyboard", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Waveform, props);
    s.expectMount(Seek())
      .expect(bar)
      .toHaveAttributes({
        "aria-label": "Track position",
        "aria-valuenow": "25",
        "aria-valuetext": "0:30 of 2:00",
      })
      .keydown(bar, "ArrowRight")
      .emitted(WaveformEvent.Sought({ position: 0.26 }))
      .keydown(bar, "PageDown")
      .emitted(WaveformEvent.Sought({ position: 0.15 }))
      .keydown(bar, "End")
      .emitted(WaveformEvent.Sought({ position: 1 }));
  }),
);

it.effect("seeks to wherever it is pressed or dragged, and never past either end", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Waveform, props);
    s.expectMount(Seek())
      .mounted(Seek, { _tag: "Down", value: 0.6 })
      .emitted(WaveformEvent.Sought({ position: 0.6 }))
      .mounted(Seek, { _tag: "Move", value: 1.4 })
      .emitted(WaveformEvent.Sought({ position: 1 }))
      .mounted(Seek, { _tag: "Up" });
  }),
);

// A beat grid: where the beats fall, and which of them open a bar and a phrase.
it("lays a steady tempo's beats along the track, from the one a beat is known to fall on", () => {
  // 120 a minute is a beat every half second: an 8 second track, first beat at 0.25s.
  const beats = gridBeats([{ from: 0, bpm: 120, beat: 0.25 }], 8);
  expect(beats).toHaveLength(16);
  expect(beats[0]).toBeCloseTo(0.25 / 8, 6);
  expect(beats[15]).toBeCloseTo(7.75 / 8, 6);
  // The known beat may be anywhere in the track: the beats before it are counted back.
  expect(gridBeats([{ from: 0, bpm: 120, beat: 4.25 }], 8)).toEqual(beats);
  // Counted in double time there is a beat between each two, and in half time every other.
  expect(gridBeats([{ from: 0, bpm: 120, beat: 0.25 }], 8, 2)).toHaveLength(32);
  expect(gridBeats([{ from: 0, bpm: 120, beat: 0.25 }], 8, 0.5)).toHaveLength(8);
});

it("follows the beat through a change of tempo, with no doubled beat at the join", () => {
  const beats = gridBeats(
    [
      { from: 0, bpm: 120, beat: 0 },
      // From 4s the track is at 60, and its beat is a little late of the old one.
      { from: 4, bpm: 60, beat: 4.1 },
    ],
    8,
  ).map((at) => Math.round(at * 8 * 1000) / 1000);
  // 4.1 comes 0.6s after 3.5, so both are beats.
  expect(beats).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4.1, 5.1, 6.1, 7.1]);
  // A beat that would land right on top of the last one is the same beat, heard twice.
  const joined = gridBeats(
    [
      { from: 0, bpm: 120, beat: 0 },
      { from: 3.55, bpm: 120, beat: 3.6 },
    ],
    6,
  ).map((at) => Math.round(at * 6 * 1000) / 1000);
  expect(joined).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4.1, 4.6, 5.1, 5.6]);
});

it("draws no grid from a tempo or a length that means nothing", () => {
  expect(gridBeats([], 8)).toEqual([]);
  expect(gridBeats([{ from: 0, bpm: 0, beat: 0 }], 8)).toEqual([]);
  expect(gridBeats([{ from: 0, bpm: Number.NaN, beat: 0 }], 8)).toEqual([]);
  expect(gridBeats([{ from: 0, bpm: 120, beat: Number.NaN }], 8)).toEqual([]);
  expect(gridBeats([{ from: 0, bpm: 120, beat: 0 }], 0)).toEqual([]);
  expect(gridBeats([{ from: 0, bpm: 120, beat: 0 }], Number.POSITIVE_INFINITY)).toEqual([]);
  expect(gridBeats([{ from: 0, bpm: 120, beat: 0 }], 8, 0)).toEqual([]);
  // A tempo no track has would be more lines than could ever be drawn.
  expect(gridBeats([{ from: 0, bpm: 9e9, beat: 0 }], 600)).toEqual([]);
});

const span = fc.record({
  from: fc.double({ min: 0, max: 600, noNaN: true }),
  bpm: fc.double({ min: 40, max: 240, noNaN: true }),
  beat: fc.double({ min: 0, max: 600, noNaN: true }),
});
it("keeps every beat inside the track, in order, and never two in one place", () => {
  fc.assert(
    fc.property(
      fc.array(span, { maxLength: 6 }),
      fc.double({ min: 1, max: 600, noNaN: true }),
      fc.constantFrom(0.5, 1, 2),
      (spans, duration, count) => {
        const ordered = spans.toSorted((a, b) => a.from - b.from);
        const beats = gridBeats(ordered, duration, count);
        expect(beats.every((at) => at >= 0 && at <= 1)).toBe(true);
        expect(beats.every((at, index) => index === 0 || at > beats[index - 1]!)).toBe(true);
      },
    ),
  );
});

it("ranks each beat by what it opens: a phrase, four bars, a bar, or only itself", () => {
  // 40 beats, a tenth of the track apart in name only: bars of 4, phrases of 2 bars.
  const beats = Array.from({ length: 40 }, (_, index) => index / 40);
  const tiers = gridTiers({ beats, bar: 4, phrase: 8 });
  const at = (tier: string) =>
    tiers.find((found) => found.tier === tier)!.lines.map((line) => Math.round(line * 40));
  expect(tiers.map((tier) => tier.tier)).toEqual(["Beat", "Bar", "Section", "Phrase"]);
  expect(at("Phrase")).toEqual([0, 32]);
  expect(at("Section")).toEqual([16]);
  expect(at("Bar")).toEqual([4, 8, 12, 20, 24, 28, 36]);
  expect(at("Beat")).toHaveLength(30);
  // Each line is in one tier only.
  expect(tiers.reduce((sum, tier) => sum + tier.lines.length, 0)).toBe(40);
  // How many lines there would be at each tier's spacing: what it needs room for.
  expect(tiers.map((tier) => tier.spaced)).toEqual([40, 10, 3, 2]);
});

it("counts bars from the downbeat, back as well as forward", () => {
  const beats = Array.from({ length: 12 }, (_, index) => index / 12);
  // The bar opens on the third beat, so the ones before it close the bar before.
  const tiers = gridTiers({ beats, downbeat: 2 });
  const opened = tiers
    .filter((tier) => tier.tier !== "Beat")
    .flatMap((tier) => tier.lines.map((line) => Math.round(line * 12)))
    .toSorted((a, b) => a - b);
  expect(opened).toEqual([2, 6, 10]);
  // Bars of 4 and phrases of 16 bars unless told otherwise.
  expect(
    gridTiers({ beats: Array.from({ length: 65 }, (_, index) => index / 65) })[3]!.lines,
  ).toHaveLength(2);
});

const layers = Locator.attr("data-tier");
it.effect("draws no grid until it is given one, and then a layer for each tier", () =>
  Effect.gen(function* () {
    const plain = yield* HtmlScene.make(Waveform, props);
    expect(plain.all(layers)).toHaveLength(0);
    plain.expectMount(Seek()).expect(bar).toHaveAttributes({ "data-grid": false });
    const beats = Array.from({ length: 64 }, (_, index) => index / 64);
    const s = yield* HtmlScene.make(Waveform, { ...props, grid: { beats } });
    s.expectMount(Seek()).expect(bar).toHaveAttributes({ "data-grid": "" });
    const drawn = s.all(layers);
    expect(drawn.map((layer) => layer.attrs?.["data-tier"])).toEqual([
      "Beat",
      "Bar",
      "Section",
      "Phrase",
    ]);
    // The grid is for the eye: the slider says where the track is, as before.
    expect(drawn.every((layer) => layer.attrs?.["aria-hidden"] === "true")).toBe(true);
    // One phrase opens in 64 beats, at the start; three more runs of four bars after it.
    expect(drawn[3]?.children?.[0]).toMatchObject({ attrs: { d: "M0 0V100" } });
    expect(drawn[2]?.children?.[0]).toMatchObject({
      attrs: { d: "M250 0V100M500 0V100M750 0V100" },
    });
    // A tier with no line of its own is not drawn, and a grid with no beats is no grid.
    const short = yield* HtmlScene.make(Waveform, { ...props, grid: { beats: [0, 0.5] } });
    short.expectMount(Seek());
    expect(short.all(layers).map((layer) => layer.attrs?.["data-tier"])).toEqual([
      "Beat",
      "Phrase",
    ]);
    const none = yield* HtmlScene.make(Waveform, { ...props, grid: { beats: [] } });
    expect(none.all(layers)).toHaveLength(0);
    none.expectMount(Seek()).expect(bar).toHaveAttributes({ "data-grid": false });
  }),
);

const marks = Locator.attr("data-part", "mark");
it.effect("stands each kept place on the bar in its own colour, under the playhead", () =>
  Effect.gen(function* () {
    const plain = yield* HtmlScene.make(Waveform, props);
    plain.expectMount(Seek());
    expect(plain.all(marks)).toHaveLength(0);
    const s = yield* HtmlScene.make(Waveform, {
      ...props,
      marks: [
        { at: 0.25, color: "#ff6265" },
        { at: 0.5, color: "#50c9bb" },
      ],
    });
    s.expectMount(Seek());
    const drawn = s.all(marks);
    expect(drawn.map((mark) => mark.attrs?.["style"])).toEqual([
      expect.stringMatching(/--waveform-mark-at:0\.25;.*--waveform-mark-ink:#ff6265/),
      expect.stringMatching(/--waveform-mark-at:0\.5;.*--waveform-mark-ink:#50c9bb/),
    ]);
    // Each is a line with its tab, and is for the eye: the slider says where the track is.
    expect(drawn.every((mark) => mark.children?.length === 1)).toBe(true);
    expect(drawn.every((mark) => mark.attrs?.["aria-hidden"] === "true")).toBe(true);
    // The playhead is drawn last, so it passes over a mark and is never hidden by one.
    const parts = s.get(bar).children ?? [];
    expect(parts.findLastIndex((part) => part.attrs?.["data-part"] === "mark")).toBe(
      parts.length - 2,
    );
  }),
);

it("keeps each mark within the track, and draws none that has no place", () => {
  expect(placedMarks([])).toEqual([]);
  expect(
    placedMarks([
      { at: -0.2, color: "red" },
      { at: 1.4, color: "green" },
      { at: Number.NaN, color: "blue" },
      { at: Number.POSITIVE_INFINITY, color: "white" },
      { at: 0.123456789, color: "grey" },
    ]),
  ).toEqual([
    { at: 0, color: "red" },
    { at: 1, color: "green" },
    { at: 0.1235, color: "grey" },
  ]);
  fc.assert(
    fc.property(fc.array(fc.double()), (places) => {
      const placed = placedMarks(places.map((at) => ({ at, color: "red" })));
      expect(placed.every(({ at }) => at >= 0 && at <= 1)).toBe(true);
      expect(placed).toHaveLength(places.filter(Number.isFinite).length);
    }),
  );
});

it("stands the marks in the order of their places, those at one place as they were given", () => {
  expect(
    marksInOrder([
      { at: 0.6, color: "red" },
      { at: 0.2, color: "green" },
      { at: Number.NaN, color: "blue" },
      { at: 0.2, color: "white" },
      { at: 0.1, color: "grey" },
    ]).map(({ color }) => color),
  ).toEqual(["grey", "green", "white", "red"]);
});

it("tells each mark how far back its neighbours are, by the widest gap on the way to each", () => {
  const far = Array.from({ length: markReach }, () => 2);
  expect(markNeighbours([])).toEqual([]);
  // The first has none before it: as far as no bar is wide.
  expect(markNeighbours([0.3])).toEqual([far]);
  const [first, second, third, fourth] = markNeighbours([0.1, 0.1, 0.12, 0.5]);
  expect(first).toEqual(far);
  // At the same place as the one before it.
  expect(second).toEqual([0, ...far.slice(1)]);
  // Its nearest is 0.02 back, and the one beyond is reached across no wider a gap.
  expect(third).toEqual([0.02, 0.02, ...far.slice(2)]);
  // Across a wide gap from all of them: on any bar where that gap is a tab's width, it
  // stands clear of every one, however close together they are.
  expect(fourth).toEqual([0.38, 0.38, 0.38, ...far.slice(3)]);
  fc.assert(
    fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 12 }), (at) => {
      const places = at.toSorted((a, b) => a - b);
      const told = markNeighbours(places);
      expect(told).toHaveLength(places.length);
      for (const [index, back] of told.entries()) {
        expect(back).toHaveLength(markReach);
        // Further back is never nearer, and one that is not there is nowhere.
        expect(back).toEqual(back.toSorted((a, b) => a - b));
        expect(back.filter((gap) => gap === 2)).toHaveLength(Math.max(0, markReach - index));
      }
    }),
  );
});

it.effect("hangs each mark's tab a step under a neighbour's that crowds it", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Waveform, {
      ...props,
      marks: [
        { at: 0.5, color: "#50c9bb" },
        { at: 0.25, color: "#ff6265" },
        { at: 0.26, color: "#f4cc56" },
      ],
    });
    s.expectMount(Seek());
    // In the order they stand, each told how far back the ones before it are.
    expect(s.all(marks).map((mark) => mark.attrs?.["style"])).toEqual([
      expect.stringMatching(/mark-at:0\.25;.*mark-ink:#ff6265;.*mark-back-1:2;.*mark-back-6:2/),
      expect.stringMatching(/mark-at:0\.26;.*mark-ink:#f4cc56;.*mark-back-1:0\.01;.*mark-back-2:2/),
      expect.stringMatching(
        /mark-at:0\.5;.*mark-ink:#50c9bb;.*mark-back-1:0\.24;.*mark-back-2:0\.24/,
      ),
    ]);
    // The page counts the neighbours closer than a tab on the bar as it is drawn, a step
    // down for each, three steps to a flight.
    const isPart = (
      child: unknown,
    ): child is { readonly attrs?: Readonly<Record<string, string | undefined>> } =>
      typeof child === "object" && child !== null;
    const [tab] = (s.all(marks)[0]?.children ?? []).filter(isPart);
    const top = Option.getOrUndefined(
      Style.get(Style.fromClassName(tab?.attrs?.["class"] ?? "").style, "top"),
    );
    expect(top).toMatch(
      /^mod\(calc\(clamp\(0px, calc\(\(7px - var\(--waveform-mark-back-1\) \* 100cqi\) \* 9999\), 4px\) \+ /,
    );
    expect(top).toMatch(/, 12px\)$/);
    expect(top?.match(/clamp\(/g)).toHaveLength(markReach);
  }),
);

it("draws each line upright at its place, and gives each tier the room its lines need", () => {
  // Half way along a drawing 1000 wide: a bar's line runs top to bottom.
  expect(gridPath("Bar", [0.5])).toBe("M500 0V100");
  // A beat is a tick at each edge, so the waveform between them stays clear.
  expect(gridPath("Beat", [0.25, 0.5])).toBe("M250 0V12M250 88V100M500 0V12M500 88V100");
  expect(gridPath("Bar", [])).toBe("");
  // 6px a line: 40 beats want 240px before they are drawn, 10 bars 60px.
  expect(gridRoom(40)).toBe("240px");
  expect(gridRoom(0)).toBe("0px");
});

it("finds the beat nearest a place in the track, to count bars from where the DJ says", () => {
  const beats = [0.1, 0.3, 0.5, 0.7];
  expect(gridBeatAt(beats, 0.32)).toBe(1);
  expect(gridBeatAt(beats, 0.41)).toBe(2);
  // Before the first beat and past the last, the nearest is the one at that end.
  expect(gridBeatAt(beats, 0)).toBe(0);
  expect(gridBeatAt(beats, 1)).toBe(3);
  // Half way between two, the earlier: the beat already heard.
  expect(gridBeatAt([0.2, 0.4], 0.3)).toBe(0);
  // With no beats, or no place, bars are counted from the start.
  expect(gridBeatAt([], 0.5)).toBe(0);
  expect(gridBeatAt(beats, Number.NaN)).toBe(0);
});
