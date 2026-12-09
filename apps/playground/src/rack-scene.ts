import { Effect } from "effect";
import type { PatchCable } from "@opsydyn/effect-knobs";
import type { Blend } from "@widmo/webgpu";
import { openRackProgram } from "./rack-program";
import type { Milk, Screen } from "./rack-graph";

// A test scene, as the triangle is: the Rack program on three bare screens, driven from the
// page by the browser tests and the three-preset measurement. Its Milks hear silence.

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
    const silence = (pcm: Float32Array) => {
      pcm.fill(0);
      return 0;
    };
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const program = yield* openRackProgram(canvases, silence, {
      reducedMotion: () => motion.matches,
    });
    Object.assign(window, {
      widmoRack: {
        patch: (cables: ReadonlyArray<PatchCable>) => program.setPatch(cables),
        mix: (value: number) => program.setMix(value),
        blend: (mode: Blend) => program.setBlend(mode),
        load: (milk: Milk, text: string) => Effect.runPromise(program.loadPreset(milk, text)),
        stats: program.stats,
      },
    });
    status.textContent = "Ready";
    yield* program.failure;
  });
