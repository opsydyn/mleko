// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "@effect/vitest";
import { Effect, Fiber, Stream } from "effect";

import { wheelTurns } from "./control.ts";
import { unlessZero } from "./decide.ts";
import { tick } from "./feedback.ts";
import { grabs } from "./jog.ts";
import { widths } from "./measure.ts";
import { strikes } from "./pad.ts";
import { presses, type Press } from "./press.ts";
import { stepFocus } from "./steps.ts";
import { seeks } from "./waveform.ts";

// What the controls read from the page itself: presses, wheel turns and focus. These
// run against a real document, with animation frames fired by hand so that what is
// batched to a frame can be seen to wait for one.

let frames: Array<FrameRequestCallback> = [];
const frame = () => {
  const due = frames;
  frames = [];
  due.forEach((callback) => callback(0));
};
beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames = frames.filter((_, index) => index !== id - 1);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const element = (width = 100, height = 100) => {
  const node = document.createElement("div");
  node.tabIndex = 0;
  node.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width, height, right: width, bottom: height, x: 0, y: 0 }) as DOMRect;
  document.body.append(node);
  return node;
};
const pointer = (type: string, init: PointerEventInit = {}) =>
  new PointerEvent(type, { button: 0, pointerId: 1, bubbles: true, ...init });

// Reads `count` values from a stream while `act` drives the page.
const reading = <A>(stream: Stream.Stream<A>, count: number, act: () => void) =>
  Effect.gen(function* () {
    const fiber = yield* stream.pipe(Stream.take(count), Stream.runCollect, Effect.forkChild);
    // The listeners are attached once the stream has started.
    yield* Effect.yieldNow;
    act();
    return Array.from(yield* Fiber.join(fiber));
  });

it.effect("delivers a press and its release in the order they happened", () =>
  Effect.gen(function* () {
    const node = element();
    const heard = yield* reading(
      presses(node, (event) => event.clientX),
      4,
      () => {
        // Another button is not a press, and a release with nothing pressed is nothing.
        node.dispatchEvent(pointer("pointerdown", { button: 2, clientX: 5 }));
        node.dispatchEvent(pointer("pointerup"));
        node.dispatchEvent(pointer("pointerdown", { clientX: 30 }));
        node.dispatchEvent(pointer("pointerup"));
        node.dispatchEvent(pointer("pointerdown", { clientX: 60 }));
        node.dispatchEvent(pointer("pointercancel"));
      },
    );
    const expected: ReadonlyArray<Press<number>> = [
      { _tag: "Down", value: 30 },
      { _tag: "Up" },
      { _tag: "Down", value: 60 },
      { _tag: "Up" },
    ];
    expect(heard).toEqual(expected);
  }),
);

it.effect("holds movement back to one report a frame, and sends the last before the release", () =>
  Effect.gen(function* () {
    const node = element();
    let total = 0;
    const heard = yield* reading(
      presses(node, () => null, {
        move: (event) => {
          total += event.clientX;
        },
        take: () => {
          const value = total;
          total = 0;
          return unlessZero(value);
        },
      }),
      4,
      () => {
        // Movement before a press is not followed.
        node.dispatchEvent(pointer("pointermove", { clientX: 100 }));
        node.dispatchEvent(pointer("pointerdown"));
        node.dispatchEvent(pointer("pointermove", { clientX: 1 }));
        node.dispatchEvent(pointer("pointermove", { clientX: 2 }));
        expect(frames.length).toBe(1);
        frame();
        // A frame with nothing new to report sends nothing.
        node.dispatchEvent(pointer("pointermove", { clientX: 0 }));
        frame();
        node.dispatchEvent(pointer("pointermove", { clientX: 4 }));
        node.dispatchEvent(pointer("pointerup"));
        // The release cancelled the frame it no longer needs.
        expect(frames.length).toBe(0);
      },
    );
    expect(heard).toEqual([
      { _tag: "Down", value: null },
      { _tag: "Move", value: 3 },
      { _tag: "Move", value: 4 },
      { _tag: "Up" },
    ]);
  }),
);

