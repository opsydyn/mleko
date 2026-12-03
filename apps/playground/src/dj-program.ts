import { Effect, Exit, Scope, Semaphore } from "effect";
import { Renderer } from "effect/ui";
import { builtIn, firstLightInput, importMilk, VisualScene, waveStyle } from "@widmo/visuals";
import { GpuTarget, makeHost } from "@widmo/ui-webgpu";
import { openGraphMixer, type Stage } from "@widmo/webgpu";

type Deck = "A" | "B";
type OutputPcm = (samples: Float32Array) => number;
const presetFailure = (cause: unknown) => ({ _tag: "Preset" as const, message: String(cause) });

/** A deck's PCM reader fills interleaved stereo and returns its audible transport position. */
export const openDjProgram = (
  canvas: HTMLCanvasElement,
  readers: Record<Deck, OutputPcm>,
  mixAtOutput?: () => number,
  zoomA?: () => number,
) =>
  Effect.gen(function* () {
    const mixer = yield* openGraphMixer(canvas);
    const owner = yield* Effect.scope;
    let closed = false;
    const makeScene = (deck: Deck, text?: string) =>
      Effect.gen(function* () {
        const read = readers[deck];
        const zoom = deck === "A" ? zoomA : undefined;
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
        const layer = yield* mixer.openLayer(props.input);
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
        yield* mixer.validateCandidate(() => {
          layer.reconcile(ordered);
          layer.step();
          if (!layer.output()) throw new Error("No rendered frame for preset");
        });
        return layer;
      });

    type Layer = Effect.Success<ReturnType<typeof makeScene>>;
    type Snapshot = ReturnType<typeof mixer.snapshot>;
    interface Slot {
      scene: Layer;
      scope: Scope.Closeable;
      readonly gate: Semaphore.Semaphore;
      revision: number;
      outgoing: Snapshot | undefined;
      started: number;
    }
    const initialSlot = (deck: Deck) =>
      Effect.gen(function* () {
        const scope = yield* Scope.fork(owner);
        const scene = yield* Scope.provide(makeScene(deck), scope);
        const gate = yield* Semaphore.make(1);
        return { scene, scope, gate, revision: 0, outgoing: undefined, started: 0 } satisfies Slot;
      });
    const slots: Record<Deck, Slot> = { A: yield* initialSlot("A"), B: yield* initialSlot("B") };
    let mix = 0;
    let frames = 0,
      running = false;
    let lastRefresh = 0,
      lastFrame = 0,
      deadline = 0,
      request = 0;
    const intervals = new Float64Array(3600);
    let samples = 0,
      longest = 0,
      repeated = 0;
    const dissolveMs = 450;
    const framePeriod = 1000 / 60;

    function picture(slot: Slot, now: number) {
      const live = slot.scene.output()!;
      let fraction = 1;
      if (slot.outgoing) {
        fraction = Math.min(1, Math.max(0, (now - slot.started) / dissolveMs));
        if (fraction === 1) {
          slot.outgoing.dispose();
          slot.outgoing = undefined;
        }
      }
      return { previous: slot.outgoing?.view ?? live, live, fraction };
    }
    function present(now: number) {
      const audibleMix = mixAtOutput?.() ?? mix;
      mixer.present(
        picture(slots.A, now),
        picture(slots.B, now),
        Number.isFinite(audibleMix) ? Math.min(1, Math.max(0, audibleMix)) : mix,
      );
      frames++;
    }
    function draw(now: number, advanceB: boolean) {
      try {
        slots.A.scene.step();
        if (advanceB) slots.B.scene.step();
        present(now);
        return true;
      } catch (cause) {
        pause();
        mixer.fail(cause);
        return false;
      }
    }
    function frame(now: number) {
      if (!running || closed) return;
      if (canvas.clientWidth && canvas.clientHeight) {
        // Follow a nominal 60 Hz display even when its hardware clock runs slightly fast.
        const nativeCadence = lastRefresh !== 0 && Math.abs(now - lastRefresh - framePeriod) < 1;
        lastRefresh = now;
        if (nativeCadence || now >= deadline - 1) {
          if (!draw(now, true)) return;
          if (lastFrame) {
            const elapsed = now - lastFrame;
            intervals[samples++ % intervals.length] = elapsed;
            longest = Math.max(longest, elapsed);
            if (elapsed >= 25) repeated++;
          }
          lastFrame = now;
          // On faster displays keep the 60 Hz phase across callbacks. Rebase after a stall.
          deadline =
            nativeCadence || !deadline || now >= deadline + framePeriod - 1
              ? now + framePeriod
              : deadline + framePeriod;
        }
      } else {
        lastRefresh = lastFrame = deadline = 0;
      }
      request = requestAnimationFrame(frame);
    }
    function resume() {
      if (closed || running) return;
      running = true;
      request = requestAnimationFrame(frame);
    }
    function pause() {
      running = false;
      cancelAnimationFrame(request);
      lastRefresh = lastFrame = deadline = 0;
    }
    function step() {
      if (!closed && canvas.clientWidth && canvas.clientHeight) draw(performance.now(), false);
    }
    function reset() {
      if (closed) return;
      slots.A.outgoing?.dispose();
      slots.A.outgoing = undefined;
      slots.A.scene.reset();
      frames = samples = longest = repeated = lastRefresh = lastFrame = deadline = 0;
    }

    const install = (deck: Deck, text: string, revision: number, scope: Scope.Closeable) =>
      Effect.gen(function* () {
        const slot = slots[deck];
        if (closed || slot.revision !== revision) return false;
        const scene = yield* Scope.provide(makeScene(deck, text), scope);
        if (closed || slot.revision !== revision) return false;
        const now = performance.now();
        const outgoing = yield* Effect.try({
          try: () =>
            running && slot.scene.output() ? mixer.snapshot(picture(slot, now)) : undefined,
          catch: presetFailure,
        });
        const previousScope = slot.scope;
        slot.outgoing?.dispose();
        slot.outgoing = outgoing;
        slot.started = now;
        slot.scope = scope;
        slot.scene = scene;
        yield* Scope.close(previousScope, Exit.void);
        if (!running && !closed && slots.A.scene.output() && slots.B.scene.output()) {
          // A stopped Player shows the prepared frame immediately, without starting its clock.
          yield* Effect.try({ try: () => present(now), catch: presetFailure });
        }
        return true;
      });
    const loadPreset = (deck: Deck, text: string) =>
      Effect.suspend(() => {
        const slot = slots[deck];
        const revision = ++slot.revision;
        return slot.gate.withPermit(
          Effect.acquireUseRelease(
            Scope.fork(owner),
            (scope) => install(deck, text, revision, scope),
            (scope) => (slot.scope === scope ? Effect.void : Scope.close(scope, Exit.void)),
          ),
        );
      });
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        closed = true;
        pause();
        slots.A.outgoing?.dispose();
        slots.B.outgoing?.dispose();
      }),
    );
    resume();
    return {
      pause,
      resume,
      step,
      reset,
      setMix: (value: number) => {
        if (Number.isFinite(value)) mix = Math.max(0, Math.min(1, value));
      },
      loadPreset,
      failure: mixer.failure,
      stats: () => ({
        tick: frames,
        running,
        width: canvas.width,
        height: canvas.height,
        longest,
        repeated,
        samples,
        intervals: Array.from(intervals.subarray(0, Math.min(samples, intervals.length))),
      }),
    };
  });
