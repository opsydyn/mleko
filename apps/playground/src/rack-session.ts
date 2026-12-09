import { Effect, Exit, Scope, Semaphore } from "effect";
import { BrowserHost } from "effect/ui/html";
import { SlotStatus } from "@opsydyn/effect-knobs";
import { openRackProgram } from "./rack-program";
import { milks, screens, type Milk, type Screen } from "./rack-graph";
import { emptyRackProps, RackEvent, RackView, type RackProps } from "./rack-view";
import { sleeveStatus, trackStatus, trackTitle, type ShownTags } from "./track-load";
import type { TrackLoad } from "./track-load";
import firstLight from "../../../verification/fixtures/first-light.milk?raw";

type Transport = Extract<typeof RackEvent.Type, { readonly _tag: "Transport" }>["action"];
type RackProgram = Effect.Success<ReturnType<typeof openRackProgram>>;

/** What the Rack's Track module shows of deck A: the Player's own readings. */
interface TrackReadings {
  readonly track: string;
  readonly tags: ShownTags;
  readonly load: TrackLoad;
  readonly playing: boolean;
  readonly span: string;
  readonly progress: number;
  readonly low: ReadonlyArray<number>;
  readonly high: ReadonlyArray<number>;
  readonly left: number;
  readonly right: number;
}

/** The Track module's part of the view's props, from deck A as the Player reads it. */
const trackProps = (now: TrackReadings) => ({
  title: now.track ? trackTitle(now.track, now.tags) : "",
  sleeve: sleeveStatus(now.load, now.track, now.tags),
  disc: trackStatus(now.load, now.track),
  playing: now.playing,
  position: now.span,
  progress: now.progress,
  low: now.low,
  high: now.high,
  left: now.left,
  right: now.right,
});

/**
 * The Rack view in the running session. It opens the first time it is shown: three
 * screens on one device, each Milk hearing deck A. Its Track module is deck A, driven by
 * the Player's own actions, so a track keeps playing across Player, DJ and Rack.
 */
export const mountRack = (api: {
  readonly host: HTMLElement;
  /** Deck A's audio, as the Player's picture hears it; returns its place in the track. */
  read(pcm: Float32Array): number;
  readings(): TrackReadings;
  transport(action: Transport): void;
  seek(position: number): void;
  loadTrack(file: File): void;
  /** The preset deck A plays, which Milk A opens on. */
  presetA(): { readonly name: string; readonly text: string } | undefined;
  status(text: string): void;
}) =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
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
    let program: RackProgram | undefined,
      shown = false,
      cables: ReadonlyArray<{ readonly from: string; readonly to: string }> = [],
      mix = 0,
      presets: RackProps["presets"] = emptyRackProps.presets;
    const texts: Partial<Record<Milk, string>> = {};
    let view: { setProps(props: RackProps): void } | undefined;
    const refresh = () =>
      view?.setProps({
        ...trackProps(api.readings()),
        presets,
        running: shown && program !== undefined,
      });
    const setPreset = (milk: Milk, status: SlotStatus) => {
      presets = { ...presets, [milk]: status };
      refresh();
    };
    // A preset that fails leaves the Milk's last one running; its slot says why.
    const install = (p: RackProgram, milk: Milk, name: string, text: string) => {
      const held = presets[milk];
      return p.loadPreset(milk, text).pipe(
        Effect.match({
          onSuccess: () => {
            texts[milk] = text;
            setPreset(milk, SlotStatus.Loaded({ name }));
          },
          onFailure: (error) =>
            setPreset(
              milk,
              SlotStatus.Failed({
                reason: error.message,
                ...(held._tag === "Loaded" ? { held: held.name } : {}),
              }),
            ),
        }),
      );
    };
    const loadInto = (milk: Milk, file: File) =>
      Effect.gen(function* () {
        setPreset(milk, SlotStatus.Reading({ step: "reading", name: file.name }));
        const text = yield* Effect.promise(() => file.text());
        if (program) yield* install(program, milk, file.name, text);
      });
    const launch = (job: Effect.Effect<void>) => Effect.runFork(Effect.forkIn(job, scope));
    const mount = Effect.fn("Rack.mount")(function* () {
      const mounted = yield* BrowserHost.mountEffect(RackView, emptyRackProps, api.host, {
        onEmit: (event) =>
          RackEvent.match(event, {
            Patch: (patch) => {
              cables = patch.cables;
              program?.setPatch(cables);
            },
            Mix: ({ value }) => {
              mix = value;
              program?.setMix(value);
            },
            Transport: ({ action }) => api.transport(action),
            Seek: ({ position }) => api.seek(position),
            Track: ({ files }) => {
              const file = files[0];
              if (file) api.loadTrack(file);
            },
            Preset: ({ milk, files }) => {
              const file = files[0];
              if (file) launch(loadInto(milk, file));
            },
          }),
      });
      // The canvases go in their screens before the program sizes them.
      for (const screen of screens)
        api.host.querySelector(`[data-screen-slot="${screen}"]`)!.append(canvases[screen]);
      return mounted;
    });
    const mountView = yield* Effect.cached(Scope.provide(mount(), scope));
    // A lost device ends the program; the next visit to the Rack opens another.
    const lost = Effect.fn("Rack.lost")(function* (
      p: RackProgram,
      own: Scope.Closeable,
      why: string,
    ) {
      if (program === p) program = undefined;
      api.status("Rack pictures lost · select Rack to reconnect · " + why);
      refresh();
      yield* Scope.close(own, Exit.void);
    });
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const lock = yield* Semaphore.make(1);
    // Opens the program on its own scope, which a lost device closes, so the next visit
    // opens it again.
    const open = Effect.fn("Rack.open")(function* () {
      if (program) return program;
      view = yield* mountView;
      const own = yield* Scope.fork(scope);
      const p = yield* Scope.provide(
        openRackProgram(canvases, (pcm) => api.read(pcm), { reducedMotion: () => motion.matches }),
        own,
      ).pipe(Effect.onError(() => Scope.close(own, Exit.void)));
      p.setPatch(cables);
      p.setMix(mix);
      // Milk A opens on deck A's preset; a Milk that has had one keeps it.
      const a = api.presetA();
      for (const milk of milks) {
        const held = presets[milk];
        const deckA = milk === "A" ? a : undefined;
        const text = texts[milk] ?? deckA?.text ?? firstLight;
        const name = held._tag === "Loaded" ? held.name : (deckA?.name ?? "First Light.milk");
        yield* install(p, milk, name, text);
      }
      program = p;
      launch(Effect.catch(p.failure, (error) => lost(p, own, error.message)));
      return p;
    });
    const polling = yield* Effect.cached(
      Effect.acquireRelease(
        Effect.sync(() =>
          window.setInterval(() => {
            if (shown) refresh();
          }, 100),
        ),
        (id) => Effect.sync(() => clearInterval(id)),
      ).pipe(Scope.provide(scope)),
    );
    const show = Effect.fn("Rack.show")(function* () {
      const p = yield* open();
      yield* polling;
      shown = true;
      p.resume();
      refresh();
    });
    return {
      /** Opens the Rack the first time, and runs its pictures. */
      enter: lock.withPermit(show()),
      /** Pauses the Rack's pictures while another view is shown. */
      leave() {
        shown = false;
        program?.pause();
        refresh();
      },
      stats: () => program?.stats(),
    };
  });
