import { Effect } from "effect";
import { openGraphEngine } from "./graph-session";
import type { FrameInput } from "./graph";
import { failure, openSurface, type GpuDevice } from "./surface";

/** A preset's picture, perhaps still dissolving in from a snapshot of the one before. */
export interface Picture {
  readonly live: GPUTextureView;
  readonly previous: GPUTextureView;
  readonly fraction: number;
}

/**
 * How B goes onto A, at the mix's amount. Fade is a crossfade; the others lay B over A by
 * a blend of the two, so at the far end of the mix the picture is that blend, not B.
 */
export const blends = ["Fade", "Add", "Screen", "Multiply", "Difference"] as const;
export type Blend = (typeof blends)[number];

const shader = `
@group(0) @binding(0) var sampling: sampler;
@group(0) @binding(1) var oldA: texture_2d<f32>;
@group(0) @binding(2) var liveA: texture_2d<f32>;
@group(0) @binding(3) var oldB: texture_2d<f32>;
@group(0) @binding(4) var liveB: texture_2d<f32>;
@group(0) @binding(5) var<uniform> amounts: vec4f;

struct Vertex { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn vertex(@builtin(vertex_index) i: u32) -> Vertex {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Vertex(vec4f(uv * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv);
}
fn linear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}
fn encoded(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1. / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
fn sampleDeck(before: texture_2d<f32>, after: texture_2d<f32>, phase: f32, uv: vec2f) -> vec3f {
  if (phase >= 1.) { return linear(textureSampleLevel(after, sampling, uv, 0.).rgb); }
  let previous = linear(textureSampleLevel(before, sampling, uv, 0.).rgb);
  if (phase <= 0.) { return previous; }
  return mix(previous, linear(textureSampleLevel(after, sampling, uv, 0.).rgb), phase);
}
// What B makes of A in each blend, in linear light, in the order of the blends above.
fn blended(a: vec3f, b: vec3f) -> vec3f {
  let mode = u32(amounts.w);
  if (mode == 1u) { return min(a + b, vec3f(1.)); }
  if (mode == 2u) { return 1. - (1. - a) * (1. - b); }
  if (mode == 3u) { return a * b; }
  if (mode == 4u) { return abs(a - b); }
  return b;
}
@fragment fn fragment(v: Vertex) -> @location(0) vec4f {
  // Only a crossfade shows B alone at the far end; every blend still shows A at the near.
  let fade = amounts.w == 0.;
  if (amounts.z == 0. && amounts.x >= 1.) { return textureSampleLevel(liveA, sampling, v.uv, 0.); }
  if (fade && amounts.z == 1. && amounts.y >= 1.) { return textureSampleLevel(liveB, sampling, v.uv, 0.); }
  if (amounts.z == 0.) { return vec4f(encoded(sampleDeck(oldA, liveA, amounts.x, v.uv)), 1.); }
  if (fade && amounts.z == 1.) { return vec4f(encoded(sampleDeck(oldB, liveB, amounts.y, v.uv)), 1.); }
  let a = sampleDeck(oldA, liveA, amounts.x, v.uv);
  let b = sampleDeck(oldB, liveB, amounts.y, v.uv);
  return vec4f(encoded(mix(a, blended(a, b), amounts.z)), 1.);
}`;

/**
 * The pass that blends two pictures, each with its own dissolve, into any texture view,
 * on a device the caller owns. It can draw several times a frame, into several views.
 */
