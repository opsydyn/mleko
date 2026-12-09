import { Effect } from "effect";
import { BrowserHost } from "effect/ui/html";
import { SlotStatus } from "@opsydyn/effect-knobs";
import { openRackProgram } from "./rack-program";
import { screens, type Milk, type Screen } from "./rack-graph";
import { isTv, normalsIn } from "./rack-shelf";
import {
  discoAfter,
  emptyRackProps,
  firstRack,
  RackEvent,
  RackView,
  type RackProps,
} from "./rack-view";

// A test scene: the Rack view over the Rack program, with no track. Its patch and Mix
// drive the screens and its Milks take presets; what it asks of the track is only logged.

export const showRackView = (status: HTMLOutputElement) =>
  Effect.gen(function* () {
    const host = yield* Effect.acquireRelease(
      Effect.sync(() => document.body.appendChild(document.createElement("div"))),
      (host) => Effect.sync(() => host.remove()),
    );
    // The playground's own picture has no part in this scene.
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        const own = document.querySelector<HTMLCanvasElement>("#playground canvas");
        own?.style.setProperty("display", "none");
        return own;
      }),
      (own) => Effect.sync(() => own?.style.removeProperty("display")),
    );
    const canvas = (screen: Screen) => {
      const it = document.createElement("canvas");
      it.style.cssText = "display:block;width:100%;height:100%";
      it.setAttribute("aria-label", `${screen} picture`);
      return it;
    };
    const canvases = {
      Main: canvas("Main"),
      "Monitor 1": canvas("Monitor 1"),
      "Monitor 2": canvas("Monitor 2"),
    };
    // The canvases go in their screens before the program sizes them.
    let props: RackProps = { ...emptyRackProps, running: true };
    const asked: Array<string> = [];
    Object.assign(window, { widmoRackView: { asked } });
    let view: { setProps(props: RackProps): void } | undefined;
    const show = (next: RackProps) => {
      props = next;
      view?.setProps(props);
    };
    const silence = (pcm: Float32Array) => {
      pcm.fill(0);
      return 0;
    };
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const program = yield* openRackProgram(canvases, silence, {
      reducedMotion: () => motion.matches,
    });
    program.setMix(firstRack.mix);
    const loadInto = (milk: Milk, file: File) =>
      Effect.gen(function* () {
        const held = props.presets[milk];
        show({
          ...props,
          presets: {
            ...props.presets,
            [milk]: SlotStatus.Reading({ step: "reading", name: file.name }),
          },
        });
        const text = yield* Effect.promise(() => file.text());
        const outcome = yield* program.loadPreset(milk, text).pipe(
          Effect.match({
            onSuccess: () => SlotStatus.Loaded({ name: file.name }),
            // The Milk keeps its preset; its slot says why the new one was refused.
            onFailure: (error) =>
              SlotStatus.Failed({
                reason: error.message,
                ...(held._tag === "Loaded" ? { held: held.name } : {}),
              }),
          }),
        );
        show({ ...props, presets: { ...props.presets, [milk]: outcome } });
      });
    // What the view last set: its cables, and the modules in it, whose defaults are in force.
    let cables_ = firstRack.cables,
      rows_ = firstRack.rows;
    const mounted = yield* BrowserHost.mountEffect(RackView, props, host, {
      onEmit: (event) => {
        asked.push(event._tag);
        RackEvent.match(event, {
          Patch: ({ cables }) => {
            cables_ = cables;
            program.setPatch(cables, normalsIn(rows_));
          },
          Mix: ({ value }) => program.setMix(value),
          Blend: ({ mode }) => program.setBlend(mode),
          Lists: () => undefined,
          Tv: ({ choice }) => {
            for (const screen of screens) program.setTube(screen, isTv(choice, screen));
          },
          Depth: ({ value }) => program.setDepth(value),
          Beat: (beat) => program.setBeat(beat),
          Preset: ({ milk, files }) => {
            const file = files[0];
            if (file) Effect.runFork(loadInto(milk, file));
          },
          // No fullscreen here: the scene shows Disco as the window would, to look at.
          Disco: ({ move }) => show({ ...props, disco: discoAfter(props.disco, move) }),
          Arranged: ({ rows }) => {
            rows_ = rows;
            program.setPatch(cables_, normalsIn(rows));
          },
          Reset: () => {
            cables_ = firstRack.cables;
            rows_ = firstRack.rows;
            program.setPatch(firstRack.cables);
            program.setMix(firstRack.mix);
            program.setBlend(firstRack.blend);
            program.setDepth(firstRack.depth);
            program.setBeat({ rate: firstRack.rate, shape: firstRack.shape });
          },
          Track: () => undefined,
          Transport: () => undefined,
          Seek: () => undefined,
        });
      },
    });
    view = mounted;
    for (const screen of screens)
      host.querySelector(`[data-screen-slot="${screen}"]`)!.append(canvases[screen]);
    status.textContent = "Ready";
    yield* program.failure;
  });
