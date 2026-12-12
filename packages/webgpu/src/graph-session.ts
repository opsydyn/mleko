import { openDisplaySmoothing } from "./display-smoothing";
import {
  type SampledPixels,
  decodeVolume,
  decodeSampledImage,
  uploadSampledImage,
} from "./sampled-image";
import { Effect } from "effect";
import { createFramePacing } from "./frame-pacing";
import { failure, openSurface } from "./surface";
import {
  auxiliaryTargets,
  validateGraph,
  type Stage,
  type SampledImageSource,
  type FrameInput,
} from "./graph";

interface FeedbackOptions {
  readonly format: "rgba16float";
  readonly smoothDisplay?: boolean;
  /** A scene with this intermediate can size feedback independently of presentation. */
  readonly reference?:
    | {
        readonly required: `target:${string}`;
        readonly composite: `target:${string}`;
        readonly shortSide: number;
        readonly maxLongSide: number;
      }
    | undefined;
  readonly intermediates: readonly `target:${string}`[];
}

export const openGraphSession = (
  canvas: HTMLCanvasElement,
  input: FrameInput,
  feedback?: FeedbackOptions,
) =>
  Effect.flatMap(openSurface(canvas), (surface) =>
    openGraphEngine(canvas, input, surface, false, feedback),
  );

