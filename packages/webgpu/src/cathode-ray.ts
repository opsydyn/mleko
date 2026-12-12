import { Effect } from "effect";
import { failure, type GpuDevice } from "./surface";

// A picture as an old television shows it: drawn off screen at the screen's own size, then
// passed through a tube. The tube bends it, lines it, masks it in phosphor stripes, lets
// bright colours bloom through, darkens its edges, and warms up when it comes on.

/** How the tube is drawn this frame. */
export interface Tube {
  /** Seconds, for the flicker and the roll bar. */
  readonly time: number;
  /** From 0, just switched on, to 1, warmed up: the picture opens from a bright line. */
  readonly warm: number;
  /** Reduced motion: no flicker and no roll. */
  readonly still: boolean;
}

const shader = `
struct Settings { size: vec2f, time: f32, warm: f32, still: f32, pad0: f32, pad1: f32, pad2: f32 }
@group(0) @binding(0) var sampling: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var<uniform> tube: Settings;

struct Vertex { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn vertex(@builtin(vertex_index) i: u32) -> Vertex {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Vertex(vec4f(uv * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv);
}
fn linear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}
fn encoded(c: vec3f) -> vec3f {
  let k = clamp(c, vec3f(0.), vec3f(1.));
  return select(1.055 * pow(k, vec3f(1. / 2.4)) - 0.055, k * 12.92, k <= vec3f(0.0031308));
}
fn grain(at: vec2f, t: f32) -> f32 {
  return fract(sin(dot(at + vec2f(t * 61.7, t * 13.1), vec2f(12.9898, 78.233))) * 43758.5453);
}
fn seen(uv: vec2f) -> vec3f { return linear(textureSampleLevel(picture, sampling, uv, 0.).rgb); }

@fragment fn fragment(v: Vertex) -> @location(0) vec4f {
  let px = 1. / tube.size;
  // The glass bulges: the picture bends away towards the corners, which fall off the tube.
  let c = v.uv * 2. - 1.;
  let bent = c * (1. + c.yx * c.yx * vec2f(0.13, 0.18));
  var uv = bent * 0.5 + 0.5;
  // Warming up, the picture opens from a bright line across the middle.
  let open = max(smoothstep(0., 1., tube.warm), 0.006);
  uv.y = 0.5 + (uv.y - 0.5) / open;
  let edge = min(min(uv.x, 1. - uv.x) * tube.size.x, min(uv.y, 1. - uv.y) * tube.size.y);
  if (edge <= 0.) { return vec4f(0., 0., 0., 1.); }
  // Red and blue land a little either side of green, as on a set not quite converged.
  let shift = vec2f(1.6 * px.x, 0.3 * px.y);
  var colour = vec3f(seen(uv + shift).r, seen(uv).g, seen(uv - shift).b);
  // Bright parts glow past their edges.
  let reach = 3.5 * px;
  let glow = (seen(uv + vec2f(reach.x, 0.)) + seen(uv - vec2f(reach.x, 0.)) +
    seen(uv + vec2f(0., reach.y)) + seen(uv - vec2f(0., reach.y))) * 0.25;
  colour = min(colour + 0.6 * max(glow - vec3f(0.2), vec3f(0.)), vec3f(1.2));
  // Scanlines, three pixels apart; bright colours bleed part way into the dark between them.
  let lum = dot(colour, vec3f(0.2126, 0.7152, 0.0722));
  let line = 0.5 + 0.5 * cos(6.2831853 * v.position.y / 3.);
  colour *= mix(0.15 + 0.35 * min(lum, 1.), 1., line);
  // The aperture grille: red, green and blue stripes, one pixel each.
  let stripe = u32(v.position.x) % 3u;
  let mask = select(select(vec3f(0.55, 0.55, 1.), vec3f(0.55, 1., 0.55), stripe == 1u), vec3f(1., 0.55, 0.55), stripe == 0u);
  colour *= mask * 1.45;
  // The tube is darker towards its edges, and its corners are soft.
  colour *= 1. - 0.5 * pow(dot(c, c) * 0.5, 1.3);
  colour *= smoothstep(0., 6., edge);
  // A flicker, a soft bar rolling slowly up the screen, and snow, unless held still.
  if (tube.still < 0.5) {
    colour *= 1. - 0.03 * sin(tube.time * 6.2831853 * 7.);
    let bar = fract(v.uv.y + tube.time * 0.08);
    colour *= 1. + 0.12 * smoothstep(0.8, 1., bar) * smoothstep(1., 0.94, bar);
    // A little snow over it all, new each frame.
    colour += vec3f(0.035 * (grain(floor(v.position.xy), tube.time) - 0.5));
  }
  // Warming up, the line burns bright before the picture fills.
  colour *= 1. + 2. * (1. - tube.warm);
  return vec4f(encoded(colour), 1.);
}`;

/**
 * The tube pass, on a device the caller owns. `paint` draws a picture off screen at the
 * given size, by the caller's own drawing, then shows it through the tube on `view`. Each
 * `key` (one per screen) keeps its own off-screen picture, made again when its size changes.
 */
export const openCathodeRay = (gpu: GpuDevice) =>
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
        device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      ),
      (resource) => Effect.sync(() => resource.destroy()),
    );
    const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const settings = new Float32Array(8);
    interface Target {
      readonly texture: GPUTexture;
      readonly view: GPUTextureView;
      readonly group: GPUBindGroup;
      readonly width: number;
      readonly height: number;
    }
    const targets = new Map<string, Target>();
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        for (const target of targets.values()) target.texture.destroy();
        targets.clear();
      }),
    );
    function targetFor(key: string, width: number, height: number) {
      const held = targets.get(key);
      if (held && held.width === width && held.height === height) return held;
      held?.texture.destroy();
      const texture = device.createTexture({
        size: [width, height],
        format,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const view = texture.createView();
      const group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: sampler },
          { binding: 1, resource: view },
          { binding: 2, resource: { buffer: uniform } },
        ],
      });
      const made = { texture, view, group, width, height };
      targets.set(key, made);
      return made;
    }
    function paint(
      key: string,
      view: GPUTextureView,
      width: number,
      height: number,
      draw: (into: GPUTextureView) => void,
      tube: Tube,
    ) {
      const target = targetFor(key, Math.max(1, width), Math.max(1, height));
      draw(target.view);
      settings[0] = target.width;
      settings[1] = target.height;
      settings[2] = tube.time;
      settings[3] = Math.min(Math.max(tube.warm, 0), 1);
      settings[4] = Number(tube.still);
      device.queue.writeBuffer(uniform, 0, settings);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, target.group);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    }
    /** Lets go of a screen's off-screen picture, when its tube is switched off. */
    function forget(key: string) {
      targets.get(key)?.texture.destroy();
      targets.delete(key);
    }
    return { paint, forget };
  });
