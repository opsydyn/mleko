import { Renderer, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Deferred, Effect, Schema } from "effect";
import {
  VisualScene,
  firstLightInput,
  programmableMilk,
  builtIn,
  waveStyle,
  maxMilkBytes,
  parseMilk,
  type MilkPreset,
  type Perturbation,
} from "@widmo/visuals";
import { GpuTarget, makeHost } from "@widmo/ui-webgpu";
import { openGraphSession } from "@widmo/webgpu";
import { localTrack } from "@widmo/audio";
import presetUrl from "../../../verification/fixtures/first-light.milk?url&no-inline";
import traceUrl from "../../../verification/reference/signals.f32?url";
import { Knob } from "effect-knobs";
import { button, dial, dialKnob, picker, pickerInput, pickers, transport } from "./controls.css";
const Action = UiSchema.TaggedEnum({
  Pause: {},
  Resume: {},
  Step: {},
  Reset: {},
  Close: {},
  Audio: { files: Schema.Array(Schema.instanceOf(File)) },
  Preset: { files: Schema.Array(Schema.instanceOf(File)) },
  Zoom: { value: Schema.Number },
});
const Controls = Html.component({
  name: "Transport",
  message: Action,
  events: Action,
  model: Schema.Struct({ zoom: Schema.Number }),
  props: Schema.Struct({ track: Schema.String }),
}).make({
  init: () => ({ zoom: 1 }),
  update: ($, a) => (a._tag === "Zoom" ? $.evolve({ zoom: a.value }).emit(a) : $.emit(a)),
  view: (h, model) =>
    h.div.class(transport).children(
      h.div(
        h.div.class(pickers).children(
          h.label.class(picker).children(
            "MP3 audio",
            h.input
              .class(pickerInput)
              .attr("type", "file")
              .attr("accept", ".mp3,audio/mpeg")
              .value("")
              .on("change", ({ files }) => Action.Audio({ files })),
          ),
          h.label.class(picker).children(
            "MilkDrop preset (choose or drop)",
            h.input
              .class(pickerInput)
              .attr("type", "file")
              .attr("accept", ".milk")
              .value("")
              .on("change", ({ files }) => Action.Preset({ files })),
          ),
          h.a
            .attr("href", presetUrl)
            .attr("download", "first-light.milk")
            .children("Example .milk"),
        ),
        h.button.class(button).on("click", Action.Pause()).children("Pause"),
        h.button
          .class(button)
          .on("click", Action.Resume())
          .children(h.props.track ? "Play" : "Resume"),
        h.button.class(button).on("click", Action.Step()).children("Step"),
        h.button.class(button).on("click", Action.Reset()).children("Reset"),
        h.button.class(button).on("click", Action.Close()).children("Close session"),
      ),
      h.div.class(dial).children(
        h.div.class(dialKnob).children(
          Knob(h, {
            props: {
              label: "Zoom",
              valueText: model.zoom.toFixed(3) + "×",
              value: model.zoom,
              min: 0.94,
              max: 1.06,
              rest: 1,
              taper: "Linear",
            },
            onEmit: ({ value }) => Action.Zoom({ value }),
          }),
        ),
        h.span("Zoom " + model.zoom.toFixed(3) + "×"),
      ),
    ),
});
export const showFirstLight = (
  canvas: HTMLCanvasElement,
  status: HTMLOutputElement,
  query: URLSearchParams,
  onDropReady: (handler: (files: readonly File[]) => void) => void,
) =>
  Effect.gen(function* () {
    const trace =
      query.get("source") === "recorded"
        ? yield* Effect.tryPromise({
            try: async () => {
              const response = await fetch(traceUrl);
              if (!response.ok) throw new Error("Recorded signal load failed");
              return new Float32Array(await response.arrayBuffer());
            },
            catch: (err) => ({ _tag: "Replay", message: String(err) }),
          })
        : undefined;
    const perturb = query.get("control") ?? "none";
    const allowed: readonly string[] = ["none", "swap", "freeze", "clear", "tint"];
    let context: AudioContext | undefined, track: ReturnType<typeof localTrack> | undefined;
    let zoomTrim = 1;
    const properties = (preset: MilkPreset) => ({
      ...waveStyle(preset),
      input: firstLightInput(
        trace,
        allowed.includes(perturb) ? (perturb as Perturbation) : "none",
        {
          preset,
          get readPcm() {
            return track?.read;
          },
          get zoomTrim() {
            return zoomTrim;
          },
        },
      ),
    });
    const initial = properties(builtIn);
    const session = yield* openGraphSession(canvas, initial.input);
    let drawAfterCommit = false;
    const { host, container } = makeHost(
      () => {},
      (stages, input) => {
        session.reconcile(stages, input);
        if (drawAfterCommit && stages.length) {
          drawAfterCommit = false;
          session.reset();
          session.step();
        }
      },
    );
    const root = yield* Renderer.mount(VisualScene, initial, container).pipe(
      Effect.provide(Renderer.layer(host)),
      Effect.provideService(GpuTarget, { kind: "WidmoGpuTarget" }),
    );
    const stop = yield* Deferred.make<void>();
    let closed = false,
      audioRevision = 0,
      presetRevision = 0,
      transportRevision = 0;
    let usesRecordedSignals = !!trace;
    let trackName = "",
      presetName = "First Light";
    function describe() {
      controls.setProps({ track: trackName });
      document.querySelector("header span")!.textContent =
        presetName +
        " / " +
        (trackName || (usesRecordedSignals ? "recorded signals" : "synthetic stereo"));
      canvas.setAttribute("aria-label", presetName + " audio-reactive visualisation");
    }
    const detail = (error: unknown) => (error instanceof Error ? error.message : String(error));
    async function loadAudio(file: File) {
      const revision = ++audioRevision;
      try {
        if (!/\.mp3$/i.test(file.name)) throw new Error("Choose an MP3 file");
        status.textContent = "Decoding " + file.name;
        context ??= new AudioContext({ sampleRate: 48000 });
        const bytes = await file.arrayBuffer();
        if (closed || revision !== audioRevision) return;
        const decoded = await context.decodeAudioData(bytes);
        if (closed || revision !== audioRevision) return;
        const next = localTrack(context, decoded, () => {
          session.pause();
          status.textContent = "Finished " + file.name + " · Play to replay";
        });
        ++transportRevision;
        track?.pause();
        session.pause();
        track = next;
        trackName = file.name;
        session.reset();
        session.step();
        describe();
        status.textContent = file.name + " ready · Press Play";
      } catch (error) {
        if (!closed && revision === audioRevision)
          status.textContent = file.name + " · " + detail(error);
      }
    }
    async function loadPreset(file: File) {
      const revision = ++presetRevision;
      try {
        if (!/\.milk$/i.test(file.name)) throw new Error("Choose a .milk preset");
        if (file.size > maxMilkBytes) throw new Error("Preset exceeds 256 KiB");
        const text = await file.text();
        if (closed || revision !== presetRevision) return;
        const next = /^\s*PSVERSION(?:_COMP|_WARP)?\s*=\s*[1-9]/im.test(text)
          ? programmableMilk(
              text,
              () => track?.read,
              () => zoomTrim,
            )
          : properties(parseMilk(text));
        if ("stages" in next) await session.prepare(next.stages);
        if (closed || revision !== presetRevision) return;
        drawAfterCommit = true;
        root.setProps(next);
        usesRecordedSignals = !!trace && !("stages" in next);
        presetName = file.name;
        describe();
        status.textContent = "Loaded " + file.name;
      } catch (error) {
        if (!closed && revision === presetRevision)
          status.textContent = file.name + " · " + detail(error);
      }
    }
    async function play() {
      const revision = ++transportRevision;
      if (track && context) {
        try {
          await context.resume();
          if (closed || revision !== transportRevision) return;
          track.play();
          status.textContent = "Playing " + trackName;
        } catch (error) {
          if (!closed && revision === transportRevision)
            status.textContent = "Playback failed · " + detail(error);
          return;
        }
      }
      session.resume();
    }
    const controls = yield* BrowserHost.mountEffect(
      Controls,
      { track: trackName },
      document.querySelector("#controls")!,
      {
        onEmit: (a) => {
          switch (a._tag) {
            case "Audio":
              if (a.files[0]) void loadAudio(a.files[0]);
              break;
            case "Preset":
              if (a.files[0]) void loadPreset(a.files[0]);
              break;
            case "Pause":
              ++transportRevision;
              session.pause();
              track?.pause();
              if (track) status.textContent = "Paused " + trackName;
              break;
            case "Resume":
              void play();
              break;
            case "Zoom":
              zoomTrim = a.value;
              break;
            case "Reset": {
              const running = session.stats().running;
              ++transportRevision;
              track?.reset();
              session.reset();
              session.step();
              if (track) {
                if (running) void play();
                else status.textContent = trackName + " ready · Press Play";
              }
              break;
            }
            case "Step":
              ++transportRevision;
              session.pause();
              track?.step();
              session.step();
              if (track) status.textContent = "Stepped " + trackName;
              break;
            case "Close":
              Deferred.doneUnsafe(stop, Effect.void);
              break;
          }
        },
      },
    );
    yield* Effect.addFinalizer(() =>
      Effect.promise(async () => {
        closed = true;
        track?.pause();
        if (context && context.state !== "closed") await context.close();
      }),
    );
    onDropReady((files) => {
      if (files.length !== 1) {
        ++presetRevision;
        status.textContent = "Drop one .milk preset at a time";
        return;
      }
      controls.send(Action.Preset({ files }));
    });
    if (query.has("probe")) {
      Object.assign(window, { widmoGraph: { step: session.step, stats: session.stats } });
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          Reflect.deleteProperty(window, "widmoGraph");
        }),
      );
    }
    status.textContent = "Ready";
    if (query.get("clock") !== "manual") session.resume();
    yield* Effect.raceFirst(Deferred.await(stop), session.failure);
  });