it.effect("stops listening once nothing reads the presses", () =>
  Effect.gen(function* () {
    const node = element();
    const removed = vi.spyOn(node, "removeEventListener");
    yield* reading(
      presses(node, () => 1),
      1,
      () => node.dispatchEvent(pointer("pointerdown")),
    );
    expect(removed.mock.calls.map(([type]) => type).sort()).toEqual([
      "pointercancel",
      "pointerdown",
      "pointermove",
      "pointerup",
    ]);
  }),
);

it.effect(
  "turns with the wheel only while it has focus, and keeps the page still when it does",
  () =>
    Effect.gen(function* () {
      const node = element();
      const wheel = (deltaY: number) => new WheelEvent("wheel", { deltaY, cancelable: true });
      const ignored = wheel(-100);
      const taken = wheel(-100);
      const heard = yield* reading(wheelTurns(node), 1, () => {
        // The pointer is merely passing over: the page scrolls as usual.
        node.dispatchEvent(ignored);
        node.focus();
        node.dispatchEvent(taken);
        node.dispatchEvent(wheel(-100));
        // Two notches in one frame are one report.
        frame();
      });
      expect(ignored.defaultPrevented).toBe(false);
      expect(taken.defaultPrevented).toBe(true);
      expect(heard).toHaveLength(1);
      expect(heard[0]).toBeCloseTo(0.04, 9);
    }),
);

it.effect("reads how hard a pad was struck from where it was hit", () =>
  Effect.gen(function* () {
    const node = element(100, 100);
    const heard = yield* reading(strikes(node), 2, () => {
      node.dispatchEvent(pointer("pointerdown", { clientX: 50, clientY: 50 }));
      node.dispatchEvent(pointer("pointerup"));
    });
    // Dead centre is as hard as a pad can be hit without a force reading.
    expect(heard).toEqual([{ _tag: "Down", value: 1 }, { _tag: "Up" }]);
  }),
);

it.effect("reads a jog wheel's turn from the hand's path round its centre", () =>
  Effect.gen(function* () {
    const node = element(200, 200);
    const heard = yield* reading(grabs(node), 3, () => {
      // From three o'clock to six o'clock: a quarter turn clockwise.
      node.dispatchEvent(pointer("pointerdown", { clientX: 180, clientY: 100 }));
      node.dispatchEvent(pointer("pointermove", { clientX: 100, clientY: 180 }));
      node.dispatchEvent(pointer("pointerup"));
    });
    expect(heard[0]).toEqual({ _tag: "Down", value: null });
    expect(heard[1]).toMatchObject({ _tag: "Move" });
    expect((heard[1] as { value: number }).value).toBeCloseTo(0.25, 9);
    expect(heard[2]).toEqual({ _tag: "Up" });
  }),
);

it.effect("reads where along a waveform a press lands", () =>
  Effect.gen(function* () {
    const node = element(400, 40);
    const heard = yield* reading(seeks(node), 3, () => {
      node.dispatchEvent(pointer("pointerdown", { clientX: 100 }));
      node.dispatchEvent(pointer("pointermove", { clientX: 300 }));
      node.dispatchEvent(pointer("pointerup"));
    });
    expect(heard).toEqual([
      { _tag: "Down", value: 0.25 },
      { _tag: "Move", value: 0.75 },
      { _tag: "Up" },
    ]);
  }),
);

it.effect("moves focus along a row of steps with the arrow keys, and says where it went", () =>
  Effect.gen(function* () {
    const row = element();
    const keys = Array.from({ length: 4 }, () => row.appendChild(document.createElement("button")));
    const key = (name: string) =>
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
    const typed = key("a");
    const moved = key("ArrowRight");
    const heard = yield* reading(stepFocus(row), 3, () => {
      // A key pressed with no step focused is not the row's.
      row.dispatchEvent(key("ArrowRight"));
      keys[0]!.focus();
      keys[0]!.dispatchEvent(typed);
      keys[0]!.dispatchEvent(moved);
      keys[1]!.dispatchEvent(key("End"));
      keys[3]!.dispatchEvent(key("ArrowLeft"));
    });
    expect(heard).toEqual([1, 3, 2]);
    expect(document.activeElement).toBe(keys[2]);
    // The arrows are the row's, so the page does not scroll; other keys pass through.
    expect(moved.defaultPrevented).toBe(true);
    expect(typed.defaultPrevented).toBe(false);
  }),
);

