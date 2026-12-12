import { Effect } from "effect";
import { failure } from "./surface";

// Exchange colour across a step only where there is also contrast along it.
// Each neighbouring pair uses the same weight from either side. This conserves
// channel sums before rounding and leaves flat areas and straight steps alone.
const shader = `
@group(0) @binding(0) var picture: texture_2d<f32>;

@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(uv * 2. - 1., 0., 1.);
}
fn readPixel(p: vec2i) -> vec3f {
  let last = vec2i(textureDimensions(picture)) - 1;
  return textureLoad(picture, clamp(p, vec2i(0), last), 0).rgb;
}
fn contrast(a: vec3f, b: vec3f) -> f32 {
  let d = abs(a - b);
  return max(d.x, max(d.y, d.z));
}
fn along(c: vec3f, a: vec3f, b: vec3f) -> f32 {
  return max(contrast(c, a), contrast(c, b));
}
fn exchange(c: vec3f, n: vec3f, a: f32, b: f32) -> vec3f {
  let strength = min(contrast(c, n), max(a, b));
  return (n - c) * (0.125 * smoothstep(0.08, 0.4, strength));
}
@fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let x = vec2i(1, 0);
  let y = vec2i(0, 1);
  let src = textureLoad(picture, p, 0);
  let c = src.rgb;
  let l = readPixel(p-x);
  let r = readPixel(p+x);
  let t = readPixel(p-y);
  let b = readPixel(p+y);
  let dx = along(c,l,r);
  let dy = along(c,t,b);
  if (max(dx,dy) <= 0.08) { return src; }
  let tl = readPixel(p-x-y);
  let tr = readPixel(p+x-y);
  let bl = readPixel(p-x+y);
  let br = readPixel(p+x+y);
  let horizontal = exchange(c,l,dy,along(l,tl,bl)) + exchange(c,r,dy,along(r,tr,br));
  let vertical = exchange(c,t,dx,along(t,tl,tr)) + exchange(c,b,dx,along(b,bl,br));
  return vec4f(c + (horizontal + vertical), src.a);
}`;

export const openDisplaySmoothing = (device: GPUDevice, format: GPUTextureFormat) =>
  Effect.tryPromise({
    try: async () => {
      const module = device.createShaderModule({ code: shader });
      const pipeline = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: "vertex" },
        fragment: { module, entryPoint: "fragment", targets: [{ format }] },
      });
      return (source: GPUTextureView) => {
        const group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: source }],
        });
        return (encoder: GPUCommandEncoder, view: GPUTextureView) => {
          const pass = encoder.beginRenderPass({
            colorAttachments: [{ view, loadOp: "clear", storeOp: "store" }],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.draw(3);
          pass.end();
        };
      };
    },
    catch: (cause) => failure("Shader", cause),
  });
