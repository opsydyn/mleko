import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { faultMs, PresetLoad, presetLoads, showAfterMs } from "./preset-load";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const watched = () => {
  const changed: string[] = [];
  return { changed, loads: presetLoads((side) => void changed.push(side)) };
};

it("shows a preset going in once it has taken long enough to notice, at its latest step", () => {
  const { changed, loads } = watched();
  loads.reach("A", "next.milk", "reading");
  vi.advanceTimersByTime(showAfterMs - 1);
  expect(loads.of("A")).toEqual(PresetLoad.Idle());
  loads.reach("A", "next.milk", "compiling");
  vi.advanceTimersByTime(1);
  expect(loads.of("A")).toEqual(PresetLoad.Loading({ name: "next.milk", step: "compiling" }));
  expect(loads.of("B")).toEqual(PresetLoad.Idle());
  loads.done("A");
  expect(loads.of("A")).toEqual(PresetLoad.Idle());
  expect(changed).toEqual(["A", "A"]);
});

it("never shows a load that is over before anyone would notice it", () => {
  const { changed, loads } = watched();
  loads.reach("B", "next.milk", "reading");
  loads.reach("B", "next.milk", "compiling");
  loads.done("B");
  vi.advanceTimersByTime(showAfterMs * 2);
  expect(loads.of("B")).toEqual(PresetLoad.Idle());
  expect(changed).toEqual([]);
});

it("keeps a deck's refused preset for a few seconds, then lets it go", () => {
  const { changed, loads } = watched();
  loads.reach("A", "next.milk", "reading");
  vi.advanceTimersByTime(showAfterMs);
  loads.fail("A", "notes.txt: Choose a .milk preset");
  expect(loads.of("A")).toEqual(PresetLoad.Failed({ reason: "notes.txt: Choose a .milk preset" }));
  vi.advanceTimersByTime(faultMs - 1);
  expect(loads.of("A")._tag).toBe("Failed");
  vi.advanceTimersByTime(1);
  expect(loads.of("A")).toEqual(PresetLoad.Idle());
  // Each deck's port is told when its load shows, fails and lets go.
  expect(changed).toEqual(["A", "A", "A"]);
});

it("times a newer refusal from its own moment, and a new preset going in ends it at once", () => {
  const { changed, loads } = watched();
  loads.fail("B", "first.milk: Unexpected token");
  vi.advanceTimersByTime(faultMs - 100);
  loads.fail("B", "second.milk: Unexpected token");
  // The first refusal's time is up, but it does not take the second with it.
  vi.advanceTimersByTime(200);
  expect(loads.of("B")).toEqual(PresetLoad.Failed({ reason: "second.milk: Unexpected token" }));
  loads.reach("B", "next.milk", "reading");
  expect(loads.of("B")).toEqual(PresetLoad.Idle());
  // The refusal's time running out later neither hides nor cuts short the new load.
  vi.advanceTimersByTime(showAfterMs);
  expect(loads.of("B")).toEqual(PresetLoad.Loading({ name: "next.milk", step: "reading" }));
  vi.advanceTimersByTime(faultMs);
  expect(loads.of("B")).toEqual(PresetLoad.Loading({ name: "next.milk", step: "reading" }));
  expect(changed).toEqual(["B", "B", "B", "B"]);
});

it("says nothing more once the session has closed", () => {
  const { changed, loads } = watched();
  loads.fail("A", "notes.txt: Choose a .milk preset");
  loads.reach("B", "next.milk", "reading");
  loads.dispose();
  vi.advanceTimersByTime(faultMs);
  expect(changed).toEqual(["A"]);
});

it("keeps each of any number of sides apart, as the Rack's three Milks", () => {
  const changed: string[] = [];
  const loads = presetLoads<"A" | "B" | "C">((side) => void changed.push(side));
  loads.reach("C", "glow.milk", "reading");
  loads.fail("B", "broken.milk: no");
  vi.advanceTimersByTime(showAfterMs);
  expect(loads.of("A")).toEqual(PresetLoad.Idle());
  expect(loads.of("B")).toEqual(PresetLoad.Failed({ reason: "broken.milk: no" }));
  expect(loads.of("C")).toEqual(PresetLoad.Loading({ name: "glow.milk", step: "reading" }));
  loads.dispose();
  vi.advanceTimersByTime(faultMs);
  // Disposed, no refusal ends and no load shows.
  expect(loads.of("B")._tag).toBe("Failed");
  expect(changed).toEqual(["B", "C"]);
});
