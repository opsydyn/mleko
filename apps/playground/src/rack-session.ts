import { Effect, Exit, Fiber, Match, Scope, Semaphore } from "effect";
import type { LineIn } from "@widmo/audio";
import { browserStore, keptText, recalledText } from "./choices";
import {
  keptRack,
  keptRackKey,
  noKeptPresets,
  rackFromKept,
  Recalled,
  type KeptPreset,
} from "./rack-keep";
import { freshRack, isTv, normalsIn, type RackShape } from "./rack-shelf";
import { BrowserHost } from "effect/ui/html";
import { maxMilkBytes } from "@widmo/visuals";
import { openRackProgram, type BeatReading } from "./rack-program";
import type { OutputPcm } from "./preset-layer";
import type { BeatSource } from "./rack-beat";
import { milks, screens, type Milk, type Screen } from "./rack-graph";
import {
  discoAfter,
  emptyRackProps,
  RackEvent,
  RackView,
  type DiscoState,
  type LineShown,
  type RackProps,
} from "./rack-view";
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
  /** The track's tempo as the Player shows it: figures, or dashes where none was found. */
  readonly bpm: string;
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
  bpm: now.bpm,
});

/**
 * The Rack view in the running session. It opens the first time it is shown: three
 * screens on one device, each Milk hearing deck A. Its Track module is deck A, driven by
 * the Player's own actions, so a track keeps playing across Player, DJ and Rack.
 */
// The rack as storage holds it, and keeping it there, in the browser's own storage.
const heldBefore = recalledText(keptRackKey).pipe(Effect.provide(browserStore));
const stored = (text: string) => keptText(keptRackKey, text).pipe(Effect.provide(browserStore));

