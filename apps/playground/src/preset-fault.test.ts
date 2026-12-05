import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { faultMs, presetFaults } from "./preset-fault";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("keeps a deck's refused preset for a few seconds, then lets it go", () => {
  const changed: string[] = [];
  const faults = presetFaults((side) => void changed.push(side));
  faults.fail("A", "notes.txt: Choose a .milk preset");
  expect(faults.of("A")).toBe("notes.txt: Choose a .milk preset");
  expect(faults.of("B")).toBeUndefined();
  vi.advanceTimersByTime(faultMs - 1);
  expect(faults.of("A")).toBe("notes.txt: Choose a .milk preset");
  vi.advanceTimersByTime(1);
  expect(faults.of("A")).toBeUndefined();
  // Each deck's port is told when its fault comes and when it goes.
  expect(changed).toEqual(["A", "A"]);
});

it("times a newer refusal from its own moment, and a new insert ends it at once", () => {
  const changed: string[] = [];
  const faults = presetFaults((side) => void changed.push(side));
  faults.fail("B", "first.milk: Unexpected token");
  vi.advanceTimersByTime(faultMs - 100);
  faults.fail("B", "second.milk: Unexpected token");
  // The first refusal's time is up, but it does not take the second with it.
  vi.advanceTimersByTime(200);
  expect(faults.of("B")).toBe("second.milk: Unexpected token");
  faults.clear("B");
  expect(faults.of("B")).toBeUndefined();
  vi.advanceTimersByTime(faultMs);
  // Clearing a deck that has nothing refused changes nothing.
  faults.clear("A");
  expect(changed).toEqual(["B", "B", "B"]);
});

it("says nothing more once the session has closed", () => {
  const changed: string[] = [];
  const faults = presetFaults((side) => void changed.push(side));
  faults.fail("A", "notes.txt: Choose a .milk preset");
  faults.dispose();
  vi.advanceTimersByTime(faultMs);
  expect(changed).toEqual(["A"]);
});
