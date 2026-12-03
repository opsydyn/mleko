import { Effect } from "effect";
import { openGraphEngine } from "./graph-session";
import type { FrameInput } from "./graph";
import { failure, openSurface } from "./surface";

interface Picture {
  readonly live: GPUTextureView;
  readonly previous: GPUTextureView;
  readonly fraction: number;
}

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
@fragment fn fragment(v: Vertex) -> @location(0) vec4f {
  if (amounts.z == 0. && amounts.x >= 1.) { return textureSampleLevel(liveA, sampling, v.uv, 0.); }
  if (amounts.z == 1. && amounts.y >= 1.) { return textureSampleLevel(liveB, sampling, v.uv, 0.); }
  if (amounts.z == 0.) { return vec4f(encoded(sampleDeck(oldA, liveA, amounts.x, v.uv)), 1.); }
  if (amounts.z == 1.) { return vec4f(encoded(sampleDeck(oldB, liveB, amounts.y, v.uv)), 1.); }
  let a = sampleDeck(oldA, liveA, amounts.x, v.uv);
  let b = sampleDeck(oldB, liveB, amounts.y, v.uv);
  return vec4f(encoded(mix(a, b, amounts.z)), 1.);
}`;

/** A single presentation surface. Child graph scopes own their histories and authored outputs. */
export const openGraphMixer = (canvas: HTMLCanvasElement) =>
  Effect.gen(function* () {
    const surface = yield* openSurface(canvas);
    const { device, context, format } = surface;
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
    const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const layout = pipeline.getBindGroupLayout(0);
    const amounts = new Float32Array(4);
    let cached:
      | {
          a: GPUTextureView;
          oldA: GPUTextureView;
          b: GPUTextureView;
          oldB: GPUTextureView;
          group: GPUBindGroup;
        }
      | undefined;
    function draw(view: GPUTextureView, a: Picture, b: Picture, mix: number) {
      if (
        !cached ||
        cached.a !== a.live ||
        cached.oldA !== a.previous ||
        cached.b !== b.live ||
        cached.oldB !== b.previous
      ) {
        const group = device.createBindGroup({
          layout,
          entries: [
            { binding: 0, resource: sampler },
            { binding: 1, resource: a.previous },
            { binding: 2, resource: a.live },
            { binding: 3, resource: b.previous },
            { binding: 4, resource: b.live },
            { binding: 5, resource: { buffer: uniform } },
          ],
        });
        cached = { a: a.live, oldA: a.previous, b: b.live, oldB: b.previous, group };
      }
      amounts[0] = a.fraction;
      amounts[1] = b.fraction;
      amounts[2] = mix;
      device.queue.writeBuffer(uniform, 0, amounts);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, cached.group);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    }
    function snapshot(deck: Picture) {
      const texture = device.createTexture({
        size: [canvas.width, canvas.height],
        format,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const view = texture.createView();
      try {
        draw(view, deck, deck, 0);
        return { view, dispose: () => texture.destroy() };
      } catch (cause) {
        texture.destroy();
        throw cause;
      }
    }
    return {
      openLayer: (input: FrameInput) => openGraphEngine(canvas, input, surface, true),
      /** Capture errors from this candidate without poisoning an already running surface. */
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
      present: (a: Picture, b: Picture, mix: number) =>
        draw(context.getCurrentTexture().createView(), a, b, mix),
      snapshot,
      fail: (cause: unknown) => surface.fail(failure("Surface", cause)),
      failure: surface.failure,
    };
  });
