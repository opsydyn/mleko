import { Effect, type Scope } from "effect";
import { Renderer } from "effect/ui";
import { builtIn, firstLightInput, importMilk, VisualScene, waveStyle } from "@widmo/visuals";
import { GpuTarget, makeHost } from "@widmo/ui-webgpu";
import type { FrameInput, Stage } from "@widmo/webgpu";

// A preset built into a layer drawn off screen, warmed and checked before anyone sees it.
// DJ mode's decks and the Rack view's Milks are each one.

/** Fills interleaved stereo and returns the audible transport position. */
export type OutputPcm = (samples: Float32Array) => number;

export const presetFailure = (cause: unknown) => ({
  _tag: "Preset" as const,
  message: String(cause),
});

interface Layer {
  reconcile(stages: readonly Stage[]): void;
  prepare(stages: readonly Stage[]): Promise<void>;
  step(): void;
  output(): GPUTextureView | undefined;
}

/** Where a layer is drawn: a device to open it on, and a way to check it there. */
interface LayerTarget<L extends Layer, E> {
  readonly openLayer: (input: FrameInput) => Effect.Effect<L, E, Scope.Scope>;
  readonly validateCandidate: (warm: () => void) => Effect.Effect<void, E>;
}

/** The built-in preset, or `text` imported. A preset that fails says why. */
export const openPresetLayer = <L extends Layer, E>(
  target: LayerTarget<L, E>,
  read: OutputPcm,
  zoom: (() => number) | undefined,
  text?: string,
) =>
  Effect.gen(function* () {
    const imported = yield* Effect.try({
      try: () =>
        text === undefined
          ? { kind: "stereo" as const, preset: builtIn }
          : importMilk(text, () => read, zoom),
      catch: presetFailure,
    });
    const props =
      imported.kind === "graph"
        ? imported.scene
        : {
            ...waveStyle(imported.preset),
            input: firstLightInput(undefined, "none", {
              preset: imported.preset,
              readPcm: read,
              get zoomTrim() {
                return zoom?.();
              },
            }),
          };
    const layer = yield* target.openLayer(props.input);
    let ordered: readonly Stage[] = [];
    const { host, container } = makeHost(
      () => {},
      (stages) => {
        ordered = stages;
      },
    );
    yield* Renderer.mount(VisualScene, props, container).pipe(
      Effect.provide(Renderer.layer(host)),
      Effect.provideService(GpuTarget, { kind: "WidmoGpuTarget" }),
    );
    yield* Effect.tryPromise({ try: () => layer.prepare(ordered), catch: presetFailure });
    yield* target.validateCandidate(() => {
      layer.reconcile(ordered);
      layer.step();
      if (!layer.output()) throw new Error("No rendered frame for preset");
    });
    return layer;
  });
