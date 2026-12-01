import { Effect } from "effect";
import { failure, openSurface } from "./surface";
import { validateGraph, type Stage, type FrameInput } from "./graph";

export const openGraphSession = (canvas: HTMLCanvasElement, input: FrameInput) =>
  Effect.gen(function* () {
    const { device, context, format, fail, ...surface } = yield* openSurface(canvas);
    const uniformData = new Float32Array(input.uniformFloats ?? 16),
      storageData = new Float32Array(input.storageFloats);
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const uniform = buffer(uniformData.byteLength, GPUBufferUsage.UNIFORM),
      storage = buffer(storageData.byteLength, GPUBufferUsage.STORAGE);
    const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const dataLayout: GPUBindGroupLayoutEntry[] = [
      { binding: 0, visibility, buffer: { type: "uniform" } },
      { binding: 3, visibility, buffer: { type: "read-only-storage" } },
    ];
    const dataEntries: GPUBindGroupEntry[] = [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 3, resource: { buffer: storage } },
    ];
    const localLayout = device.createBindGroupLayout({ entries: dataLayout });
    const localPipeline = device.createPipelineLayout({ bindGroupLayouts: [localLayout] });
    const localGroup = device.createBindGroup({ layout: localLayout, entries: dataEntries });
    const layout = device.createBindGroupLayout({
      entries: [
        ...dataLayout,
        { binding: 1, visibility, sampler: {} },
        { binding: 2, visibility, texture: {} },
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const sampler = device.createSampler({ minFilter: "linear", magFilter: "linear" });
    const compiled = new Map<Stage, GPURenderPipeline>();
    let ordered: readonly Stage[] = [],
      history: ReturnType<typeof target>[] = [],
      previous = 0,
      tick = 0,
      closed = false;
    let running = false,
      request = 0,
      last = 0,
      deadline = 0;
    const intervals = new Float64Array(1800);
    let samples = 0;
    function target() {
      const texture = device.createTexture({
        size: [canvas.width, canvas.height],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const view = texture.createView();
      const group = device.createBindGroup({
        layout,
        entries: [
          ...dataEntries,
          { binding: 1, resource: sampler },
          { binding: 2, resource: view },
        ],
      });
      return { texture, view, group };
    }
    function freeTargets() {
      for (const h of history) h.texture.destroy();
      history = [];
      previous = 0;
    }
    function reconcile(stages: readonly Stage[], nextInput?: FrameInput) {
      if (closed) return;
      if (!stages.length) {
        ordered = [];
        compiled.clear();
        return;
      }
      try {
        validateGraph(stages);
        if (
          nextInput &&
          (nextInput.storageFloats !== storageData.length ||
            (nextInput.uniformFloats ?? 16) !== uniformData.length)
        )
          throw new Error("Scene frame input exceeds or differs from the session buffer layout");
        for (const stage of stages) {
          if (compiled.has(stage)) continue;
          const module = device.createShaderModule({ code: stage.code });
          void module.getCompilationInfo().then((info) => {
            const errors = info.messages.filter((x) => x.type === "error");
            if (errors.length)
              fail(failure("Shader", errors.map((e) => e.lineNum + " " + e.message).join("\n")));
          });
          const blend: GPUBlendState | undefined = stage.blend
            ? {
                color: {
                  srcFactor: "src-alpha",
                  dstFactor: stage.blend === "add" ? "one" : "one-minus-src-alpha",
                },
                alpha: { srcFactor: "one", dstFactor: "zero" },
              }
            : undefined;
          const color: GPUColorTargetState = {
            format: stage.target === "screen" ? format : "rgba8unorm",
            ...(blend ? { blend } : {}),
          };
          compiled.set(
            stage,
            device.createRenderPipeline({
              layout: stage.read === "none" ? localPipeline : pipelineLayout,
              vertex: { module, entryPoint: "vertex" },
              fragment: { module, entryPoint: "fragment", targets: [color] },
              primitive: { topology: stage.topology ?? "triangle-list" },
            }),
          );
        }
        for (const key of compiled.keys()) if (!stages.includes(key)) compiled.delete(key);
        if (nextInput) input = nextInput;
        ordered = stages;
      } catch (error) {
        fail(failure("Shader", error));
      }
    }
    function step() {
      if (closed || !ordered.length || !canvas.clientWidth || !canvas.clientHeight) return;
      try {
        const scale = Math.min(
          devicePixelRatio,
          device.limits.maxTextureDimension2D / canvas.clientWidth,
          device.limits.maxTextureDimension2D / canvas.clientHeight,
        );
        const w = Math.max(1, Math.round(canvas.clientWidth * scale)),
          h = Math.max(1, Math.round(canvas.clientHeight * scale));
        if (!history.length || canvas.width !== w || canvas.height !== h) {
          freeTargets();
          canvas.width = w;
          canvas.height = h;
          history = [target(), target()];
        }
        input.fill(tick, w, h, uniformData, storageData);
        device.queue.writeBuffer(uniform, 0, uniformData);
        device.queue.writeBuffer(storage, 0, storageData);
        const encoder = device.createCommandEncoder(),
          next = 1 - previous;
        for (let i = 0; i < ordered.length; i++) {
          const stage = ordered[i]!,
            screen = stage.target === "screen";
          const view = screen ? context.getCurrentTexture().createView() : history[next]!.view;
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view,
                loadOp: screen || i === 0 ? "clear" : "load",
                storeOp: "store",
                clearValue: [0, 0, 0, 1],
              },
            ],
          });
          pass.setPipeline(compiled.get(stage)!);
          pass.setBindGroup(
            0,
            stage.read === "none"
              ? localGroup
              : history[stage.read === "current" ? next : previous]!.group,
          );
          pass.draw(
            typeof stage.vertices === "number" ? stage.vertices : stage.vertices(w),
            stage.instances ?? 1,
          );
          pass.end();
        }
        device.queue.submit([encoder.finish()]);
        previous = next;
        tick++;
      } catch (err) {
        fail(failure("Surface", err));
      }
    }
    function frame(now: number) {
      if (!running || closed) return;
      if (now >= deadline - 1) {
        if (last) {
          intervals[samples % intervals.length] = now - last;
          samples++;
        }
        last = now;
        deadline = Math.max(deadline + 1000 / 60, now);
        step();
      }
      request = requestAnimationFrame(frame);
    }
    function pause() {
      running = false;
      cancelAnimationFrame(request);
      last = 0;
    }
    function resume() {
      if (closed || running) return;
      running = true;
      deadline = performance.now();
      request = requestAnimationFrame(frame);
    }
    function reset() {
      freeTargets();
      tick = 0;
      samples = 0;
      last = 0;
      input.reset();
    }
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        closed = true;
        pause();
        freeTargets();
        uniform.destroy();
        storage.destroy();
        compiled.clear();
        ordered = [];
      }),
    );
    return {
      reconcile,
      step,
      pause,
      resume,
      reset,
      ...surface,
      stats: () => ({
        tick,
        running,
        width: canvas.width,
        height: canvas.height,
        pipelines: compiled.size,
        history: history.length,
        intervals: Array.from(intervals.subarray(0, Math.min(samples, intervals.length))),
      }),
    };
  });
