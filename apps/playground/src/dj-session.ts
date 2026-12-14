import { modeTitles, linkedMode } from "./linked-mode";
import { matchPitch } from "./tempo-match";
import { Cause, Duration, Effect, Exit, FiberHandle, Option, Scope, Semaphore } from "effect";
import { BrowserHost } from "effect/ui/html";
import type { DjMixer, Track } from "@mleko/audio";
import {
  DjControls,
  initialDjDesk,
  type DjAction,
  type DjSide,
  type DjDeckProps,
  type DjDeskProps,
} from "./dj-controls";
import { PlayerMode, viewFromUrl, type DemoState, type PlayerView } from "./player-mode";
import { browserChoices } from "./choices";
import { openDjProgram } from "./dj-program";
import { fitDesk } from "./dj-layout";
import { loudest, rest, shown } from "./dj-meters";
import {
  demoCycle,
  demoCycleBars,
  demoFile,
  demoSetup,
  demoStallMs,
  demoTempo,
  demoTrackName,
  demoTracks,
} from "./dj-demo";
import type { PresetLoad } from "./preset-load";
import type { TrackLoad } from "./track-load";
import firstLight from "../../../verification/fixtures/first-light.milk?raw";

// Looking at the mix does not take the decks from the demo.
const watching = new Set<DjAction["_tag"]>([
  "EnterDisco",
  "ExitDisco",
  "ToggleDiscoControls",
  "Fullscreen",
  "Headphones",
  "CueMix",
  "CueLevel",
  "Pfl",
]);

type DeckMedia = Pick<
  DjDeckProps,
  "track" | "tags" | "beatSpans" | "duration" | "bpm" | "lowWave" | "highWave"
