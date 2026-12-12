import { Deferred, Effect } from "effect";
import { attachCanvas, openDevice } from "@widmo/webgpu";

// A test scene, as the triangle is: one device presenting to three screens, each cleared to
// its own colour. It proves the Rack view's screens can share one device.

const screens = [
  { name: "Main", colour: { r: 1, g: 0, b: 0, a: 1 } },
  { name: "Monitor 1", colour: { r: 0, g: 1, b: 0, a: 1 } },
  { name: "Monitor 2", colour: { r: 0, g: 0, b: 1, a: 1 } },
] as const;

export const showScreens = (status: HTMLOutputElement) =>
  Effect.gen(function* () {
    const gpu = yield* openDevice();
    const row = yield* Effect.acquireRelease(
      Effect.sync(() => document.body.appendChild(document.createElement("div"))),
      (row) => Effect.sync(() => row.remove()),
    );
    const encoder = gpu.device.createCommandEncoder();
    for (const screen of screens) {
      const canvas = row.appendChild(document.createElement("canvas"));
      canvas.width = 160;
      canvas.height = 90;
      canvas.setAttribute("aria-label", screen.name);
      const context = yield* attachCanvas(gpu, canvas);
      encoder
        .beginRenderPass({
          colorAttachments: [
            {
              view: context.getCurrentTexture().createView(),
              loadOp: "clear",
              storeOp: "store",
              clearValue: screen.colour,
            },
          ],
        })
        .end();
    }
    gpu.device.queue.submit([encoder.finish()]);
    status.textContent = "Ready";
    // Runs until the device fails, which fails every screen at once.
    yield* Deferred.await(yield* Deferred.make<void>()).pipe(Effect.raceFirst(gpu.failure));
  });
