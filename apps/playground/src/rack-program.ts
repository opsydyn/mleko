import { Effect, Exit, Option, Scope, Semaphore } from "effect";
import {
  attachCanvas,
  openCathodeRay,
  openCompositor,
  type Blend,
  openDevice,
  openLayer,
  type Picture as Layered,
} from "@widmo/webgpu";
import type { PatchCable, PatchNormal } from "@opsydyn/effect-knobs";
import { openPresetLayer, presetFailure, type OutputPcm } from "./preset-layer";
import {
  milks,
  rackGraph,
  rackNormals,
  screens,
  type Hearing,
  type Milk,
  type Picture,
  type Screen,
} from "./rack-graph";
import {
  beatSignal,
  followLevel,
  onTheBeat,
  levelSignal,
  type BeatRate,
  type BeatShape,
  type BeatSource,
} from "./rack-beat";

// The Rack view's pictures: three Milks on one device, a Mix, and three screens. It is
// pulled from the screens: each frame steps only the Milks a screen reaches, each once.
// A Milk no screen reaches sleeps; when it wakes, its feedback history starts again.

const dissolveMs = 450;
const framePeriod = 1000 / 60;

/** What the Beat module shows: its lamp, and its output in quarters, for its socket's lamp. */
export interface BeatReading {
  readonly lit: boolean;
  readonly level: number;
}

interface RackOptions {
  /** Main cuts instead of dissolving, as the monitors always do. */
  readonly reducedMotion: () => boolean;
  /** Told, from the frame loop, each time what the Beat module shows changes. */
  readonly onBeat?: ((reading: BeatReading) => void) | undefined;
}