/** Each instance owns its complete feedback history, regardless of its destination. */
export const openGraphEngine = (
  canvas: HTMLCanvasElement,
  input: FrameInput,
  { device, context, format, fail, ...surface }: Effect.Success<ReturnType<typeof openSurface>>,
  offscreen = false,
  feedback?: FeedbackOptions,
) =>
  Effect.gen(function* () {
    // Pipeline and attachment formats must agree across allocation, replay and resize.
    const historyFormat = feedback?.format ?? "rgba8unorm";
    function attachment(stage: Stage): GPUTextureFormat {
      if (stage.target === "screen") return format;
      if (stage.target === "history" || stage.target === "previous") return historyFormat;
      return (
        stage.format ??
        (feedback?.intermediates.includes(stage.target) ? historyFormat : "rgba8unorm")
      );
    }
    const smooth =
      !offscreen && feedback?.smoothDisplay
        ? yield* openDisplaySmoothing(device, format)
        : undefined;
    let present: ((encoder: GPUCommandEncoder, view: GPUTextureView) => void) | undefined;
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
    let displayReady = false;
    let displayUniform: GPUBuffer | undefined;
    let displayGroup: GPUBindGroup | undefined;
    const dataEntries = (params = uniform): GPUBindGroupEntry[] => [
      { binding: 0, resource: { buffer: params } },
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
    const imageSource = (slot: SampledImageSource) =>
      slot.volume ?? slot.imagePixels ?? slot.imageUrl;
    function slots(stage: Stage): readonly SampledImageSource[] {
      if (stage.additionalImages?.length) {
        if (!imageSource(stage) || stage.additionalImages.some((slot) => !imageSource(slot)))
          throw new Error("Empty sampled image slot");
        if (2 + stage.additionalImages.length > device.limits.maxBindGroups)
          throw new Error("Sampled images exceed device bind group limit");
        return [stage, ...stage.additionalImages];
      }
      return imageSource(stage) ? [stage] : [];
    }
    const pipelineLayouts = (base: GPUBindGroupLayout) => {
      const cache = new Map<string, GPUPipelineLayout>();
      return (stage: Stage) => {
        const sources = slots(stage);
        const key = sources.map((slot) => (slot.volume ? "3" : "2")).join("");
        let result = cache.get(key);
        if (!result) {
          result = device.createPipelineLayout({
            bindGroupLayouts: [
              base,
              ...sources.map((slot) => (slot.volume ? volumeLayout : imageLayout)),
            ],
          });
          cache.set(key, result);
        }
        return result;
      };
    };
    const mainLayouts = pipelineLayouts(layout);
    const auxiliaryLayouts = auxLayouts.map(pipelineLayouts);
    const localLayouts = pipelineLayouts(localLayout);
    const imageRequests = new AbortController();
    const decodedImages = new WeakMap<SampledImageSource, SampledPixels>();
    const loadingImages = new Map<string | NonNullable<Stage["volume"]>, Promise<SampledPixels>>();
    const stageGroups = new WeakMap<Stage, readonly GPUBindGroup[]>();
    const images = new Map<
      string | NonNullable<Stage["volume"]> | NonNullable<Stage["imagePixels"]>,
      ReturnType<typeof uploadSampledImage>
    >();
    async function prepareImage(stage: SampledImageSource) {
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
        if (!stages.some((stage) => slots(stage).some((slot) => imageSource(slot) === url))) {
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
      last = 0;
    const pacing = createFramePacing();
    const intervals = new Float64Array(1800);
    let samples = 0;
    const scratch = new Map<string, ReturnType<typeof target>>();
    const auxGroups = new Map<Stage, Map<GPUTextureView, GPUBindGroup>>();
    // One depth texture for each size of target a depth-tested stage draws to.
    const depths = new Map<string, GPUTexture>();
    function depthView(width: number, height: number) {
      const key = width + "x" + height;
      let texture = depths.get(key);
      if (!texture) {
        texture = device.createTexture({
          size: [width, height],
          format: "depth16unorm",
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
        depths.set(key, texture);
      }
      return texture.createView();
    }
    function target(
      width: number,
      height: number,
      textureFormat: GPUTextureFormat = historyFormat,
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
    function freePresentation() {
      displayReady = false;
      displayUniform?.destroy();
      displayUniform = undefined;
      displayGroup = undefined;
      for (const depth of depths.values()) depth.destroy();
      depths.clear();
      present = undefined;
      output?.destroy();
      output = undefined;
      outputView = undefined;
      auxGroups.clear();
    }
    function freeTargets() {
      for (const h of history) h.texture.destroy();
      for (const t of scratch.values()) t.texture.destroy();
      scratch.clear();
      freePresentation();
      history = [];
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
        format: attachment(stage),
        ...(blend ? { blend } : {}),
      };
      const layouts = stage.auxiliary
        ? auxiliaryLayouts[auxiliaryTargets(stage).length - 1]!
        : stage.read === "none"
          ? localLayouts
          : mainLayouts;
      return {
        layout: layouts(stage),
        vertex: { module, entryPoint: "vertex" },
        fragment: { module, entryPoint: "fragment", targets: [color] },
        primitive: { topology: stage.topology ?? "triangle-list" },
        ...(stage.depthTest
          ? {
              depthStencil: {
                format: "depth16unorm",
                depthWriteEnabled: true,
                depthCompare: stage.depthTest,
              },
            }
          : {}),
      };
    }
    async function prepare(stages: readonly Stage[]) {
      validateGraph(stages);
      await Promise.all(
        [...new Set(stages)].map(async (stage) => {
          await Promise.all(slots(stage).map(prepareImage));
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
    let reference: FeedbackOptions["reference"];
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
          stageGroups.set(
            stage,
            slots(stage).map((slot) => {
              const source = imageSource(slot)!;
              let image = images.get(source);
              if (!image) {
                const decoded = slot.imagePixels ?? decodedImages.get(slot);
                if (!decoded) throw new Error("Image stage must be prepared before use");
                image = uploadSampledImage(
                  device,
                  slot.volume ? volumeLayout : imageLayout,
                  repeatSampler,
                  decoded,
                );
                images.set(source, image);
              }
              return image.group;
            }),
          );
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
        const policy = feedback?.reference;
        reference =
          policy && stages.some((stage) => stage.target === policy.required) ? policy : undefined;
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
        const cw = Math.max(1, Math.round(width * scale)),
          ch = Math.max(1, Math.round(height * scale));
        const ratio = reference
          ? Math.min(
              reference.shortSide / Math.min(cw, ch),
              Math.min(reference.maxLongSide, device.limits.maxTextureDimension2D) /
                Math.max(cw, ch),
            )
          : 1;
        const w = Math.max(1, Math.round(cw * ratio)),
          h = Math.max(1, Math.round(ch * ratio));
        const resizeScene = history[0]?.texture.width !== w || history[0].texture.height !== h;
        const resizeDisplay = canvas.width !== cw || canvas.height !== ch;
        if (resizeScene || resizeDisplay) {
          if (resizeScene) freeTargets();
          else {
            // A same-aspect display resize can keep the entire recursion alive.
            freePresentation();
            for (const stage of ordered) {
              if (!stage.displayOnly && stage.target !== reference?.composite) continue;
              scratch.get(stage.target)?.texture.destroy();
              scratch.delete(stage.target);
            }
          }
          if (canvas.width !== cw) canvas.width = cw;
          if (canvas.height !== ch) canvas.height = ch;
          if (offscreen || smooth) {
            output = device.createTexture({
              size: [cw, ch],
              format,
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
            });
            outputView = output.createView();
            present = smooth?.(outputView);
          }
          if (resizeScene) history = [target(w, h), target(w, h)];
          if (
            ratio < 1 &&
            ordered.some((stage) => stage.displayOnly) &&
            ((cw === w * 2 && ch === h * 2) || !ordered.some((stage) => stage.doubleGrid))
          ) {
            displayUniform = buffer(16, GPUBufferUsage.UNIFORM);
            device.queue.writeBuffer(displayUniform, 0, new Float32Array([cw, ch, 0, 0]));
            displayGroup = device.createBindGroup({
              layout: localLayout,
              entries: dataEntries(displayUniform),
            });
          }
          for (const stage of ordered) {
            if (stage.displayOnly && !displayGroup) continue;
            if (stage.target.startsWith("target:") && !scratch.has(stage.target)) {
              const [sw, sh] =
                stage.displayOnly || (stage.target === reference?.composite && ratio <= 1)
                  ? [cw, ch]
                  : (stage.dimensions?.(w, h) ?? [w, h]);
              scratch.set(stage.target, target(sw, sh, attachment(stage)));
            }
          }
        }
        input.fill(tick, w, h, uniformData, storageData);
        device.queue.writeBuffer(uniform, 0, uniformData);
        device.queue.writeBuffer(storage, 0, storageData);
        const encoder = device.createCommandEncoder(),
          next = 1 - previous;
        let historyWritten = false;
        // Consecutive loads of one floating-point intermediate can retain the
        // attachment in a single pass. A depth clear always starts its own pass.
        let pass: GPURenderPassEncoder | undefined;
        let retained: Stage["target"] | undefined;
        for (let i = 0; i < ordered.length; i++) {
          const stage = ordered[i]!,
            screen = stage.target === "screen";
          if (stage.displayOnly && !displayGroup) continue;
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
          if (!pass || retained !== stage.target || !stage.loadIntermediate || stage.depthTest) {
            pass?.end();
            retained =
              !stage.depthTest && feedback?.intermediates.some((target) => target === stage.target)
                ? stage.target
                : undefined;
            pass = encoder.beginRenderPass({
              colorAttachments: [
                {
                  view,
                  loadOp:
                    screen ||
                    (scratch.has(stage.target) && !stage.loadIntermediate) ||
                    (stage.target === "history" && !historyWritten)
                      ? "clear"
                      : "load",
                  storeOp: "store",
                  clearValue: [0, 0, 0, 1],
                },
              ],
              ...(stage.depthTest
                ? {
                    depthStencilAttachment: {
                      view: depthView(
                        scratch.get(stage.target)?.texture.width ?? (screen ? cw : w),
                        scratch.get(stage.target)?.texture.height ?? (screen ? ch : h),
                      ),
                      depthClearValue: 0,
                      depthLoadOp: "clear" as const,
                      depthStoreOp: "discard" as const,
                    },
                  }
                : {}),
            });
          }
          historyWritten ||= stage.target === "history";
          pass.setPipeline(compiled.get(stage)!);
          // On a new display surface seed retained display reads from the live simulation.
          const source =
            stage.displayOnly && stage.readFrame === "previous" && !displayReady
              ? history[previous]!
              : (scratch.get(stage.displayRead && displayGroup ? stage.displayRead : stage.read) ??
                history[stage.read === "current" ? next : previous]!);
          const repeat = stage.addressMode === "repeat";
          let group =
            stage.read === "none"
              ? stage.displayOnly
                ? displayGroup!
                : localGroup
              : repeat
                ? source.repeated
                : source.group;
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
          const sampled = stageGroups.get(stage)!;
          for (let i = 0; i < sampled.length; i++) pass.setBindGroup(i + 1, sampled[i]!);
          pass.draw(count, stage.instances ?? 1, occurrence * (stage.vertexRange?.stride ?? 0));
        }
        pass?.end();
        present?.(encoder, context.getCurrentTexture().createView());
        device.queue.submit([encoder.finish()]);
        displayReady = !!displayGroup;
        previous = next;
        tick++;
      } catch (err) {
        if (offscreen) throw err;
        fail(failure("Surface", err));
      }
    }
    function frame(now: number) {
      if (!running || closed) return;
      if (pacing.due(now)) {
        if (last) {
          intervals[samples % intervals.length] = now - last;
          samples++;
        }
        last = now;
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
      pacing.reset();
      request = requestAnimationFrame(frame);
    }
    function reset() {
      freeTargets();
      tick = 0;
      samples = 0;
      last = 0;
      pacing.reset();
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
