import { Renderer } from "@effect/ui";
import { BrowserHost } from "@effect/ui/html";
import { Cause, Deferred, Effect, Fiber } from "effect";
import { GpuTarget, makeHost } from "@widmo/ui-webgpu";
import { openSession } from "@widmo/webgpu";
import { Controls } from "./controls";
import { Triangle } from "./triangle";
import "./style.css";
import { showFirstLight } from "./first-light";

const canvas = document.querySelector("canvas")!;
const status = document.querySelector<HTMLOutputElement>("#status")!;
const query = new URLSearchParams(location.search);
const triangle = query.get("scene") === "triangle";
canvas.setAttribute(
  "aria-label",
  triangle ? "Vertex-coloured triangle" : "First Light stereo waveform and recursive trails",
);
document.querySelector("header span")!.textContent = triangle
  ? "GPU host / triangle"
  : "First Light / stereo feedback";
const main = Effect.scoped(
  Effect.gen(function* () {
    if (!triangle) return yield* showFirstLight(canvas, status, query);
    const session = yield* openSession(canvas);
    const { host, container } = makeHost(session.present);
    const root = yield* Renderer.mount(Triangle, {}, container).pipe(
      Effect.provide(Renderer.layer(host)),
      Effect.provideService(GpuTarget, { kind: "WidmoGpuTarget" }),
    );
    const stop = yield* Deferred.make<void>();
    yield* BrowserHost.mountEffect(Controls, {}, document.querySelector("#controls")!, {
      onEmit: (action) => {
        if (action._tag === "Close") Deferred.doneUnsafe(stop, Effect.void);
        else root.send(action);
      },
    });
    status.textContent = "Ready";
    yield* Effect.raceFirst(Deferred.await(stop), session.failure);
  }),
).pipe(
  Effect.tap(() =>
    Effect.sync(() => {
      status.textContent = "Session closed";
    }),
  ),
  Effect.catch((error) =>
    Effect.sync(() => {
      status.textContent =
        error._tag === "DeviceLost" ? "GPU device lost. " + error.message : error.message;
    }),
  ),
  Effect.catchCause((cause) =>
    Effect.sync(() => {
      status.textContent = Cause.pretty(cause);
    }),
  ),
);
const fiber = Effect.runFork(main);
const close = () => Effect.runFork(Fiber.interrupt(fiber));
window.addEventListener("pagehide", close, { once: true });
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    window.removeEventListener("pagehide", close);
    close();
  });