export const openCompositor = (gpu: GpuDevice) =>
  Effect.gen(function* () {
    const { device, format } = gpu;
    const module = device.createShaderModule({ code: shader });
    const pipeline = yield* Effect.tryPromise({
      try: () =>
        device.createRenderPipelineAsync({
          layout: "auto",
          vertex: { module, entryPoint: "vertex" },
          fragment: { module, entryPoint: "fragment", targets: [{ format }] },
        }),
      catch: (cause) => failure("Shader", cause),
    });
    const uniform = yield* Effect.acquireRelease(
      Effect.sync(() =>
        device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      ),
      (resource) => Effect.sync(() => resource.destroy()),
    );
    // A picture of nothing, for a Mix input with no cable in it.
    const blank = yield* Effect.acquireRelease(
      Effect.sync(() =>
        device.createTexture({
          size: [1, 1],
          format,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
        }),
      ),
      (texture) => Effect.sync(() => texture.destroy()),
    );
    const blankView = blank.createView();
    const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const layout = pipeline.getBindGroupLayout(0);
    const amounts = new Float32Array(4);
    // Bind groups for the last few pairs of pictures drawn, so each screen keeps its own.
    type Cached = readonly [GPUTextureView, GPUTextureView, GPUTextureView, GPUTextureView];
    let groups: Array<{ readonly views: Cached; readonly group: GPUBindGroup }> = [];
    function groupFor(a: Picture, b: Picture) {
      const views: Cached = [a.previous, a.live, b.previous, b.live];
      const hit = groups.find((it) => it.views.every((view, i) => view === views[i]));
      if (hit) return hit.group;
      const group = device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: sampler },
          ...views.map((resource, i) => ({ binding: i + 1, resource })),
          { binding: 5, resource: { buffer: uniform } },
        ],
      });
      groups = [{ views, group }, ...groups].slice(0, 8);
      return group;
    }
    // Each draw writes its amounts and submits before the next, so one uniform serves all.
    function draw(
      view: GPUTextureView,
      a: Picture,
      b: Picture,
      mix: number,
      blend: Blend = "Fade",
    ) {
      const group = groupFor(a, b);
      amounts[0] = a.fraction;
      amounts[1] = b.fraction;
      amounts[2] = mix;
      amounts[3] = blends.indexOf(blend);
      device.queue.writeBuffer(uniform, 0, amounts);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    }
    /** A texture of the given size, painted once. Dispose of it when it is done with. */
    function capture(width: number, height: number, paint: (view: GPUTextureView) => void) {
      const texture = device.createTexture({
        size: [Math.max(1, width), Math.max(1, height)],
        format,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const view = texture.createView();
      try {
        paint(view);
        return { view, dispose: () => texture.destroy() };
      } catch (cause) {
        texture.destroy();
        throw cause;
      }
    }
    return {
      draw,
      capture,
      blank: { live: blankView, previous: blankView, fraction: 1 } satisfies Picture,
      /** Capture errors from this candidate without poisoning an already running device. */
      validateCandidate: (warm: () => void) =>
        Effect.tryPromise({
          try: async () => {
            device.pushErrorScope("out-of-memory");
            device.pushErrorScope("validation");
            let synchronousError: unknown;
            try {
              warm();
            } catch (error) {
              synchronousError = error;
            }
            const validation = device.popErrorScope();
            const memory = device.popErrorScope();
            const [invalid, exhausted] = await Promise.all([
              validation,
              memory,
              device.queue.onSubmittedWorkDone(),
            ]);
            if (synchronousError) throw synchronousError;
            if (invalid || exhausted) throw new Error((invalid ?? exhausted)!.message);
          },
          catch: (cause) => failure("Shader", cause),
        }),
    };
  });

/** A preset drawn off screen, at the size of the canvas it will be shown on. */
export const openLayer = (
  surface: GpuDevice & { readonly context: GPUCanvasContext },
  canvas: HTMLCanvasElement,
  input: FrameInput,
) => openGraphEngine(canvas, input, surface, true);

/** A single presentation surface. Child graph scopes own their histories and authored outputs. */
export const openGraphMixer = (canvas: HTMLCanvasElement) =>
  Effect.gen(function* () {
    const surface = yield* openSurface(canvas);
    const compositor = yield* openCompositor(surface);
    return {
      openLayer: (input: FrameInput) => openLayer(surface, canvas, input),
      validateCandidate: compositor.validateCandidate,
      present: (a: Picture, b: Picture, mix: number) =>
        compositor.draw(surface.context.getCurrentTexture().createView(), a, b, mix),
      snapshot: (deck: Picture) =>
        compositor.capture(canvas.width, canvas.height, (view) =>
          compositor.draw(view, deck, deck, 0),
        ),
      fail: (cause: unknown) => surface.fail(failure("Surface", cause)),
      failure: surface.failure,
    };
  });
