import { Effect, Exit, Scope, Semaphore } from "effect";
import { BrowserHost } from "effect/ui/html";
import { maxMilkBytes } from "@widmo/visuals";
import { openRackProgram, type BeatReading } from "./rack-program";
import type { BeatSource } from "./rack-beat";
import { milks, screens, type Milk, type Screen } from "./rack-graph";
import { emptyRackProps, firstRack, RackEvent, RackView, type RackProps } from "./rack-view";
import { presetLoads, presetStatus } from "./preset-load";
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
  /** Deck A's beat, as DJ mode keeps it: followed, counted and with its downbeat. */
  beats(): BeatSource;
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
      mix = firstRack.mix;
    // The Mix's blend and fade depth, and the Beat's rate and shape, as the view last set them.
    let blend = firstRack.blend,
      depth = firstRack.depth,
      beat = { rate: firstRack.rate, shape: firstRack.shape };
    // Each Milk's preset: the name it plays and its text, kept to open it again with.
    const playing: Partial<Record<Milk, { readonly name: string; readonly text: string }>> = {};
    // What each Milk's slot shows of its latest load, timed as the DJ's ports are.
    const ports = presetLoads<Milk>(() => refresh());
    yield* Effect.addFinalizer(() => Effect.sync(() => ports.dispose()));
    // A newer load into a Milk makes an older one's outcome moot.
    const turns: Record<Milk, number> = { A: 0, B: 0, C: 0 };
    const slotOf = (milk: Milk) => presetStatus(playing[milk]?.name ?? "", ports.of(milk));
    let view: { setProps(props: RackProps): void } | undefined;
    // What the Beat shows, as the program last told it.
    let beatShown: BeatReading = { lit: false, level: 0 };
    const refresh = () => {
      // A new track, or a beat counted or bars set in DJ mode, reaches the Beat here.
      const beats = api.beats();
      program?.setBeats(beats);
      view?.setProps({
        ...trackProps(api.readings()),
        presets: { A: slotOf("A"), B: slotOf("B"), C: slotOf("C") },
        running: shown && program !== undefined,
        beatFound: beats.spans.length > 0,
        onBeat: beatShown.lit,
        beatLevel: beatShown.level,
      });
    };
    // A refused preset leaves the Milk playing its last; its slot and the status say why.
    const refuse = (milk: Milk, name: string, reason: string) => {
      ports.fail(milk, name + ": " + reason);
      api.status(`Milk ${milk} · ${name} · ${reason}`);
    };
    const install = (p: RackProgram, milk: Milk, name: string, text: string, turn: number) =>
      p.loadPreset(milk, text).pipe(
        Effect.match({
          onSuccess: () => {
            if (turn !== turns[milk]) return;
            playing[milk] = { name, text };
            ports.done(milk);
          },
          onFailure: (error) => {
            if (turn === turns[milk]) refuse(milk, name, error.message);
          },
        }),
      );
    const loadInto = Effect.fn("Rack.loadPreset")(function* (milk: Milk, file: File) {
      const turn = ++turns[milk];
      ports.reach(milk, file.name, "reading");
      if (!/\.milk$/i.test(file.name)) return refuse(milk, file.name, "Choose a .milk preset");
      if (file.size > maxMilkBytes) return refuse(milk, file.name, "Preset exceeds 256 KiB");
      const text = yield* Effect.promise(() => file.text());
      if (turn !== turns[milk]) return;
      ports.reach(milk, file.name, "compiling");
      if (!program) return refuse(milk, file.name, "Select Rack to reconnect the pictures");
      yield* install(program, milk, file.name, text, turn);
      if (turn === turns[milk] && playing[milk]?.text === text)
        api.status(`Milk ${milk} loaded ${file.name}`);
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
            Blend: ({ mode }) => {
              blend = mode;
              program?.setBlend(mode);
            },
            Depth: ({ value }) => {
              depth = value;
              program?.setDepth(value);
            },
            Beat: ({ rate, shape }) => {
              beat = { rate, shape };
              program?.setBeat(beat);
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
        openRackProgram(canvases, (pcm) => api.read(pcm), {
          reducedMotion: () => motion.matches,
          // The Beat's lamp changes with the beat, faster than the view's poll.
          onBeat: (reading) => {
            beatShown = reading;
            if (shown) refresh();
          },
        }),
        own,
      ).pipe(Effect.onError(() => Scope.close(own, Exit.void)));
      p.setPatch(cables);
      p.setMix(mix);
      p.setBlend(blend);
      p.setDepth(depth);
      p.setBeat(beat);
      // Milk A opens on deck A's preset; a Milk that has had one keeps it.
      const deckA = api.presetA();
      for (const milk of milks) {
        const opening = playing[milk] ??
          (milk === "A" ? deckA : undefined) ?? { name: "First Light.milk", text: firstLight };
        yield* install(p, milk, opening.name, opening.text, turns[milk]);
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