// The Milks' audio inputs: a cable from the Line in into one of these holds the input.
const milkIns = new Set(milks.map((milk) => `milk-${milk.toLowerCase()}-in`));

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
  /**
   * Holds the line input the Player's jack shares, for as long as the scope lasts; fails
   * with why not, in the Player's words.
   */
  readonly line: Effect.Effect<LineIn, string, Scope.Scope>;
  status(text: string): void;
  /**
   * The page's own message line, which `status` and the Player both write. It is put
   * away while the Rack is shown, and the rack's status line says what it says.
   */
  readonly statusLine: HTMLElement;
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
      shown = false;
    // The rack as the view last set it: its modules' places, cables, knobs and selectors.
    let rack: RackShape = freshRack;
    // Each Milk's preset: the name it plays and its text, kept to open it again with.
    const playing: Partial<Record<Milk, { readonly name: string; readonly text: string }>> = {};
    // The presets dropped on each Milk, kept with the rack; a Milk without plays its default.
    const dropped: Record<Milk, KeptPreset | null> = { ...noKeptPresets };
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
        line: lineShown,
        disco,
        ...(told === undefined ? {} : { told }),
      });
    };
    // ONE LINE. What the page says while the Rack is shown goes to the rack's own status
    // line, whoever wrote it there: this session, the Player or the desk. Each time it
    // speaks is a turn, so the view can tell the page's words from older ones of its own.
    let told: RackProps["told"],
      turn = 0,
      answeredUntil = 0;
    const listening = new MutationObserver(() => {
      // The Player's answer to a press the rack has answered itself is not news.
      if (performance.now() < answeredUntil) {
        answeredUntil = 0;
        return;
      }
      if (!shown) return;
      told = { text: api.statusLine.textContent ?? "", turn: ++turn };
      refresh();
    });
    listening.observe(api.statusLine, { childList: true, characterData: true, subtree: true });
    yield* Effect.addFinalizer(() => Effect.sync(() => listening.disconnect()));
    // DISCO. Main on the whole screen: fullscreen where the page may, the window where it
    // may not. The monitors stop drawing. H shows or hides the controls; Escape, or leaving
    // fullscreen, comes back to the rack, with focus on the Disco key.
    let disco: DiscoState = "Off",
      focusRequest = 0;
    const surface = () => api.host.querySelector<HTMLElement>('[data-screen="Main"]');
    // The key is focused once it is shown, which may take the view a frame or two.
    const focusOn = (selector: string, tries = 10) => {
      cancelAnimationFrame(focusRequest);
      focusRequest = requestAnimationFrame(() => {
        const key = api.host.querySelector<HTMLElement>(`${selector} button`);
        key?.focus({ preventScroll: true });
        if (document.activeElement !== key && tries > 1) focusOn(selector, tries - 1);
      });
    };
    const setDisco = (next: DiscoState) => {
      if (next === disco) return;
      const was = disco;
      disco = next;
      program?.setDisco(next !== "Off");
      refresh();
      if (next === "Off") focusOn("[data-disco-enter]");
      else if (was === "Off") focusOn("[data-disco-toggle]");
    };
    const enterDisco = () => {
      const main = surface();
      if (disco !== "Off" || !program || !main) return;
      setDisco("Shown");
      // A page that may not go fullscreen keeps Disco in the window.
      if (main.requestFullscreen)
        void main
          .requestFullscreen()
          .then(() => {
            if (disco === "Off" && document.fullscreenElement === main)
              return document.exitFullscreen();
          })
          .catch(() => {});
    };
    const leaveDisco = () => {
      if (disco === "Off") return;
      setDisco("Off");
      const full = document.fullscreenElement;
      if (full && api.host.contains(full))
        void document.exitFullscreen().catch((error) => api.status(String(error)));
    };
    const discoMove = (move: "Enter" | "Leave" | "Toggle") =>
      Match.value(move).pipe(
        Match.when("Enter", enterDisco),
        Match.when("Leave", leaveDisco),
        Match.when("Toggle", () => setDisco(discoAfter(disco, "Toggle"))),
        Match.exhaustive,
      );
    // TV. The screens chosen look like an old television, unless colours are forced, when
    // every screen shows its plain picture.
    const forcedColours = matchMedia("(forced-colors: active)");
    const tuneOn = (p: { readonly setTube: (screen: Screen, on: boolean) => void }) => {
      for (const screen of screens)
        p.setTube(screen, !forcedColours.matches && isTv(rack.tv, screen));
    };
    const tune = () => {
      if (program) tuneOn(program);
    };
    const fullscreenChanged = () => {
      if (disco !== "Off" && !document.fullscreenElement) setDisco("Off");
    };
    const discoKey = (event: KeyboardEvent) => {
      if (
        disco === "Off" ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing ||
        event.repeat
      )
        return;
      if (event.key.toLowerCase() === "h") discoMove("Toggle");
      else if (event.key === "Escape") discoMove("Leave");
      else return;
      event.preventDefault();
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        document.addEventListener("fullscreenchange", fullscreenChanged);
        document.addEventListener("keydown", discoKey);
        forcedColours.addEventListener("change", tune);
      }),
      () =>
        Effect.sync(() => {
          forcedColours.removeEventListener("change", tune);
          document.removeEventListener("keydown", discoKey);
          document.removeEventListener("fullscreenchange", fullscreenChanged);
          leaveDisco();
          cancelAnimationFrame(focusRequest);
        }),
    );
    // LINE IN. Held while a cable from it reaches a Milk, opened on the patch that first
    // does; let go of when the last such cable goes. Refused, the cable stays, its Milk
    // hears silence, and the module says why until it is patched again.
    let lineShown: LineShown = { state: "Off", said: "Line in is not patched" },
      lineRead: OutputPcm | undefined,
      lineHolder: Fiber.Fiber<void> | undefined;
    const showLine = (shown: LineShown, said?: string) =>
      Effect.sync(() => {
        lineShown = shown;
        if (said !== undefined) api.status(said);
        refresh();
      });
    const heard = (read: OutputPcm | undefined) =>
      Effect.sync(() => {
        lineRead = read;
        program?.setLine(read);
      });
    const listen = Effect.fn("Rack.lineIn")(function* () {
      yield* showLine({ state: "Asking", said: "Asking to listen" }, "Line in · asking to listen");
      const input = yield* api.line;
      yield* heard(input.read);
      yield* showLine(
        { state: "Live", said: `Listening to ${input.device}` },
        `Line in · listening to ${input.device}`,
      );
      yield* input.unplugged;
      yield* heard(undefined);
      yield* showLine({ state: "Refused", said: "Line in was unplugged" }, "Line in was unplugged");
    });
    const held = listen().pipe(
      Effect.scoped,
      Effect.catch((why) => showLine({ state: "Refused", said: why }, why)),
      Effect.ensuring(heard(undefined)),
    );
    const followLine = (cables: ReadonlyArray<{ readonly from: string; readonly to: string }>) => {
      const wanted = cables.some((cable) => cable.from === "line-out" && milkIns.has(cable.to));
      if (wanted && !lineHolder) lineHolder = Effect.runSync(Effect.forkIn(held, scope));
      if (wanted || !lineHolder) return;
      const letGo = lineHolder;
      lineHolder = undefined;
      Effect.runFork(
        Effect.andThen(
          Fiber.interrupt(letGo),
          showLine({ state: "Off", said: "Line in is not patched" }),
        ),
      );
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
      if (turn === turns[milk] && playing[milk]?.text === text) {
        api.status(`Milk ${milk} loaded ${file.name}`);
        dropped[milk] = { name: file.name, text };
        keepSoon();
      }
    });
    const launch = (job: Effect.Effect<void>) => Effect.runFork(Effect.forkIn(job, scope));
    // KEEPING. The rack is kept a moment after it changes, so a fader's sweep is kept once,
    // and at once as the page goes. Storage that refuses is said once, and never stops it.
    let keepTimer = 0,
      refusedOnce = false;
    const keepNow = () => {
      clearTimeout(keepTimer);
      keepTimer = 0;
      Effect.runFork(keep());
    };
    const keep = Effect.fn("Rack.keep")(function* () {
      const kept = yield* stored(keptRack(rack, dropped));
      if (kept || refusedOnce) return;
      refusedOnce = true;
      api.status("The rack is not kept between visits · storage refused it");
    });
    const keepSoon = () => {
      clearTimeout(keepTimer);
      keepTimer = window.setTimeout(keepNow, 250);
    };
    const flush = () => {
      if (keepTimer !== 0) keepNow();
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => addEventListener("pagehide", flush)),
      () =>
        Effect.sync(() => {
          removeEventListener("pagehide", flush);
          flush();
        }),
    );
    const changed = (next: Partial<RackShape>) => {
      rack = { ...rack, ...next };
      keepSoon();
    };
    // The Milk's default: deck A's preset for Milk A, else the first-light preset.
    const defaultFor = (milk: Milk) =>
      (milk === "A" ? api.presetA() : undefined) ?? { name: "First Light.milk", text: firstLight };
    // Back to a fresh rack: its pictures, knobs and default presets.
    const reset = Effect.fn("Rack.reset")(function* () {
      rack = freshRack;
      followLine(rack.cables);
      for (const milk of milks) {
        dropped[milk] = null;
        delete playing[milk];
      }
      keepSoon();
      const p = program;
      if (!p) return;
      p.setPatch(rack.cables, normalsIn(rack.rows));
      p.setMix(rack.mix);
      p.setBlend(rack.blend);
      p.setDepth(rack.depth);
      p.setBeat({ rate: rack.rate, shape: rack.shape });
      tuneOn(p);
      for (const milk of milks) {
        const opening = defaultFor(milk);
        yield* install(p, milk, opening.name, opening.text, ++turns[milk]);
      }
    });
    // What was kept, read once as the view first mounts, and what the Rack says of it.
    const recall = Effect.fn("Rack.recall")(function* () {
      const held = yield* heldBefore;
      return Recalled.$match(rackFromKept(held), {
        Fresh: () => undefined,
        Unreadable: () => "The kept rack could not be read, so this is a fresh one.",
        Restored: (found) => {
          rack = found.rack;
          const lost: Array<string> = [];
          for (const milk of milks) {
            const preset = found.presets[milk];
            if (preset === null) continue;
            if (preset.text === null) lost.push(`Milk ${milk}'s ${preset.name}, too large to keep`);
            else dropped[milk] = preset;
          }
          const left = [...found.mended, ...lost];
          return left.length === 0
            ? "Restored the rack as it was left."
            : `Restored the rack, but not ${left.join(", ")}.`;
        },
      });
    });
    const mount = Effect.fn("Rack.mount")(function* () {
      const said = yield* recall();
      const opening = { ...rack, ...(said === undefined ? {} : { said }) };
      const mounted = yield* BrowserHost.mountEffect(
        RackView,
        { ...emptyRackProps, opening },
        api.host,
        {
          onEmit: (event) =>
            RackEvent.match(event, {
              Patch: ({ cables }) => {
                changed({ cables });
                program?.setPatch(cables, normalsIn(rack.rows));
                followLine(cables);
              },
              Mix: ({ value }) => {
                changed({ mix: value });
                program?.setMix(value);
              },
              Blend: ({ mode }) => {
                changed({ blend: mode });
                program?.setBlend(mode);
              },
              Tv: ({ choice }) => {
                changed({ tv: choice });
                tune();
              },
              Depth: ({ value }) => {
                changed({ depth: value });
                program?.setDepth(value);
              },
              Beat: ({ rate, shape }) => {
                changed({ rate, shape });
                program?.setBeat({ rate, shape });
              },
              // A module taken out or put back changes which defaults are in force.
              Disco: ({ move }) => discoMove(move),
              // Into the drawer as it opens, and back to its key as it shuts.
              Lists: ({ open }) => focusOn(open ? "[data-drawer]" : "[data-lists-key]"),
              Arranged: ({ rows }) => {
                changed({ rows });
                program?.setPatch(rack.cables, normalsIn(rows));
              },
              Reset: () => launch(reset()),
              Transport: ({ action, answered }) => {
                if (answered) answeredUntil = performance.now() + 500;
                api.transport(action);
              },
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
        },
      );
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
      p.setPatch(rack.cables, normalsIn(rack.rows));
      p.setMix(rack.mix);
      p.setBlend(rack.blend);
      p.setDepth(rack.depth);
      p.setBeat({ rate: rack.rate, shape: rack.shape });
      tuneOn(p);
      // A kept cable from the Line in asks for the input as the Rack first opens.
      p.setLine(lineRead);
      followLine(rack.cables);
      // A Milk that has had a preset keeps it; one dropped on an earlier visit comes back;
      // else Milk A opens on deck A's preset, and the others on the first light.
      for (const milk of milks) {
        const kept = dropped[milk];
        const opening = playing[milk] ?? (kept?.text ? { ...kept, text: kept.text } : undefined);
        if (opening) yield* install(p, milk, opening.name, opening.text, turns[milk]);
        if (playing[milk]) continue;
        // A kept preset that no longer opens: the default, and the slot still says why.
        if (kept) {
          dropped[milk] = null;
          keepSoon();
        }
        const fallback = defaultFor(milk);
        yield* install(p, milk, fallback.name, fallback.text, turns[milk]);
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
        leaveDisco();
        shown = false;
        program?.pause();
        refresh();
      },
      /**
       * The page has said the Rack is up. That, and whatever it said on an earlier visit,
       * is not for the rack's status line, which starts from its own words.
       */
      settled() {
        listening.takeRecords();
        told = undefined;
        refresh();
      },
      stats: () => program?.stats(),
    };
  });
