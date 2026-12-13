import { Effect } from "effect";
import type { PatchCable } from "@opsydyn/effect-knobs";
import type { Blend } from "@mleko/webgpu";
import { openRackProgram } from "./rack-program";
import type { Milk, Screen } from "./rack-graph";
import type { BeatRate, BeatShape, BeatSource } from "./rack-beat";

// A test scene, as the triangle is: the Rack program on three bare screens, driven from the
// page by the browser tests and the three-preset measurement. Its Milks hear silence, or a
// steady level the page sets, and the heard time is whatever the page says, held or running.

const sizes: Readonly<Record<Screen, readonly [number, number]>> = {
  Main: [480, 270],
  "Monitor 1": [160, 90],
  "Monitor 2": [160, 90],
};

export const showRack = (status: HTMLOutputElement) =>
  Effect.gen(function* () {
    const row = yield* Effect.acquireRelease(
      Effect.sync(() => document.body.appendChild(document.createElement("div"))),
      (row) => Effect.sync(() => row.remove()),
    );
    const canvas = (screen: Screen) => {
      const it = row.appendChild(document.createElement("canvas"));
      const [width, height] = sizes[screen];
      it.style.width = `${width}px`;
      it.style.height = `${height}px`;
      it.setAttribute("aria-label", screen);
      return it;
    };
    const canvases = {
      Main: canvas("Main"),
      "Monitor 1": canvas("Monitor 1"),
      "Monitor 2": canvas("Monitor 2"),
    };
    let heard = 0,
      runningFrom: number | undefined,
      loud = 0;
    const silence = (pcm: Float32Array) => {
      pcm.fill(loud);
      return runningFrom === undefined ? heard : heard + (performance.now() - runningFrom) / 1000;
    };
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const program = yield* openRackProgram(canvases, silence, {
      reducedMotion: () => motion.matches,
    });
    Object.assign(window, {
      mlekoRack: {
        patch: (cables: ReadonlyArray<PatchCable>) => program.setPatch(cables),
        mix: (value: number) => program.setMix(value),
        blend: (mode: Blend) => program.setBlend(mode),
        tube: (screen: Screen, on: boolean) => program.setTube(screen, on),
        depth: (value: number) => program.setDepth(value),
        beat: (rate: BeatRate, shape: BeatShape) => program.setBeat({ rate, shape }),
        beats: (source: BeatSource) => program.setBeats(source),
        // The heard time, held at `seconds`, or running on from it.
        hear: (seconds: number, running = false) => {
          heard = seconds;
          runningFrom = running ? performance.now() : undefined;
        },
        level: (value: number) => {
          loud = value;
        },
        load: (milk: Milk, text: string) => Effect.runPromise(program.loadPreset(milk, text)),
        stats: program.stats,
      },
    });
    status.textContent = "Ready";
    yield* program.failure;
  });