export const openRackProgram = (
  canvases: Readonly<Record<Screen, HTMLCanvasElement>>,
  read: OutputPcm,
  options: RackOptions,
) =>
  Effect.gen(function* () {
    const gpu = yield* openDevice();
    const contexts: Record<Screen, GPUCanvasContext> = {
      Main: yield* attachCanvas(gpu, canvases.Main),
      "Monitor 1": yield* attachCanvas(gpu, canvases["Monitor 1"]),
      "Monitor 2": yield* attachCanvas(gpu, canvases["Monitor 2"]),
    };
    const compositor = yield* openCompositor(gpu);
    const cathode = yield* openCathodeRay(gpu);
    const owner = yield* Effect.scope;
    // Every Milk draws at Main's size; the monitors show the same pictures, smaller.
    const target = {
      openLayer: (input: Parameters<typeof openLayer>[2]) =>
        openLayer({ ...gpu, context: contexts.Main }, canvases.Main, input),
      validateCandidate: compositor.validateCandidate,
    };
    // What each Milk hears, as the patch has it, and the line input when it is open.
    let hears: Record<Milk, Hearing> = { A: "Track", B: "Track", C: "Track" };
    let line: OutputPcm | undefined;
    const silence: OutputPcm = (pcm) => {
      pcm.fill(0);
      return 0;
    };
    const readers: Record<Hearing, () => OutputPcm> = {
      Track: () => read,
      Line: () => line ?? silence,
      Nothing: () => silence,
    };
    // The samples each Milk last read, for stats to measure: nothing is added per frame.
    const lastHeard: Record<Milk, Float32Array | undefined> = {
      A: undefined,
      B: undefined,
      C: undefined,
    };
    const hearing =
      (milk: Milk): OutputPcm =>
      (pcm) => {
        lastHeard[milk] = pcm;
        return readers[hears[milk]]()(pcm);
      };
    const loudestOf = (pcm: Float32Array | undefined) => {
      let most = 0;
      for (const sample of pcm ?? []) most = Math.max(most, Math.abs(sample));
      return most;
    };
    const makeScene = (milk: Milk, text?: string) =>
      openPresetLayer(target, hearing(milk), undefined, text);
    type Layer = Effect.Success<ReturnType<typeof makeScene>>;
    type Captured = ReturnType<typeof compositor.capture>;
    interface Slot {
      scene: Layer;
      scope: Scope.Closeable;
      readonly gate: Semaphore.Semaphore;
      revision: number;
      // A replaced preset dissolves out of its Milk, as a replaced deck's does.
      outgoing: Captured | undefined;
      started: number;
      awake: boolean;
      steps: number;
    }
    const initialSlot = (milk: Milk) =>
      Effect.gen(function* () {
        const scope = yield* Scope.fork(owner);
        const scene = yield* Scope.provide(makeScene(milk), scope);
        const gate = yield* Semaphore.make(1);
        return {
          scene,
          scope,
          gate,
          revision: 0,
          outgoing: undefined,
          started: 0,
          awake: true,
          steps: 0,
        } satisfies Slot;
      });
    const slots: Record<Milk, Slot> = {
      A: yield* initialSlot("A"),
      B: yield* initialSlot("B"),
      C: yield* initialSlot("C"),
    };
    let graph = rackGraph([]);
    let disco = false;
    // How many frames each screen has drawn: in Disco, the monitors' stop.
    const drawn: Record<Screen, number> = { Main: 0, "Monitor 1": 0, "Monitor 2": 0 };
    const awakeNow = () => (disco ? graph.onMain : graph.awake);
    let mix = 0;
    let blend: Blend = "Fade";
    // The Mix's fade input: what the Beat is set to, the beat it follows, and how far the
    // cable may move the fade from the fader.
    let beat: { rate: BeatRate; shape: BeatShape } = { rate: "Beat", shape: "Swing" };
    let beats: BeatSource = { spans: [], count: 1, downbeat: null };
    let depth = 1;
    // What the fade input reads each frame: the heard sound, and the Track's level from it.
    const heardPcm = new Float32Array(1600);
    let level = 0,
      levelAt = 0,
      signal = 0,
      faded = 0,
      beatOut = 0;
    let shownBeat: BeatReading = { lit: false, level: 0 };
    // Main dissolving from what it showed to what it shows now.
    let fade: { from: Captured; into: Captured; started: number } | undefined;
    let closed = false,
      running = false,
      frames = 0;
    let lastRefresh = 0,
      lastFrame = 0,
      deadline = 0,
      request = 0;
    const intervals = new Float64Array(3600);
    let samples = 0,
      longest = 0,
      repeated = 0;

    function layered(slot: Slot, now: number): Layered {
      const live = slot.scene.output() ?? compositor.blank.live;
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
    const side = (milk: Option.Option<Milk>, now: number) =>
      Option.match(milk, {
        onNone: () => compositor.blank,
        onSome: (it) => layered(slots[it], now),
      });
    function compose(view: GPUTextureView, picture: Picture, now: number) {
      switch (picture._tag) {
        case "Milk": {
          const shown = layered(slots[picture.milk], now);
          return compositor.draw(view, shown, shown, 0);
        }
        case "Mix":
          return compositor.draw(view, side(picture.a, now), side(picture.b, now), faded, blend);
        case "Nothing":
          return compositor.draw(view, compositor.blank, compositor.blank, 0);
      }
    }
    // Under reduced motion the Beat only swings: a Pulse or a Ramp would cut Main on the beat.
    const calmed = (shape: BeatShape): BeatShape => (options.reducedMotion() ? "Swing" : shape);
    // The Beat and the fade input read the same heard time and sound as the Milks, so a beat
    // lands on Main in the frame the Milks see it. With no beat found and no Track in the
    // fade, nothing is read.
    function beatFor() {
      const found = beats.spans.length > 0;
      if (!found && graph.fade !== "Track") {
        beatOut = 0;
        return told({ lit: false, level: 0 });
      }
      const heard = read(heardPcm);
      beatOut = beatSignal(beats, heard, beat.rate, calmed(beat.shape));
      told({ lit: onTheBeat(beats, heard), level: Math.round(beatOut * 4) / 4 });
    }
    function told(reading: BeatReading) {
      if (reading.lit === shownBeat.lit && reading.level === shownBeat.level) return;
      shownBeat = reading;
      options.onBeat?.(reading);
    }
    function inputAt(now: number) {
      if (graph.fade === "Nothing") return 0;
      if (graph.fade === "Beat") return beatOut;
      level = followLevel(level, heardPcm, levelAt === 0 ? 0 : now - levelAt);
      levelAt = now;
      return levelSignal(level);
    }
    // The fade drawn this frame: the fader, moved by half the depth times the input.
    function fadeFor(now: number) {
      beatFor();
      signal = inputAt(now);
      faded = Math.max(0, Math.min(1, mix + (depth * signal) / 2));
    }
    // Main as it stands: its picture, or partway through dissolving into it.
    function paintMain(view: GPUTextureView, now: number) {
      if (!fade) return compose(view, graph.screens.Main, now);
      const fraction = options.reducedMotion()
        ? 1
        : Math.min(1, Math.max(0, (now - fade.started) / dissolveMs));
      if (fraction === 1) {
        fade.from.dispose();
        fade.into.dispose();
        fade = undefined;
        return compose(view, graph.screens.Main, now);
      }
      compose(fade.into.view, graph.screens.Main, now);
      const shown = { previous: fade.from.view, live: fade.into.view, fraction };
      compositor.draw(view, shown, shown, 0);
    }
    // TUBES. A screen switched to a television draws its picture off screen, then shows it
    // through the tube, which warms up over most of a second, unless motion is reduced.
    const tubes: Record<Screen, number | undefined> = {
      Main: undefined,
      "Monitor 1": undefined,
      "Monitor 2": undefined,
    };
    const warmUp = 900;
    function onScreen(screen: Screen, paint: (view: GPUTextureView) => void, now: number) {
      const view = contexts[screen].getCurrentTexture().createView();
      const since = tubes[screen];
      if (since === undefined) return paint(view);
      const still = options.reducedMotion();
      const canvas = canvases[screen];
      cathode.paint(screen, view, canvas.width, canvas.height, paint, {
        time: now / 1000,
        warm: still ? 1 : (now - since) / warmUp,
        still,
      });
    }
    /** Shows a screen as an old television does, or plainly again. */
    function setTube(screen: Screen, on: boolean) {
      if (on === (tubes[screen] !== undefined)) return;
      tubes[screen] = on ? performance.now() : undefined;
      if (!on) cathode.forget(screen);
    }
    // A monitor draws at its own size.
    function fit(canvas: HTMLCanvasElement) {
      const width = Math.round(canvas.clientWidth * devicePixelRatio),
        height = Math.round(canvas.clientHeight * devicePixelRatio);
      if (!width || !height) return false;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      return true;
    }
    function draw(now: number) {
      try {
        for (const milk of milks) {
          const slot = slots[milk];
          const awake = awakeNow().includes(milk);
          if (awake && !slot.awake) slot.scene.reset();
          slot.awake = awake;
          if (!awake) continue;
          slot.scene.step();
          slot.steps++;
        }
        fadeFor(now);
        onScreen("Main", (into) => paintMain(into, now), now);
        drawn.Main++;
        for (const screen of screens)
          if (screen !== "Main" && !disco && fit(canvases[screen])) {
            onScreen(screen, (into) => compose(into, graph.screens[screen], now), now);
            drawn[screen]++;
          }
        frames++;
        return true;
      } catch (cause) {
        pause();
        gpu.fail({ _tag: "Surface", message: String(cause) });
        return false;
      }
    }
    function frame(now: number) {
      if (!running || closed) return;
      const main = canvases.Main;
      if (main.clientWidth && main.clientHeight) {
        // Follow a nominal 60 Hz display even when its hardware clock runs slightly fast.
        const nativeCadence = lastRefresh !== 0 && Math.abs(now - lastRefresh - framePeriod) < 1;
        lastRefresh = now;
        if (nativeCadence || now >= deadline - 1) {
          if (!draw(now)) return;
          if (lastFrame) {
            const elapsed = now - lastFrame;
            intervals[samples++ % intervals.length] = elapsed;
            longest = Math.max(longest, elapsed);
            if (elapsed >= 25) repeated++;
          }
          lastFrame = now;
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

    /**
     * Shows what the patch now sends to each screen, with the defaults between the modules
     * in the rack. A change on Main dissolves into it.
     */
    function setPatch(
      cables: ReadonlyArray<PatchCable>,
      normals: ReadonlyArray<PatchNormal> = rackNormals,
    ) {
      if (closed) return;
      const next = rackGraph(cables, normals);
      const main = canvases.Main;
      const changed = !samePicture(next.screens.Main, graph.screens.Main);
      if (changed && running && frames > 0 && !options.reducedMotion()) {
        const now = performance.now();
        const from = compositor.capture(main.width, main.height, (view) => paintMain(view, now));
        fade?.from.dispose();
        fade?.into.dispose();
        fade = {
          from,
          into: compositor.capture(main.width, main.height, () => {}),
          started: now,
        };
      }
      graph = next;
      hears = { ...next.hears };
    }

    /**
     * Disco: only Main draws, so a Milk that reaches only a monitor sleeps and Main has the
     * whole frame.
     */
    function setDisco(on: boolean) {
      disco = on;
    }
    /** The line input, open, for the Milks patched to hear it; until then they hear silence. */
    function setLine(input: OutputPcm | undefined) {
      line = input;
    }

    const install = (milk: Milk, text: string, revision: number, scope: Scope.Closeable) =>
      Effect.gen(function* () {
        const slot = slots[milk];
        if (closed || slot.revision !== revision) return false;
        const scene = yield* Scope.provide(makeScene(milk, text), scope);
        if (closed || slot.revision !== revision) return false;
        const now = performance.now();
        const main = canvases.Main;
        const outgoing = yield* Effect.try({
          try: () =>
            running && slot.awake && slot.scene.output()
              ? compositor.capture(main.width, main.height, (view) => {
                  const shown = layered(slot, now);
                  compositor.draw(view, shown, shown, 0);
                })
              : undefined,
          catch: presetFailure,
        });
        const previousScope = slot.scope;
        slot.outgoing?.dispose();
        slot.outgoing = outgoing;
        slot.started = now;
        slot.scope = scope;
        slot.scene = scene;
        yield* Scope.close(previousScope, Exit.void);
        return true;
      });
    /** Loads a preset into a Milk. One that fails leaves the Milk's preset running. */
    const loadPreset = (milk: Milk, text: string) =>
      Effect.suspend(() => {
        const slot = slots[milk];
        const revision = ++slot.revision;
        return slot.gate.withPermit(
          Effect.acquireUseRelease(
            Scope.fork(owner),
            (scope) => install(milk, text, revision, scope),
            (scope) => (slot.scope === scope ? Effect.void : Scope.close(scope, Exit.void)),
          ),
        );
      });
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        closed = true;
        pause();
        for (const milk of milks) slots[milk].outgoing?.dispose();
        fade?.from.dispose();
        fade?.into.dispose();
      }),
    );
    resume();
    return {
      pause,
      resume,
      setPatch,
      setLine,
      setDisco,
      setTube,
      setMix: (value: number) => {
        if (Number.isFinite(value)) mix = Math.max(0, Math.min(1, value));
      },
      /** How the Mix lays B onto A. A change shows on the next frame, as the fader's does. */
      setBlend: (next: Blend) => {
        blend = next;
      },
      /** How far the fade input may move the fade from the fader, from 0 to 1. */
      setDepth: (value: number) => {
        if (Number.isFinite(value)) depth = Math.max(0, Math.min(1, value));
      },
      /** The Beat module's rate and shape. */
      setBeat: (next: { readonly rate: BeatRate; readonly shape: BeatShape }) => {
        beat = { rate: next.rate, shape: next.shape };
      },
      /** The beat the Beat follows: deck A's, as DJ mode keeps it. */
      setBeats: (next: BeatSource) => {
        beats = next;
      },
      loadPreset,
      failure: gpu.failure,
      stats: () => ({
        frames,
        running,
        width: canvases.Main.width,
        height: canvases.Main.height,
        awake: [...awakeNow()],
        disco,
        drawn: { ...drawn },
        tubes: screens.filter((screen) => tubes[screen] !== undefined),
        // What each Milk hears, and the loudest of what it last read.
        hears: { ...hears },
        heard: {
          A: loudestOf(lastHeard.A),
          B: loudestOf(lastHeard.B),
          C: loudestOf(lastHeard.C),
        },
        steps: { A: slots.A.steps, B: slots.B.steps, C: slots.C.steps },
        fading: fade !== undefined,
        // What moves the Mix's fade, what it reads now, and the fade it gave Main.
        fade: { source: graph.fade, signal, amount: faded },
        beat: { ...shownBeat, signal: beatOut },
        longest,
        repeated,
        samples,
        // Oldest first: the last minute's worth, counted back from the latest.
        intervals: Array.from(
          { length: Math.min(samples, intervals.length) },
          (_, i) =>
            intervals[(samples - Math.min(samples, intervals.length) + i) % intervals.length]!,
        ),
      }),
    };
  });

const samePicture = (a: Picture, b: Picture) => JSON.stringify(a) === JSON.stringify(b);