it.effect("moves focus to the step above or below where the steps stand in rows", () =>
  Effect.gen(function* () {
    const row = element();
    // Ten keys drawn in two rows of five.
    const keys = Array.from({ length: 10 }, (_, index) => {
      const key = row.appendChild(document.createElement("button"));
      key.getBoundingClientRect = () =>
        new DOMRect((index % 5) * 30, Math.floor(index / 5) * 30, 24, 24);
      return key;
    });
    const key = (name: string) =>
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
    const under = key("ArrowDown");
    const heard = yield* reading(stepFocus(row), 4, () => {
      keys[2]!.focus();
      keys[2]!.dispatchEvent(key("ArrowDown"));
      // There is no row under the second: focus stays, and the page still does not scroll.
      keys[7]!.dispatchEvent(under);
      keys[7]!.dispatchEvent(key("ArrowRight"));
      keys[8]!.dispatchEvent(key("ArrowUp"));
    });
    expect(heard).toEqual([7, 7, 8, 3]);
    expect(document.activeElement).toBe(keys[3]);
    expect(under.defaultPrevented).toBe(true);
  }),
);

it("clicks through the page's audio and nudges a device that can vibrate", () => {
  const started = vi.fn();
  const vibrate = vi.fn();
  class FakeAudio {
    readonly currentTime = 0;
    readonly destination = {};
    resume = () => Promise.resolve();
    createOscillator = () => ({
      type: "",
      frequency: { value: 0 },
      connect: () => undefined,
      start: started,
      stop: () => undefined,
    });
    createGain = () => ({
      gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
      connect: () => undefined,
    });
  }
  vi.stubGlobal("AudioContext", FakeAudio);
  vi.stubGlobal("navigator", { vibrate });
  tick();
  expect(vibrate).toHaveBeenCalledWith(8);
  expect(started).toHaveBeenCalledOnce();
  // A device that refuses to vibrate still clicks.
  vi.stubGlobal("navigator", {
    vibrate: () => {
      throw new Error("refused");
    },
  });
  tick();
  expect(started).toHaveBeenCalledTimes(2);
});

// A stand-in for the page's observer: it keeps what it was asked to watch, and is fired
// by hand.
const observed = () => {
  const watching: Array<{ fire: () => void; node: Element | undefined; stopped: boolean }> = [];
  class Observer {
    readonly entry: (typeof watching)[number];
    constructor(callback: () => void) {
      this.entry = { fire: callback, node: undefined, stopped: false };
      watching.push(this.entry);
    }
    observe(node: Element) {
      this.entry.node = node;
    }
    disconnect() {
      this.entry.stopped = true;
    }
  }
  vi.stubGlobal("ResizeObserver", Observer);
  return watching;
};
const wide = (node: HTMLElement, width: number) =>
  Object.defineProperty(node, "clientWidth", { value: width, configurable: true });

it.effect("tells an element's width as it stands, and again only when it changes", () =>
  Effect.gen(function* () {
    const watching = observed();
    const node = element();
    wide(node, 312.4);
    const heard = yield* reading(widths(node), 3, () => {
      expect(watching.map((each) => each.node)).toEqual([node]);
      const [watch] = watching;
      // Resized by less than a pixel, or told of a size it already has: nothing new.
      wide(node, 312.2);
      watch!.fire();
      watch!.fire();
      wide(node, 342);
      watch!.fire();
      wide(node, 312);
      watch!.fire();
    });
    expect(heard).toEqual([312, 342, 312]);
    // Once nobody is reading, the page is no longer watched.
    expect(watching[0]!.stopped).toBe(true);
  }),
);

it.effect("tells the width once where the page cannot say when it changes", () =>
  Effect.gen(function* () {
    vi.stubGlobal("ResizeObserver", undefined);
    const node = element();
    wide(node, 200);
    expect(yield* reading(widths(node), 1, () => undefined)).toEqual([200]);
  }),
);
