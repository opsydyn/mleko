import { Renderer, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Deferred, Effect, Schema } from "effect";
import { FirstLight, firstLightInput, type Perturbation } from "@widmo/visuals";
import { GpuTarget, makeHost } from "@widmo/ui-webgpu";
import { openGraphSession } from "@widmo/webgpu";
import traceUrl from "../../../verification/reference/signals.f32?url";
import { button } from "./controls.css";
const Action = UiSchema.TaggedEnum({ Pause: {}, Resume: {}, Step: {}, Reset: {}, Close: {} });
const Controls = Html.component({
  name: "Transport",
  message: Action,
  events: Action,
  model: Schema.Null,
}).make({
  init: () => null,
  update: ($, a) => $.emit(a),
  view: (h) =>
    h.div(
      h.button.class(button).on("click", Action.Pause()).children("Pause"),
      h.button.class(button).on("click", Action.Resume()).children("Resume"),
      h.button.class(button).on("click", Action.Step()).children("Step"),
      h.button.class(button).on("click", Action.Reset()).children("Reset"),
      h.button.class(button).on("click", Action.Close()).children("Close session"),
    ),
});
export const showFirstLight = (
  canvas: HTMLCanvasElement,
  status: HTMLOutputElement,
  query: URLSearchParams,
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
    const session = yield* openGraphSession(
      canvas,
      firstLightInput(trace, allowed.includes(perturb) ? (perturb as Perturbation) : "none"),
    );
    const { host, container } = makeHost(() => {}, session.reconcile);
    yield* Renderer.mount(FirstLight, {}, container).pipe(
      Effect.provide(Renderer.layer(host)),
      Effect.provideService(GpuTarget, { kind: "WidmoGpuTarget" }),
    );
    const stop = yield* Deferred.make<void>();
    yield* BrowserHost.mountEffect(Controls, {}, document.querySelector("#controls")!, {
      onEmit: (a) => {
        switch (a._tag) {
          case "Pause":
            session.pause();
            break;
          case "Resume":
            session.resume();
            break;
          case "Reset":
            session.reset();
            session.step();
            break;
          case "Step":
            session.pause();
            session.step();
            break;
          case "Close":
            Deferred.doneUnsafe(stop, Effect.void);
            break;
        }
      },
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
