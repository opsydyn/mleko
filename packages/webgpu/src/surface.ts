import { Deferred, Effect } from "effect";

type FailureKind = "Unsupported" | "Device" | "Shader" | "Surface" | "DeviceLost";
export interface GpuFailure {
  readonly _tag: FailureKind;
  readonly message: string;
}
export const failure = (_tag: FailureKind, detail: unknown): GpuFailure => ({
  _tag,
  message: String(detail),
});

/** One device, one canvas, one caller-owned Effect scope. */
export const openSurface = (canvas: HTMLCanvasElement) =>
  Effect.gen(function* () {
    const gpu = navigator.gpu;
    if (!gpu) return yield* Effect.fail(failure("Unsupported", "WebGPU is unavailable"));
    const adapter = yield* Effect.tryPromise({
      try: () => gpu.requestAdapter(),
      catch: (cause) => failure("Device", cause),
    });
    if (!adapter) return yield* Effect.fail(failure("Unsupported", "No WebGPU adapter available"));
    const device = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: () => adapter.requestDevice(),
        catch: (cause) => failure("Device", cause),
      }),
      (device) => Effect.sync(() => device.destroy()),
    );
    const failed = yield* Deferred.make<never, GpuFailure>();
    let closed = false;
    const fail = (error: GpuFailure) => {
      if (!closed) Deferred.doneUnsafe(failed, Effect.fail(error));
    };
    const onError = (event: GPUUncapturedErrorEvent) =>
      fail(failure("Device", event.error.message));
    device.addEventListener("uncapturederror", onError);
    void device.lost.then((info) => fail(failure("DeviceLost", info.message || info.reason)));
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        closed = true;
        device.removeEventListener("uncapturederror", onError);
      }),
    );
    const context = canvas.getContext("webgpu");
    if (!context)
      return yield* Effect.fail(failure("Unsupported", "No WebGPU canvas context available"));
    const format = gpu.getPreferredCanvasFormat();
    yield* Effect.acquireRelease(
      Effect.try({
        try: () => context.configure({ device, format, alphaMode: "opaque" }),
        catch: (cause) => failure("Surface", cause),
      }),
      () => Effect.sync(() => context.unconfigure()),
    );
    return {
      device,
      context,
      format,
      fail,
      failure: Deferred.await(failed),
      adapter: adapter.info,
    };
  });
