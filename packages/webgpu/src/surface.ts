import { Deferred, Effect } from "effect";

type FailureKind = "Unsupported" | "Device" | "Shader" | "Surface" | "DeviceLost";
interface GpuFailure {
  readonly _tag: FailureKind;
  readonly message: string;
}
export const failure = (_tag: FailureKind, detail: unknown): GpuFailure => ({
  _tag,
  message: String(detail),
});

/**
 * One device and how it fails, in a caller-owned scope. Canvases attach to it with
 * `attachCanvas`; a device that fails fails every one of them, once.
 */
export const openDevice = () =>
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
    return {
      device,
      format: gpu.getPreferredCanvasFormat(),
      fail,
      failure: Deferred.await(failed),
      adapter: adapter.info,
    };
  });
export type GpuDevice = Effect.Success<ReturnType<typeof openDevice>>;

/** A canvas presenting from a device, until the caller's scope closes. */
export const attachCanvas = ({ device, format }: GpuDevice, canvas: HTMLCanvasElement) =>
  Effect.gen(function* () {
    const context = canvas.getContext("webgpu");
    if (!context)
      return yield* Effect.fail(failure("Unsupported", "No WebGPU canvas context available"));
    yield* Effect.acquireRelease(
      Effect.try({
        try: () => context.configure({ device, format, alphaMode: "opaque" }),
        catch: (cause) => failure("Surface", cause),
      }),
      () => Effect.sync(() => context.unconfigure()),
    );
    return context;
  });

/** One device, one canvas, one caller-owned Effect scope. */
export const openSurface = (canvas: HTMLCanvasElement) =>
  Effect.gen(function* () {
    const gpu = yield* openDevice();
    const context = yield* attachCanvas(gpu, canvas);
    return { ...gpu, context };
  });
