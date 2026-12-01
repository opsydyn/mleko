import type { Stage } from "@widmo/webgpu";
const bindings = `
@group(0) @binding(0) var<uniform> params:vec4f;
@group(0) @binding(3) var<storage,read> data:array<f32>;
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var mainImage:texture_2d<f32>;
struct V { @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) orig:vec2f }
`;
const fullscreen = `@vertex fn vertex(@builtin(vertex_index) id:u32)->V {
let uv=vec2f(f32((id<<1u)&2u),f32(id&2u));return V(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv,uv);}`;
const mesh = `@vertex fn vertex(@builtin(vertex_index) id:u32)->V{
let offsets=array<vec2u,6>(vec2u(0,0),vec2u(1,0),vec2u(0,1),vec2u(1,0),vec2u(0,1),vec2u(1,1));
let cell=id/6u;let index=vec2u(cell%32u,cell/32u)+offsets[id%6u];
let offset=33u+(index.x+33u*index.y)*2u;
let uv=vec2f(index)/vec2f(32.,24.);
return V(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),vec2f(data[offset],data[offset+1u]),uv+.5/params.xy);}`;
export const meshStorage = 33 + 33 * 25 * 2;
export function imageStage(
  kind: "warp" | "comp",
  body: string,
  wrap: boolean,
  useBlur: boolean,
): Stage {
  const aux = useBlur
    ? "@group(0) @binding(4) var blurImage:texture_2d<f32>; fn sampleBlur(uv:vec2f)->vec3f{return textureSample(blurImage,linearSampler,uv).rgb;}"
    : "";
  const q = Array.from({ length: 32 }, (_, i) => "let m_q" + (i + 1) + "=data[" + i + "];").join(
    "\n",
  );
  return {
    target: kind === "warp" ? "history" : "screen",
    read: kind === "warp" ? "previous" : "current",
    ...(useBlur ? { auxiliary: "target:blur" as const } : {}),
    vertices: kind === "warp" ? 32 * 24 * 6 : 3,
    code:
      bindings +
      aux +
      (kind === "warp" ? mesh : fullscreen) +
      `
 fn sampleMain(uv:vec2f)->vec3f{return textureSample(mainImage,linearSampler,${wrap ? "fract(uv)" : "uv"}).rgb${useBlur ? "*data[32]" : ""};}
 @fragment fn fragment(v:V)->@location(0) vec4f {
 var m_uv=v.uv${kind === "comp" ? "+.5/params.xy" : ""};let m_uv_orig=v.orig;let m_texsize=vec4f(params.xy,1./params.xy);let m_time=params.z;
 ${q}
 var m_ret=vec3f(0.);${body}
 return vec4f(m_ret,1.);}`,
  };
}
export function blurStages(edge: number): Stage[] {
  const weights = [4, 3.8, 3.5, 2.9, 1.9, 1.2, 0.7, 0.3];
  const pass = (vertical: boolean): Stage => {
    const group = vertical ? 4 : 2,
      taps: string[] = [];
    for (let i = 0; i < 8; i += group) {
      const a = weights.slice(i, i + group / 2).reduce((x, y) => x + y),
        b = weights.slice(i + group / 2, i + group).reduce((x, y) => x + y),
        distance = (i * 2) / group + (2 * b) / (a + b);
      const offset = vertical
        ? "vec2f(0.," + distance + "/size.y)"
        : "vec2f(" + distance + "/size.x,0.)";
      taps.push("color+= " + (a + b) + "*(tap(uv+" + offset + ")+tap(uv-" + offset + "));");
    }
    const divisor = vertical ? 4 : 2;
    return {
      target: vertical ? "target:blur" : "target:horizontal",
      read: vertical ? "target:horizontal" : "current",
      vertices: 3,
      dimensions: (w, h) => [
        Math.max(16, Math.floor((Math.floor(w / divisor) + 3) / 16) * 16),
        Math.max(16, Math.floor((Math.floor(h / divisor) + 3) / 4) * 4),
      ],
      code:
        bindings +
        fullscreen +
        `
 fn tap(uv:vec2f)->vec3f{return textureSample(mainImage,linearSampler,uv).rgb;}
 @fragment fn fragment(v:V)->@location(0) vec4f{let size=vec2f(textureDimensions(mainImage));let uv=v.uv${vertical ? "" : "+vec2f(1.,-1.)/size"};var color=vec3f(0);${taps.join("\n")}
 let fade=${vertical ? "1.-" + edge + "*(1.-saturate(5.*sqrt(min(min(uv.x,uv.y),1.-max(uv.x,uv.y)))))" : "1."};
 return vec4f(color*fade/36.6,1.);}`,
    };
  };
  return [pass(false), pass(true)];
}
export function geometryStage(
  start: number,
  vertices: number,
  topology: GPUPrimitiveTopology,
  additive: boolean,
  wave = false,
  instances = 1,
): Stage {
  const get = `fn point(i:u32)->Point{let k=${start}u+i*6u;return Point(vec4f(data[k],data[k+1u],0,1),vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]));}`;
  return {
    target: "history",
    read: "none",
    vertices: wave ? 2 * vertices - 1 : vertices,
    instances,
    topology,
    blend: additive ? "add" : "over",
    code:
      bindings +
      `
 struct Point{@builtin(position) pos:vec4f,@location(0) color:vec4f}
 ${get}
 @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Point{
 ${wave ? `let i=id/2u;var p=point(i);if(id%2u==1u){p.pos=.575*(p.pos+point(i+1u).pos)-.075*(point(max(1u,i)-1u).pos+point(min(i+2u,${vertices - 1}u)).pos);}` : "var p=point(id);"}
 p.pos.x+=f32(copy==1u||copy==2u)/params.x;p.pos.y-=f32(copy>=2u)/params.y;return p;}
 @fragment fn fragment(v:Point)->@location(0) vec4f{return vec4f(v.color.rgb,v.color.a*data[32]);}`,
  };
}

/** MilkDrop shape borders use smooth one-pixel lines. Interpolate coverage in screen pixels. */
export function outlineStage(start: number, segments: number, additive: boolean): Stage {
  return {
    target: "history",
    read: "none",
    vertices: segments * 6,
    blend: additive ? "add" : "over",
    code:
      bindings +
      `
 struct Edge{@builtin(position) pos:vec4f,@location(0) color:vec4f,@location(1) offset:f32}
 @vertex fn vertex(@builtin(vertex_index) id:u32)->Edge{
 let k=${start}u+(id/6u)*12u;
 let a=vec2f(data[k],data[k+1u]);let b=vec2f(data[k+6u],data[k+7u]);
 let delta=(b-a)*params.xy;let normal=vec2f(-delta.y,delta.x)/max(length(delta),.00001);
 let corners=array<vec2f,6>(vec2f(0,-1),vec2f(1,-1),vec2f(0,1),vec2f(1,-1),vec2f(1,1),vec2f(0,1));let corner=corners[id%6u];
 return Edge(vec4f(mix(a,b,corner.x)+2.*normal*corner.y/params.xy,0,1),vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]),corner.y);}
 @fragment fn fragment(v:Edge)->@location(0) vec4f{return vec4f(v.color.rgb,v.color.a*data[32]*(1.-abs(v.offset)));}
 `,
  };
}
