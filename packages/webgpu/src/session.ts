import { Effect } from "effect";
import type { DrawMesh, Geometry } from "./index";
import { openSurface, failure } from "./surface";
const shader = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
}
@vertex fn vertex(@location(0) xy: vec2f, @location(1) rgb: vec3f) -> Vertex {
  return Vertex(vec4f(xy, 0.0, 1.0), rgb);
}
@fragment fn fragment(v: Vertex) -> @location(0) vec4f { return vec4f(v.color, 1.0); }
`;
interface Allocation {
  readonly buffer: GPUBuffer;
  vertices: Geometry;
}

export const openSession = (canvas: HTMLCanvasElement) =>
  Effect.gen(function* () {
    const surface = yield* openSurface(canvas);
    const { device, context, format, fail } = surface;
    let closed = false;
    const pipeline = yield* Effect.tryPromise({
      try: async () => {
        const module = device.createShaderModule({ code: shader });
        const errors = (await module.getCompilationInfo()).messages.filter(
          (m) => m.type === "error",
        );
        if (errors.length)
          throw new Error(errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("\n"));
        return device.createRenderPipelineAsync({
          layout: "auto",
          vertex: {
            module,
            entryPoint: "vertex",
            buffers: [
              {
                arrayStride: 20,
                attributes: [
                  { shaderLocation: 0, offset: 0, format: "float32x2" },
                  { shaderLocation: 1, offset: 8, format: "float32x3" },
                ],
              },
            ],
          },
          fragment: { module, entryPoint: "fragment", targets: [{ format }] },
          primitive: { topology: "triangle-list" },
        });
      },
      catch: (cause) => failure("Shader", cause),
    });

    const allocated = new Map<object, Allocation>();
    let draws: Allocation[] = [];
    let frame: number | undefined;
    function draw() {
      frame = undefined;
      if (closed || !canvas.clientWidth || !canvas.clientHeight) return;
      try {
        const limit = device.limits.maxTextureDimension2D;
        const scale = Math.min(
          devicePixelRatio,
          limit / canvas.clientWidth,
          limit / canvas.clientHeight,
        );
        const width = Math.max(1, Math.round(canvas.clientWidth * scale));
        const height = Math.max(1, Math.round(canvas.clientHeight * scale));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: context!.getCurrentTexture().createView(),
              clearValue: [0.025, 0.03, 0.035, 1],
              loadOp: "clear",
              storeOp: "store",
            },
          ],
        });
        pass.setPipeline(pipeline);
        for (const mesh of draws) {
          pass.setVertexBuffer(0, mesh.buffer);
          pass.draw(mesh.vertices.length);
        }
        pass.end();
        device.queue.submit([encoder.finish()]);
      } catch (cause) {
        fail(failure("Surface", cause));
      }
    }
    function invalidate() {
      if (!closed && frame === undefined) frame = requestAnimationFrame(draw);
    }
    const observer = new ResizeObserver(invalidate);
    observer.observe(canvas);
    window.addEventListener("resize", invalidate);
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        closed = true;
        observer.disconnect();
        window.removeEventListener("resize", invalidate);
        if (frame !== undefined) cancelAnimationFrame(frame);
        for (const mesh of allocated.values()) mesh.buffer.destroy();
        allocated.clear();
        draws = [];
      }),
    );
    function present(scene: ReadonlyArray<DrawMesh>) {
      if (closed) return;
      try {
        const live = new Set(scene.map((mesh) => mesh.id));
        for (const [id, entry] of allocated) {
          if (!live.has(id)) {
            entry.buffer.destroy();
            allocated.delete(id);
          }
        }
        draws = scene.map(({ id, vertices }) => {
          const size = vertices.length * 20;
          const previous = allocated.get(id);
          if (previous?.vertices === vertices) return previous;
          const buffer =
            previous && size === previous.buffer.size
              ? previous.buffer
              : device.createBuffer({
                  size,
                  usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                });
          if (previous && previous.buffer !== buffer) previous.buffer.destroy();
          const entry = { buffer, vertices };
          allocated.set(id, entry);
          device.queue.writeBuffer(buffer, 0, new Float32Array(vertices.flat()));
          return entry;
        });
        invalidate();
      } catch (cause) {
        fail(failure("Device", cause));
      }
    }
    return { present, failure: surface.failure, adapter: surface.adapter };
  });
