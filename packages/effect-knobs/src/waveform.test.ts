import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { envelope, Seek, Waveform, WaveformEvent, waveformPath } from "./waveform.ts";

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
