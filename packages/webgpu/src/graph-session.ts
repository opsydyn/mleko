import {
  type SampledPixels,
  decodeVolume,
  decodeSampledImage,
  uploadSampledImage,
} from "./sampled-image";
import { Effect } from "effect";
import { failure, openSurface } from "./surface";
import { auxiliaryTargets, validateGraph, type Stage, type FrameInput } from "./graph";

export const openGraphSession = (canvas: HTMLCanvasElement, input: FrameInput) =>
  Effect.flatMap(openSurface(canvas), (surface) => openGraphEngine(canvas, input, surface));

/** Each instance owns its complete feedback history, regardless of its destination. */
export const openGraphEngine = (
  canvas: HTMLCanvasElement,
  input: FrameInput,
  { device, context, format, fail, ...surface }: Effect.Success<ReturnType<typeof openSurface>>,
  offscreen = false,
) =>
  Effect.gen(function* () {
    let output: GPUTexture | undefined;
    let outputView: GPUTextureView | undefined;
    let uniformData = new Float32Array(input.uniformFloats ?? 16),
      storageData = new Float32Array(input.storageFloats);
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    let uniform = buffer(uniformData.byteLength, GPUBufferUsage.UNIFORM),
      storage = buffer(storageData.byteLength, GPUBufferUsage.STORAGE);
    const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const dataLayout: GPUBindGroupLayoutEntry[] = [
      { binding: 0, visibility, buffer: { type: "uniform" } },
      { binding: 3, visibility, buffer: { type: "read-only-storage" } },
    ];
    const dataEntries = (): GPUBindGroupEntry[] => [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 3, resource: { buffer: storage } },
    ];
    const localLayout = device.createBindGroupLayout({ entries: dataLayout });
    let localGroup = device.createBindGroup({ layout: localLayout, entries: dataEntries() });
    // Fixed sampler bindings let a shader sample one view with several filter/address modes.
    const samplerLayouts = [8, 9, 10, 11].map((binding) => ({
      binding,
      visibility: GPUShaderStage.FRAGMENT,
      sampler: {},
    }));
    const layout = device.createBindGroupLayout({
      entries: [
        ...dataLayout,
        ...samplerLayouts,
        { binding: 1, visibility, sampler: {} },
        { binding: 2, visibility, texture: {} },
      ],
    });
    const auxLayouts = Array.from({ length: 3 }, (_, index) =>
      device.createBindGroupLayout({
        entries: [
          ...dataLayout,
          ...samplerLayouts,
          { binding: 1, visibility, sampler: {} },
          { binding: 2, visibility, texture: {} },
          ...Array.from({ length: index + 1 }, (_, i) => ({
            binding: 4 + i,
            visibility,
            texture: {},
          })),
          { binding: 7, visibility, sampler: {} },
        ],
      }),
    );
    const sampler = device.createSampler({ minFilter: "linear", magFilter: "linear" });
    const repeatSampler = device.createSampler({
      minFilter: "linear",
      magFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
      addressModeW: "repeat",
    });
    const samplerEntries = [
      sampler,
      repeatSampler,
      device.createSampler({}),
      device.createSampler({ addressModeU: "repeat", addressModeV: "repeat" }),
    ].map((resource, index) => ({ binding: 8 + index, resource }));
    const sampledLayout = (viewDimension: GPUTextureViewDimension) =>
      device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        ],
      });
    const imageLayout = sampledLayout("2d"),
      volumeLayout = sampledLayout("3d");
    const pipelineLayouts = (base: GPUBindGroupLayout) => ({
      volume: device.createPipelineLayout({ bindGroupLayouts: [base, volumeLayout] }),
      standard: device.createPipelineLayout({ bindGroupLayouts: [base] }),
      sampled: device.createPipelineLayout({ bindGroupLayouts: [base, imageLayout] }),
    });
    const mainLayouts = pipelineLayouts(layout);
    const auxiliaryLayouts = auxLayouts.map(pipelineLayouts);
    const localLayouts = pipelineLayouts(localLayout);
    const imageRequests = new AbortController();
    const decodedImages = new WeakMap<Stage, SampledPixels>();
    const loadingImages = new Map<string | NonNullable<Stage["volume"]>, Promise<SampledPixels>>();
    const imageSource = (stage: Stage) => stage.volume ?? stage.imagePixels ?? stage.imageUrl;
    const images = new Map<
      string | NonNullable<Stage["volume"]> | NonNullable<Stage["imagePixels"]>,
      ReturnType<typeof uploadSampledImage>
    >();
    async function prepareImage(stage: Stage) {
      if (stage.volume && (stage.imageUrl || stage.imagePixels))
        throw new Error("Multiple sampled images on stage");
      if (stage.imagePixels) {
        const { width, height, data } = stage.imagePixels;
        if (
          stage.imageUrl ||
          !Number.isSafeInteger(width) ||
          !Number.isSafeInteger(height) ||
          Math.min(width, height) < 1 ||
          Math.max(width, height) > device.limits.maxTextureDimension2D ||
          data.length !== width * height * 4
        )
          throw new Error("Invalid sampled RGBA image");
        return;
      }
      const url = stage.volume ?? stage.imageUrl;
      if (!url || decodedImages.has(stage)) return;
      let loading = loadingImages.get(url);
      if (!loading) {
        loading = (
          typeof url !== "string"
            ? decodeVolume(url, device.limits.maxTextureDimension3D, imageRequests.signal)
            : decodeSampledImage(url, device.limits.maxTextureDimension2D, imageRequests.signal)
        ).finally(() => loadingImages.delete(url));
        loadingImages.set(url, loading);
      }
      decodedImages.set(stage, await loading);
    }
    function releaseUnusedImages(stages: readonly Stage[]) {
      for (const [url, image] of images)
        if (!stages.some((stage) => imageSource(stage) === url)) {
          image.texture.destroy();
          images.delete(url);
        }
    }
    const compiled = new Map<Stage, GPURenderPipeline>();
    let occurrences = new Uint32Array(0);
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
    const scratch = new Map<string, ReturnType<typeof target>>();
    const auxGroups = new Map<Stage, Map<GPUTextureView, GPUBindGroup>>();
    function target(
      width = canvas.width,
      height = canvas.height,
      textureFormat: GPUTextureFormat = "rgba8unorm",
    ) {
      const texture = device.createTexture({
        size: [width, height],
        format: textureFormat,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const view = texture.createView();
      const bind = (address: GPUSampler) =>
        device.createBindGroup({
          layout,
          entries: [
            ...dataEntries(),
            ...samplerEntries,
            { binding: 1, resource: address },
            { binding: 2, resource: view },
          ],
        });
      return { texture, view, group: bind(sampler), repeated: bind(repeatSampler) };
    }
    function freeTargets() {
      for (const h of history) h.texture.destroy();
      for (const t of scratch.values()) t.texture.destroy();
      scratch.clear();
      auxGroups.clear();
      history = [];
      output?.destroy();
      output = undefined;
      outputView = undefined;
      previous = 0;
    }
    const prepared = new WeakMap<Stage, GPURenderPipeline>();
    function descriptor(stage: Stage, module: GPUShaderModule): GPURenderPipelineDescriptor {
      const colorBlend: GPUBlendComponent = {
        srcFactor: "src-alpha",
        dstFactor: stage.blend === "add" ? "one" : "one-minus-src-alpha",
      };
      const blend: GPUBlendState | undefined = stage.blend
        ? {
            color: colorBlend,
            alpha:
              stage.alphaBlend === "match-color"
                ? colorBlend
                : { srcFactor: "one", dstFactor: "zero" },
          }
        : undefined;
      const color: GPUColorTargetState = {
        format: stage.target === "screen" ? format : (stage.format ?? "rgba8unorm"),
        ...(blend ? { blend } : {}),
      };
      const layouts = stage.auxiliary
        ? auxiliaryLayouts[auxiliaryTargets(stage).length - 1]!
        : stage.read === "none"
          ? localLayouts
          : mainLayouts;
      return {
        layout: stage.volume
          ? layouts.volume
          : imageSource(stage)
            ? layouts.sampled
            : layouts.standard,
        vertex: { module, entryPoint: "vertex" },
        fragment: { module, entryPoint: "fragment", targets: [color] },
        primitive: { topology: stage.topology ?? "triangle-list" },
      };
    }
    async function prepare(stages: readonly Stage[]) {
      validateGraph(stages);
      await Promise.all(
        [...new Set(stages)].map(async (stage) => {
          if (imageSource(stage)) await prepareImage(stage);
          if (compiled.has(stage) || prepared.has(stage)) return;
          device.pushErrorScope("validation");
          const module = device.createShaderModule({ code: stage.code });
          const scope = device.popErrorScope();
          const info = await module.getCompilationInfo();
          const error = await scope;
          const errors = info.messages.filter((m) => m.type === "error");
          if (error || errors.length)
            throw new Error(
              errors.map((e) => e.lineNum + " " + e.message).join("\n") || error?.message,
            );
          prepared.set(stage, await device.createRenderPipelineAsync(descriptor(stage, module)));
        }),
      );
    }
    function reconcile(stages: readonly Stage[], nextInput?: FrameInput) {
      if (closed) return;
      if (!stages.length) {
        ordered = [];
        compiled.clear();
        releaseUnusedImages([]);
        return;
      }
      try {
        validateGraph(stages);
        if (
          nextInput &&
          (nextInput.storageFloats !== storageData.length ||
            (nextInput.uniformFloats ?? 16) !== uniformData.length)
        ) {
          freeTargets();
          uniform.destroy();
          storage.destroy();
          uniformData = new Float32Array(nextInput.uniformFloats ?? 16);
          storageData = new Float32Array(nextInput.storageFloats);
          uniform = buffer(uniformData.byteLength, GPUBufferUsage.UNIFORM);
          storage = buffer(storageData.byteLength, GPUBufferUsage.STORAGE);
          localGroup = device.createBindGroup({ layout: localLayout, entries: dataEntries() });
        }
        if (
          stages.some((s) => !ordered.includes(s)) &&
          (scratch.size || stages.some((s) => s.target.startsWith("target:")))
        )
          freeTargets();
        for (const stage of stages) {
          const source = imageSource(stage);
          if (source && !images.has(source)) {
            const decoded = stage.imagePixels ?? decodedImages.get(stage);
            if (!decoded) throw new Error("Image stage must be prepared before use");
            images.set(
              source,
              uploadSampledImage(
                device,
                stage.volume ? volumeLayout : imageLayout,
                repeatSampler,
                decoded,
              ),
            );
          }
          if (!compiled.has(stage))
            compiled.set(
              stage,
              prepared.get(stage) ??
                device.createRenderPipeline(
                  descriptor(stage, device.createShaderModule({ code: stage.code })),
                ),
            );
        }
        for (const key of compiled.keys()) if (!stages.includes(key)) compiled.delete(key);
        releaseUnusedImages(stages);
        if (nextInput) input = nextInput;
        const seen = new Map<Stage, number>();
        occurrences = Uint32Array.from(stages, (stage) => {
          if (!stage.vertexRange) return 0;
          const occurrence = seen.get(stage) ?? 0;
          seen.set(stage, occurrence + 1);
          return occurrence;
        });
        ordered = stages;
      } catch (error) {
        if (offscreen) throw error;
        fail(failure("Shader", error));
      }
    }
    function step() {
      if (closed || !ordered.length) return;
      const width = canvas.clientWidth || (offscreen ? canvas.width : 0);
      const height = canvas.clientHeight || (offscreen ? canvas.height : 0);
      if (!width || !height) return;
      try {
        const scale = Math.min(
          canvas.clientWidth && canvas.clientHeight ? devicePixelRatio : 1,
          device.limits.maxTextureDimension2D / width,
          device.limits.maxTextureDimension2D / height,
        );
        const w = Math.max(1, Math.round(width * scale)),
          h = Math.max(1, Math.round(height * scale));
        if (history[0]?.texture.width !== w || history[0].texture.height !== h) {
          freeTargets();
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          if (offscreen) {
            output = device.createTexture({
              size: [w, h],
              format,
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
            });
            outputView = output.createView();
          }
          history = [target(), target()];
          for (const stage of ordered)
            if (stage.target.startsWith("target:") && !scratch.has(stage.target)) {
              const [sw, sh] = stage.dimensions?.(w, h) ?? [w, h];
              scratch.set(stage.target, target(sw, sh, stage.format));
            }
        }
        input.fill(tick, w, h, uniformData, storageData);
        device.queue.writeBuffer(uniform, 0, uniformData);
        device.queue.writeBuffer(storage, 0, storageData);
        const encoder = device.createCommandEncoder(),
          next = 1 - previous;
        let historyWritten = false;
        for (let i = 0; i < ordered.length; i++) {
          const stage = ordered[i]!,
            screen = stage.target === "screen";
          const occurrence = occurrences[i]!;
          const count = stage.vertexRange
            ? stage.vertexRange.count(storageData, occurrence)
            : typeof stage.vertices === "number"
              ? stage.vertices
              : stage.vertices(w);
          if (!count && stage.target === "history" && historyWritten) continue;
          const view = screen
            ? (outputView ?? context.getCurrentTexture().createView())
            : (scratch.get(stage.target) ?? history[stage.target === "previous" ? previous : next]!)
                .view;
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view,
                loadOp:
                  screen ||
                  scratch.has(stage.target) ||
                  (stage.target === "history" && !historyWritten)
                    ? "clear"
                    : "load",
                storeOp: "store",
                clearValue: [0, 0, 0, 1],
              },
            ],
          });
          historyWritten ||= stage.target === "history";
          pass.setPipeline(compiled.get(stage)!);
          const source =
            scratch.get(stage.read) ?? history[stage.read === "current" ? next : previous]!;
          const repeat = stage.addressMode === "repeat";
          let group = stage.read === "none" ? localGroup : repeat ? source.repeated : source.group;
          if (stage.auxiliary) {
            let groups = auxGroups.get(stage);
            if (!groups) {
              groups = new Map();
              auxGroups.set(stage, groups);
            }
            let cached = groups.get(source.view);
            if (!cached) {
              const keys = auxiliaryTargets(stage);
              cached = device.createBindGroup({
                layout: auxLayouts[keys.length - 1]!,
                entries: [
                  ...dataEntries(),
                  ...samplerEntries,
                  { binding: 1, resource: repeat ? repeatSampler : sampler },
                  { binding: 2, resource: source.view },
                  ...keys.map((key, i) => ({ binding: 4 + i, resource: scratch.get(key)!.view })),
                  { binding: 7, resource: sampler },
                ],
              });
              groups.set(source.view, cached);
            }
            group = cached;
          }
          pass.setBindGroup(0, group);
          const sampled = imageSource(stage);
          if (sampled) pass.setBindGroup(1, images.get(sampled)!.group);
          pass.draw(count, stage.instances ?? 1, occurrence * (stage.vertexRange?.stride ?? 0));
          pass.end();
        }
        device.queue.submit([encoder.finish()]);
        previous = next;
        tick++;
      } catch (err) {
        if (offscreen) throw err;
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
        imageRequests.abort();
        pause();
        freeTargets();
        uniform.destroy();
        storage.destroy();
        releaseUnusedImages([]);
        compiled.clear();
        ordered = [];
      }),
    );
    return {
      output: () => outputView,
      reconcile,
      prepare,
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