>;
export const mountDj = (api: {
  track(side: DjSide): Track | undefined;
  media(side: DjSide): DeckMedia;
  mixer(): Effect.Effect<DjMixer, { message: string }>;
  currentMixer(): DjMixer | undefined;
  resume(): Promise<void>;
  loadTrack(side: DjSide, file: File): void;
  /** How the deck's latest track load stands. */
  trackLoad(side: DjSide): TrackLoad;
  /** What the deck's port shows of its latest preset load. */
  presetLoad(side: DjSide): PresetLoad;
  loadPreset(side: DjSide, file: File): Promise<void>;
  /** Loads the theme's own preset onto deck A. */
  loadHousePreset(): Promise<void>;
  currentPreset(): string | undefined;
  onMixDescription(text: string): void;
  status(text: string): void;
  active(view: PlayerView): void;
  /** The Rack view: opened and run when shown, paused when another view is. */
  rack: { readonly enter: Effect.Effect<void, unknown>; leave(): void; settled(): void };
  channelA(level: number, filter: number): void;
  zoom(): number;
  level(): number;
  filter(): number;
  maxChannels(): number;
}) =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    const launch = <E>(job: Effect.Effect<void, E>) =>
      Effect.runFork(
        job.pipe(
          Effect.catchCause((cause) => Effect.sync(() => api.status(Cause.pretty(cause)))),
          Effect.forkIn(scope),
        ),
      );
    const desk = document.querySelector<HTMLElement>("#dj-desk")!;
    const main = desk.closest("main")!;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-label", "Program output");
    const silent = (pcm: Float32Array) => {
      pcm.fill(0);
      return 0;
    };

    const read = (side: DjSide) => (pcm: Float32Array) => {
      const track = api.track(side),
        mixer = api.currentMixer();
      if (!track || !mixer) return silent(pcm);
      const at = track.audiblePosition();
      mixer.readDeck(side, pcm);
      return at;
    };
    type Program = Effect.Success<ReturnType<typeof openDjProgram>>;
    let engaged = false,
      presetB: string | undefined;
    let program: Program | undefined,
      mode: PlayerView = "Player",
      requested: PlayerView = "Player",
      // Whether the Program was running when the Rack paused it.
      programHeld = false;
    let state: DjDeskProps = {
      ...initialDjDesk,
      A: { ...initialDjDesk.A, preset: "First Light" },
      B: { ...initialDjDesk.B, preset: "First Light" },
    };
    const deckState = (side: DjSide): DjDeckProps => {
      const media = api.media(side),
        track = api.track(side),
        base = state[side];
      return {
        ...base,
        ...media,
        load: api.trackLoad(side),
        presetLoad: api.presetLoad(side),
        bpm: media.bpm * base.beatCount * (1 + base.pitch / 100),
        position: track?.playing() ? track.audiblePosition() : (track?.position() ?? 0),
        playing: track?.playing() ?? false,
        ...(side === "A" ? { level: api.level(), filter: api.filter() } : {}),
      };
    };
    const intent = { A: 0, B: 0 };
    let refresh = () => {};
    // The desk never scrolls: its unit follows the space the page gives it.
    function fit(width: number, height: number) {
      if (!(width > 0 && height > 0)) return;
      const { layout, unit, spare } = fitDesk(width, height);
      if (layout === state.layout && unit === state.unit && spare === state.spare) return;
      desk.style.setProperty("--u", unit + "px");
      state = { ...state, layout, unit, spare };
      refresh();
    }
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new ResizeObserver(([entry]) => {
          if (entry) fit(entry.contentRect.width, entry.contentRect.height);
        });
        observer.observe(desk);
        return observer;
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    );
    let focusRequest = 0;
    function setDisco(disco: DjDeskProps["disco"]) {
      state = { ...state, disco };
      if (disco === "off") delete main.dataset.disco;
      else main.dataset.disco = disco;
      refresh();
      cancelAnimationFrame(focusRequest);
      focusRequest = requestAnimationFrame(() => {
        desk
          .querySelector<HTMLButtonElement>(
            disco === "off" ? "#disco-enter button" : "#disco-toggle button",
          )
          ?.focus({ preventScroll: true });
      });
    }
    function leaveDisco() {
      if (state.disco === "off") return;
      setDisco("off");
      if (
        document.fullscreenElement?.matches(".dj-program") &&
        desk.contains(document.fullscreenElement)
      )
        void document.exitFullscreen().catch((error) => api.status(String(error)));
    }
    function enterDisco() {
      const surface = desk.querySelector<HTMLElement>(".dj-program");
      if (!surface || !program || state.disco !== "off" || mode !== "DJ") return;
      setDisco("shown");
      // Keep the viewport presentation when the embedding page disallows native fullscreen.
      if (surface.requestFullscreen)
        void surface
          .requestFullscreen()
          .then(() => {
            if (state.disco === "off" && document.fullscreenElement === surface)
              return document.exitFullscreen();
          })
          .catch(() => {});
    }
    function toggleDiscoControls() {
      if (state.disco !== "off") setDisco(state.disco === "shown" ? "hidden" : "shown");
    }
    function fullscreenChanged() {
      if (state.disco !== "off" && !document.fullscreenElement) setDisco("off");
    }
    function discoKey(event: KeyboardEvent) {
      if (
        state.disco === "off" ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing ||
        event.repeat
      )
        return;
      if (event.key.toLowerCase() === "h") toggleDiscoControls();
      else if (event.key === "Escape") leaveDisco();
      else return;
      event.preventDefault();
    }
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        document.addEventListener("fullscreenchange", fullscreenChanged);
        document.addEventListener("keydown", discoKey);
      }),
      () =>
        Effect.sync(() => {
          document.removeEventListener("keydown", discoKey);
          document.removeEventListener("fullscreenchange", fullscreenChanged);
          leaveDisco();
          cancelAnimationFrame(focusRequest);
        }),
    );
    function describeMix() {
      const mix = api.currentMixer()?.crossfaderAtOutput() ?? state.crossfader;
      const onAir = (["A", "B"] as const).filter(
        (side) =>
          api.track(side)?.playing() &&
          (side === "A" ? api.level() : state.B.level) > 0 &&
          (side === "A" ? mix < 1 : mix > 0),
      );
      const titles = onAir.map((side) => side + " · " + api.media(side).track);
      return "DJ mix / " + (titles.join(" + ") || "Master silent");
    }
    function update(side: DjSide, patch: Partial<DjDeckProps>) {
      state = { ...state, [side]: { ...state[side], ...patch } };
      refresh();
    }
    function setPitch(side: DjSide, pitch: number) {
      api.track(side)?.setTempo(1 + pitch / 100);
      update(side, { pitch });
    }
    function matchBpm(side: DjSide) {
      const other = side === "A" ? "B" : "A";
      if (!api.track(side) || !api.track(other)) {
        api.status("Load a track on both decks to match BPM");
        return;
      }
      const target = deckState(other).bpm;
      const base = api.media(side).bpm * state[side].beatCount;
      if (!(base > 0 && target > 0 && Number.isFinite(base) && Number.isFinite(target))) {
        api.status("Match needs a detected BPM on both decks");
        return;
      }
      const match = matchPitch(base, target);
      if (match === undefined) {
        api.status("Match exceeds the ±8% tempo range on deck " + side + " · check beat counts");
        return;
      }
      setPitch(side, match.pitch);
      // A deck counted at half or double the other's time is matched to the same beat.
      const counted =
        match.counted === 1
          ? ""
          : " · " + (match.counted === 2 ? "double" : "half") + " deck " + other + "’s count";
      api.status(
        "Deck " +
          side +
          " matched deck " +
          other +
          " at " +
          (target * match.counted).toFixed(1) +
          " BPM" +
          counted,
      );
    }
    // The Player's own knob on deck A is labelled Filter, and is only that.
    const colourOf = (side: DjSide) => (side === "A" && mode !== "DJ" ? "Filter" : state.colour);
    function mixerSettings(m: DjMixer, side: DjSide) {
      const d = state[side];
      m.setLevel(side, side === "A" ? api.level() : d.level);
      m.setColour(side, colourOf(side));
      m.setFilter(side, side === "A" ? api.filter() : d.filter);
      m.setTrim(side, d.gain);
      m.setEq(side, "low", d.low);
      m.setEq(side, "mid", d.mid);
      m.setEq(side, "high", d.high);
    }
    function action(a: DjAction) {
      const m = api.currentMixer();
      if (a._tag === "Crossfade") {
        state = { ...state, crossfader: a.value };
        m?.setCrossfader(a.value);
        program?.setMix(a.value);
        refresh();
        return;
      }
      if (a._tag === "Colour") {
        state = { ...state, colour: a.colour };
        for (const side of ["A", "B"] as const) m?.setColour(side, colourOf(side));
        refresh();
        return;
      }
      if (a._tag === "CueMix" || a._tag === "CueLevel") {
        if (a._tag === "CueMix") {
          state = { ...state, cueMix: a.value };
          m?.setCueMix(a.value);
        } else {
          state = { ...state, cueLevel: a.value };
          m?.setCueLevel(a.value);
        }
        refresh();
        return;
      }
      if (a._tag === "EnterDisco") return enterDisco();
      if (a._tag === "ExitDisco") return leaveDisco();
      if (a._tag === "ToggleDiscoControls") return toggleDiscoControls();
      if (a._tag === "Fullscreen") {
        void canvas.requestFullscreen().catch((err) => api.status(String(err)));
        return;
      }
      if (a._tag === "Headphones") {
        if (m?.headphonesEnabled()) m.disableHeadphones();
        else if (!m?.enableHeadphones())
          api.status("Headphone cue requires four discrete output channels");
        refresh();
        return;
      }
      const side = a.side,
        t = api.track(side),
        d = state[side];
      if (a._tag === "Audio" || a._tag === "Preset") {
        const file = a.files[0];
        if (file) {
          if (a._tag === "Audio") api.loadTrack(side, file);
          else void api.loadPreset(side, file);
        }
        return;
      }
      switch (a._tag) {
        case "Play": {
          const current = ++intent[side];
          if (t?.playing()) t.pauseImmediate();
          else if (t)
            void api
              .resume()
              .then(() => {
                if (current === intent[side] && t === api.track(side)) t.playImmediate();
              })
              .catch((err) => api.status(String(err)));
          break;
        }
        case "Cue":
          ++intent[side];
          t?.pauseImmediate();
          t?.seek(d.cues[0] ?? 0);
          break;
        case "Pfl":
          if (m?.headphonesEnabled()) {
            m.setCue(side, !d.pfl);
            update(side, { pfl: !d.pfl });
          }
          break;
        case "Hold":
          t?.hold(a.held);
          break;
        case "MatchBpm":
          matchBpm(side);
          return;
        case "Downbeat":
          if (!t) return;
          update(side, { downbeat: t.position() });
          api.status("Deck " + side + " · bars counted from the beat at the playhead");
          break;
        case "BeatCount":
          t?.setBeatCount(a.count);
          update(side, { beatCount: a.count });
          break;
        case "Nudge":
          t?.setNudge(a.bend);
          break;
        case "Scrub":
          t?.scrub(a.seconds);
          break;
        case "Seek":
          if (t) t.seek(a.position * t.duration);
          break;
        case "ClearCue":
        case "HotCue": {
          if (!t) break;
          const cues = [...d.cues],
            stored = cues[a.index];
          if (a._tag === "ClearCue") cues[a.index] = null;
          else if (stored != null) t.seek(stored);
          else cues[a.index] = t.playing() ? t.audiblePosition() : t.position();
          update(side, { cues });
          break;
        }
        case "Adjust": {
          if (a.control === "pitch") {
            setPitch(side, a.value);
            return;
          }
          update(side, { [a.control]: a.value });
          if (side === "A" && (a.control === "level" || a.control === "filter"))
            api.channelA(
              a.control === "level" ? a.value : api.level(),
              a.control === "filter" ? a.value : api.filter(),
            );
          switch (a.control) {
            case "gain":
              m?.setTrim(side, a.value);
              break;
            case "filter":
              m?.setFilter(side, a.value);
              break;
            case "level":
              m?.setLevel(side, a.value);
              break;
            default:
              m?.setEq(side, a.control, a.value);
          }
          break;
        }
      }
      refresh();
    }
    const demoRun = yield* FiberHandle.make<void>();
    let demo: DemoState = "idle";
    function setDemo(next: DemoState) {
      demo = next;
      nav.setProps({ mode, demo });
    }
    function stopDemo(report: string) {
      if (demo === "idle") return;
      Effect.runFork(FiberHandle.clear(demoRun));
      setDemo("idle");
      api.status(report);
    }
    const deskMount = yield* Effect.cached(
      BrowserHost.mountEffect(DjControls, state, desk, {
        onEmit: (a) => {
          if (!watching.has(a._tag)) stopDemo("Demo stopped · the decks are yours");
          action(a);
        },
      }).pipe(Effect.provide(browserChoices), Scope.provide(scope)),
    );
    const releaseHands = () => {
      for (const side of ["A", "B"] as const) {
        api.track(side)?.setNudge(0);
        api.track(side)?.hold(false);
      }
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => window.addEventListener("blur", releaseHands)),
      () => Effect.sync(() => window.removeEventListener("blur", releaseHands)),
    );
    function switchView(next: PlayerView) {
      if (next !== "DJ" && mode === "DJ") {
        leaveDisco();
        releaseHands();
      }
      const fromRack = mode === "Rack";
      if (fromRack && next !== "Rack") api.rack.leave();
      // The Rack's three pictures run in place of the Program, which waits as it was.
      if (program && next === "Rack" && !fromRack) {
        programHeld = program.stats().running;
        program.pause();
      }
      mode = next;
      main.dataset.view = mode;
      api.currentMixer()?.setColour("A", colourOf("A"));
      nav.setProps({ mode, demo });
      if (program) {
        if (next === "DJ" || (fromRack && next === "Player" && programHeld)) program.resume();
        const slot = document.querySelector(
          mode === "DJ" ? "#dj-program-slot" : "#dj-player-output",
        )!;
        slot.append(canvas);
        main.dataset.program = "mixed";
      }
      // Commit only the view that actually opened. Back and Forward already
      // have the right URL, so they must not append another history entry.
      const url = new URL(window.location.href);
      if (viewFromUrl(url.searchParams) !== mode) {
        url.searchParams.set("mode", mode.toLowerCase());
        window.history.pushState(window.history.state, "", url);
      }
      const linked = linkedMode(url.searchParams);
      document.title = linked ? modeTitles[linked] : "Mleko · Mix sound and vision";
      api.active(mode);
      refresh();
    }
    const lock = yield* Semaphore.make(1);
    const prepareProgram = Effect.fn("DJ.prepareProgram")(function* () {
      if (program) return;
      const ui = yield* deskMount;
      const mixer = yield* api.mixer();
      desk.querySelector("#dj-program-slot")!.append(canvas);
      const candidateScope = yield* Scope.fork(scope);
      const start = Effect.fn("DJ.openProgram")(function* () {
        const p = yield* Scope.provide(
          openDjProgram(
            canvas,
            { A: read("A"), B: read("B") },
            () => mixer.crossfaderAtOutput(),
            api.zoom,
          ),
          candidateScope,
        );
        let applied: string | undefined;
        do {
          applied = api.currentPreset();
          if (applied) yield* p.loadPreset("A", applied);
          if (presetB) yield* p.loadPreset("B", presetB);
        } while (applied !== api.currentPreset());
        return p;
      });
      const startProgram = start().pipe(
        Effect.onError(() => Scope.close(candidateScope, Exit.void)),
      );
      const p = yield* startProgram;
      for (const side of ["A", "B"] as const) mixerSettings(mixer, side);
      program = p;
      p.setMix(state.crossfader);
      const watchFailure = Effect.catch(p.failure, (error) => {
        if (program === p) {
          leaveDisco();
          program = undefined;
          api.status("Program output lost · select DJ to reconnect · " + error.message);
        }
        return Scope.close(candidateScope, Exit.void);
      });
      launch(watchFailure);
      const samples = new Float32Array(1600);
      // What each meter shows: it jumps to a louder signal and sinks back from it, and
      // holds its peak a moment, so a hit between two looks is still seen.
      const meters = { left: rest(), right: rest(), A: rest(), B: rest() };
      let metered = performance.now();
      refresh = () => {
        if (mode !== "DJ") {
          if (mode === "Player") api.onMixDescription(describeMix());
          return;
        }
        const now = performance.now();
        const delta = Math.min(250, now - metered);
        metered = now;
        mixer.readMaster(samples);
        meters.left = shown(meters.left, loudest(samples, 0), delta);
        meters.right = shown(meters.right, loudest(samples, 1), delta);
        // A channel's meter is one ladder: the louder of its two sides.
        for (const side of ["A", "B"] as const) {
          mixer.readDeck(side, samples);
          meters[side] = shown(
            meters[side],
            Math.max(loudest(samples, 0), loudest(samples, 1)),
            delta,
          );
        }
        const decks = { A: deckState("A"), B: deckState("B") };
        // Each echo keeps time with its deck as it plays now: pitch, beat count and all.
        for (const side of ["A", "B"] as const)
          if (decks[side].bpm > 0) mixer.setBeat(side, 60 / decks[side].bpm);
        ui.setProps({
          ...state,
          masterLeft: meters.left.level,
          masterRight: meters.right.level,
          masterLeftPeak: meters.left.peak.level,
          masterRightPeak: meters.right.peak.level,
          masterLeftOver: meters.left.over.lit,
          masterRightOver: meters.right.over.lit,
          channelA: meters.A.level,
          channelB: meters.B.level,
          channelAPeak: meters.A.peak.level,
          channelBPeak: meters.B.peak.level,
          channelAOver: meters.A.over.lit,
          channelBOver: meters.B.over.lit,
          ...decks,
          cueOutput: mixer.headphonesEnabled(),
          canCueOutput: api.maxChannels() >= 4,
        });
      };
      const polling = Effect.acquireRelease(
        Effect.sync(() =>
          window.setInterval(() => {
            if (state.disco !== "hidden") refresh();
          }, 100),
        ),
        (id) => Effect.sync(() => clearInterval(id)),
      ).pipe(Scope.provide(scope));
      if (!engaged) yield* polling;
      engaged = true;
    });
    const initialize = lock.withPermit(prepareProgram());
    const nav = yield* BrowserHost.mountEffect(
      PlayerMode,
      { mode, demo },
      document.querySelector("#view-controls")!,
      {
        onEmit: (event) => {
          if (event._tag === "Demo") {
            toggleDemo();
            return;
          }
          selectView(event.mode);
        },
      },
    );
    function selectView(next: PlayerView) {
      requested = next;
      if (next === "Rack") {
        api.status("Preparing the Rack");
        launch(
          api.rack.enter.pipe(
            Effect.andThen(() =>
              Effect.sync(() => {
                if (requested !== "Rack") return api.rack.leave();
                switchView("Rack");
                api.status("Rack ready");
                api.rack.settled();
              }),
            ),
          ),
        );
        return;
      }
      if (next === "Player" || program) {
        switchView(next);
        return;
      }
      api.status("Preparing DJ Program");
      launch(
        initialize.pipe(
          Effect.andThen(() =>
            Effect.sync(() => {
              if (requested === "Rack") {
                if (mode === "Rack") program?.pause();
                return;
              }
              switchView(requested);
              api.status("DJ Program ready");
            }),
          ),
        ),
      );
    }
    const restoreView = () => {
      const next = viewFromUrl(new URLSearchParams(window.location.search));
      if (next !== mode || next !== requested) selectView(next);
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => window.addEventListener("popstate", restoreView)),
      () => Effect.sync(() => window.removeEventListener("popstate", restoreView)),
    );
    // A deck holds its demo track once the track plays and its tempo is known: a track is
    // playable before it is analysed, and the demo's setup counts on the tempo.
    const demoLoaded = (side: DjSide) =>
      api.track(side) !== undefined &&
      api.media(side).track === demoTrackName(side) &&
      api.media(side).bpm > 0;
    const runDemo = Effect.fn("DJ.runDemo")(function* () {
      api.status("Preparing the demo");
      yield* initialize;
      requested = "DJ";
      switchView("DJ");
      // Synthesis holds the page for a moment. Let "Loading demo…" paint first.
      yield* Effect.sleep(Duration.millis(50));
      for (const side of ["A", "B"] as const)
        if (!demoLoaded(side)) api.loadTrack(side, demoFile(side));
      // Deck A plays the theme's own preset, deck B the livelier First Light against it.
      yield* Effect.promise(() =>
        Promise.all([
          api.loadHousePreset(),
          api.loadPreset("B", new File([firstLight], "First Light.milk")),
        ]),
      );
      // A deck whose load fails stops the demo with its own reason. One that stays on
      // the same step for a long while has stalled; a slow load that keeps moving has not.
      for (let still = 0, last = ""; ; still += 100) {
        const tracks = demoTracks({
          A: { holds: demoLoaded("A"), load: api.trackLoad("A") },
          B: { holds: demoLoaded("B"), load: api.trackLoad("B") },
        });
        if (tracks._tag === "Loaded") break;
        if (tracks._tag === "Failed") return yield* Effect.fail({ message: tracks.reason });
        if (tracks.progress !== last) [still, last] = [0, tracks.progress];
        if (still >= demoStallMs)
          return yield* Effect.fail({ message: "The demo tracks stalled · " + tracks.progress });
        yield* Effect.sleep(Duration.millis(100));
      }
      for (const step of demoSetup) action(step);
      setDemo("running");
      api.status("Demo playing · touch any deck control to take over");
      const barMs = 240_000 / demoTempo.A;
      const cycle = demoCycle();
      for (let origin = performance.now(); ; origin += demoCycleBars * barMs)
        for (const step of cycle) {
          const wait = origin + step.bar * barMs - performance.now();
          if (wait > 0) yield* Effect.sleep(Duration.millis(wait));
          action(step.action);
        }
    });
    function demoFailed(cause: Cause.Cause<{ message: string }>) {
      if (Cause.hasInterruptsOnly(cause)) return;
      setDemo("idle");
      // A failure the demo names is told as it is named; anything else in full.
      const reason = Option.match(Cause.findErrorOption(cause), {
        onSome: (error) => error.message,
        onNone: () => Cause.pretty(cause),
      });
      api.status("Demo failed · " + reason);
    }
    const playDemo = runDemo().pipe(
      Effect.catchCause((cause) => Effect.sync(() => demoFailed(cause))),
    );
    // Ends the demo and stops its decks, all but one the user is taking. The bass it
    // killed comes back, so a track of the user's own sounds whole.
    function endDemo(report: string, keep?: DjSide) {
      stopDemo(report);
      for (const side of ["A", "B"] as const) {
        if (side !== keep && api.track(side)?.playing()) action({ _tag: "Play", side });
        action({ _tag: "Adjust", side, control: "low", value: 0 });
      }
    }
    function toggleDemo() {
      if (demo !== "idle") {
        endDemo("Demo stopped");
        return;
      }
      setDemo("loading");
      Effect.runFork(FiberHandle.run(demoRun, playDemo));
    }
    return {
      openLinkedView() {
        if (requested === "Player") restoreView();
      },
      get enabled() {
        return engaged;
      },
      describeMix,
      get playerVisual() {
        return mode === "Player" && state.crossfader === 0 ? program : undefined;
      },

      get mode() {
        return mode;
      },
      /** The Player's transport is deck A's: touching it ends the demo with A on air. */
      takeOver() {
        if (demo !== "running") return;
        endDemo("Demo stopped · the player is yours", "A");
        action({ _tag: "Crossfade", value: 0 });
      },
      /** How the DJ counts a deck's beat: 2 for double time, 0.5 for half. */
      beatCount: (side: DjSide) => state[side].beatCount,
      /** Where in a deck's track the DJ set bar 1, in seconds, or null. */
      downbeat: (side: DjSide) => state[side].downbeat,
      loaded(side: DjSide) {
        const t = api.track(side);
        t?.setTempo(1 + state[side].pitch / 100);
        update(side, { beatCount: 1, downbeat: null, cues: Array.from({ length: 8 }, () => null) });
      },
      setPresetName(side: DjSide, preset: string) {
        update(side, { preset });
      },
      async loadPreset(side: DjSide, text: string) {
        if (!program) throw new Error("Select DJ to reconnect the Program output");
        const loaded = await Effect.runPromise(program.loadPreset(side, text));
        if (loaded && side === "B") presetB = text;
        return loaded;
      },
    };
  });
