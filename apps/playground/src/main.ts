import { Renderer } from "effect/ui";
import { BrowserHost } from "effect/ui/html";
import { Cause, Deferred, Effect, Fiber } from "effect";
import { GpuTarget, makeHost } from "@mleko/ui-webgpu";
import { openSession } from "@mleko/webgpu";
import { Controls } from "./controls";
import type { RepairOffer } from "./preset-repair";
import { Shell } from "./shell";
import { Triangle } from "./triangle";
import { showScreens } from "./screens";
import { showRack } from "./rack-scene";
import { showRackView } from "./rack-view-scene";
import "virtual:mleko.css";
import { showFirstLight } from "./first-light";
import { browserChoices } from "./choices";
import type { Skin } from "./brand/brand";

const query = new URLSearchParams(location.search);
const triangle = query.get("scene") === "triangle";
const screens = query.get("scene") === "screens";
const rack = query.get("scene") === "rack";
const rackView = query.get("scene") === "rack-view";
const showTriangle = (canvas: HTMLCanvasElement, status: HTMLOutputElement) =>
  Effect.gen(function* () {
    const session = yield* openSession(canvas);
    const { host, container } = makeHost(session.present);
    const root = yield* Renderer.mount(Triangle, {}, container).pipe(
      Effect.provide(Renderer.layer(host)),
      Effect.provideService(GpuTarget, { kind: "MlekoGpuTarget" }),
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
  });

const main = Effect.scoped(
  Effect.gen(function* () {
    let repair: RepairOffer | undefined;
    let drop: ((files: readonly File[]) => void) | undefined;
    // The theme the shell last chose, and who to tell when it changes.
    let skin: Skin = "Standard";
    let skinned: ((skin: Skin) => void) | undefined;
    const shell = yield* BrowserHost.mountEffect(
      Shell,
      { triangle, acceptsPresets: false },
      document.querySelector("#playground")!,
      {
        onEmit: (event) => {
          if (event._tag === "Repair") return repair?.load();
          if (event._tag === "Drop") return drop?.(event.files);
          skin = event.skin;
          skinned?.(skin);
        },
      },
    );
    const canvas = document.querySelector("canvas")!;
    const status = document.querySelector<HTMLOutputElement>("#status")!;
    const session = triangle
      ? showTriangle(canvas, status)
      : screens
        ? showScreens(status)
        : rack
          ? showRack(status)
          : rackView
            ? showRackView(status)
            : showFirstLight(
                canvas,
                status,
                query,
                (handler) => {
                  drop = handler;
                  shell.setProps({ triangle, acceptsPresets: true });
                },
                (offer) => {
                  if (repair === offer) return;
                  repair = offer;
                  shell.setProps({
                    triangle,
                    acceptsPresets: true,
                    repairLabel: offer ? "Load repaired copy" : undefined,
                  });
                },
                (handler) => {
                  skinned = handler;
                  handler(skin);
                },
              );
    yield* Effect.scoped(session).pipe(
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
    repair = undefined;
    drop = undefined;
    skinned = undefined;
    shell.setProps({ triangle, acceptsPresets: false });
    // Keep terminal diagnostics visible until the page itself is released.
    yield* Effect.never;
  }),
);
// The shell keeps the theme in the browser's own storage.
const fiber = Effect.runFork(main.pipe(Effect.provide(browserChoices)));
const close = () => Effect.runFork(Fiber.interrupt(fiber));
window.addEventListener("pagehide", close, { once: true });
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    window.removeEventListener("pagehide", close);
    close();
  });
