import { shaderVectors } from "./shader-inputs";
import { compositeMesh, compositeGridVertices } from "./hue-shader";
import { milkNoisePixels } from "./milk-noise";
import { waveformRasterY } from "./shaders";
import type { MilkImage } from "./milk-shader";
import type { SampledImageSource, Stage } from "@widmo/webgpu";
const noiseVolumes = {
  lq: {
    url: new URL("../assets/noisevol-lq.rgba", import.meta.url).href,
    width: 32,
    height: 32,
    depth: 32,
  },
  hq: {
    url: new URL("../assets/noisevol-hq.rgba", import.meta.url).href,
    width: 32,
    height: 32,
    depth: 32,
  },
};
const bindings = `
@group(0) @binding(0) var<uniform> params:vec4f;
@group(0) @binding(3) var<storage,read> data:array<f32>;
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var mainImage:texture_2d<f32>;
struct V { @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) orig:vec2f }
`;
const fullscreen = `@vertex fn vertex(@builtin(vertex_index) id:u32)->V {
let uv=vec2f(f32((id<<1u)&2u),f32(id&2u));return V(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv,uv);}`;
// q1–q32, history availability, aspect, inverse aspect, half-texel center and warp animation
// precede the mesh.
export const warpVertexStart = 45;
export const warpVertexStride = 12;
// Reconstruct the original UV from the float32 clip-space mesh position, as projectM does.
const warpMesh = (polar: boolean, inverted: boolean, radiusOffset?: number) => `${
  polar
    ? `struct WarpVertex {
  @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) orig:vec2f, @location(2) polar:vec2f
}
fn warpPolar(uv:vec2f,index:vec2u)->vec2f {
  if (all(index==vec2u(16,12))) {return vec2f(0.);}
  let p=(2.*uv-1.)*(params.xy/max(params.x,params.y));
  // The signed branch cut runs along the negative x axis, including +pi on the axis.
  var angle=select(0.,3.141592653589793,p.x<0.);
  if(index.y!=12u) {angle=atan2(p.y,p.x);}
  return vec2f(${radiusOffset === undefined ? "length(p)" : "data[" + radiusOffset + "u+index.x+33u*index.y]"},angle);
}
`
    : ""
}@vertex fn vertex(@builtin(vertex_index) id:u32)->${polar ? "WarpVertex" : "V"}{
let offsets=array<vec2u,6>(vec2u(0,0),vec2u(1,0),vec2u(0,1),vec2u(1,0),vec2u(0,1),vec2u(1,1));
let cell=id/6u;let index=vec2u(cell%32u,cell/32u)+offsets[id%6u];
let offset=${warpVertexStart}u+(index.x+33u*index.y)*${warpVertexStride}u;
let uv=vec2f(index)/vec2f(32.,24.);
let position=vec2f(uv.x*2.-1.,data[offset+9u]);
let aspect=vec2f(data[33],data[34]);
// projectM raises both powers in its vertex shader, from each vertex's float32 radius.
let zoom=data[offset];let exponent=pow(data[offset+1u],data[offset+6u]*2.-1.);
let invZoom=exp2(-exponent*log2(zoom));
let center=vec2f(data[offset+2u],data[offset+3u]);
let stretch=vec2f(data[offset+4u],data[offset+5u]);
let base=fma(position*(.5*invZoom),aspect,.5-center)*stretch;
// Its compiled shader adds each sine and cosine pair before applying the warp amount once.
let time=data[39];let scale=data[40];let factors=vec4f(data[41],data[42],data[43],data[44]);
let wave=vec2f(
sin(time*.333+scale*(position.x*factors.x-position.y*factors.w))+cos(time*.753-scale*(position.x*factors.y-position.y*factors.z)),
cos(time*.375-scale*(position.x*factors.z+position.y*factors.y))+sin(time*.825+scale*(position.x*factors.x+position.y*factors.w)));
let warped=fma(vec2f(data[offset+7u]),wave,base);
let angle=data[offset+8u];
let delta=vec2f(data[offset+10u],data[offset+11u]);
// Keep the rounded translation before subtracting it from the rotation center.
let shift=modf(delta+.5);
let pivot=center-(shift.whole+shift.fract);
let diagonal=fma(warped,vec2f(cos(angle)),pivot);
let rotated=fma(vec2f(-warped.y,warped.x),vec2f(sin(angle)),diagonal);
let transformed=fma(rotated,vec2f(data[35],data[36]),vec2f(data[37],data[38]));
return ${polar ? "WarpVertex" : "V"}(vec4f(${inverted ? "uv*vec2f(2,2)-vec2f(1,1)" : "uv*vec2f(2,-2)+vec2f(-1,1)"},0,1),transformed,(position*.5+.5)+.5/params.xy${polar ? ",warpPolar(uv,index)" : ""});}`;
const meshStorage = warpVertexStart + 33 * 25 * warpVertexStride;
export function imageStage(
  kind: "warp" | "comp",
  shaderBody: string | undefined,
  wrap: boolean,
  levels: readonly number[],
  ranges: readonly BlurRange[],
  images: readonly MilkImage[] = [],
  randomOffset?: number,
  firstMain = "MAIN",
  wrapOffset?: number,
  hueOffset?: number,
  bandsOffset?: number,
  presetRandom?: readonly number[],
  frameOffset?: number,
  radiusOffset?: number,
  halfTexelOffset?: number,
): Stage {
  const body = shaderBody ?? "";
  const polar = /\bm_(?:rad|ang)\b/.test(body);
  const polarInputs = polar
    ? ["rad", "ang"]
        .map((name, i) => {
          const writable = new RegExp("\\bm_" + name + " [+*/-]?=").test(body);
          return (writable ? "var" : "let") + " m_" + name + "=v.polar." + (i === 0 ? "x;" : "y;");
        })
        .join("")
    : "";
  // Every composite shader draws projectM's grid, whose interpolated coordinates the sampler sees.
  const grid = kind === "comp";
  if (grid && halfTexelOffset === undefined)
    throw new Error("Composite stages need the half texel");
  const vertexType = grid ? "HueVertex" : polar ? "WarpVertex" : "V";
  const dynamicWrap = wrapOffset !== undefined;
  // projectM binds plain main with linear repeat. Only warp overrides texture unit zero.
  const repeatPlain =
    body.includes("sampleMain (") && (kind === "comp" || (firstMain !== "MAIN" && !wrap));
  function mainSample(mode: string) {
    const unitZero = kind === "warp" && firstMain === mode;
    if (unitZero && dynamicWrap) return "sampleWarpMain(uv)";
    let sampler =
      mode === "MAIN" ? (repeatPlain ? "samplerFW" : "linearSampler") : "sampler" + mode;
    if (unitZero && mode !== "MAIN" && mode !== (wrap ? "FW" : "FC")) sampler = "linearSampler";
    return "textureSample(mainImage," + sampler + ",uv)";
  }
  const aspect = /\bm_aspect\b/.test(body)
    ? "let aspectXY=params.xy/max(params.x,params.y);let m_aspect=vec4f(aspectXY,1./aspectXY);"
    : "";
  const useBlur = levels.length > 0;
  const maskWarpMain = kind === "warp" && useBlur;
  const aux = useBlur
    ? "@group(0) @binding(7) var blurSampler:sampler;" +
      levels
        .map((level, index) => {
          const sample = `textureSampleLevel(blurImage${level},blurSampler,uv,0.)`;
          const { scale, minimum } = ranges[level - 1]!;
          const decoded = `${sample}.rgb*${scale}+${minimum}`;
          // The blur target is UNORM. Its decoded endpoints bound the float that
          // projectM rounds before applying any subsequent preset arithmetic.
          const rgb =
            scale === 1 && minimum === 0
              ? sample + ".rgb"
              : scale === 0
                ? decoded
                : `clamp(${decoded},vec3f(${minimum}),vec3f(${Math.fround(scale + minimum)}))`;
          return (
            `@group(0) @binding(${4 + index}) var blurImage${level}:texture_2d<f32>; fn sampleBlur${level}(uv:vec2f)->vec3f{return ${rgb};}` +
            (body.includes("sampleRawBlur" + level + " (")
              ? `fn sampleRawBlur${level}(uv:vec2f)->vec4f{return ${sample};}`
              : "")
          );
        })
        .join("\n")
    : "";
  const bands =
    bandsOffset === undefined
      ? ""
      : ["bass", "mid", "treb", "bass_att", "mid_att", "treb_att"]
          .map((name, i) => "let m_" + name + "=data[" + (bandsOffset + i) + "];")
          .join("\n");
  const vectors = Array.from(shaderVectors, ([name, expression]) =>
    body.includes("m_" + name) ? "var m_" + name + "=" + expression + ";" : "",
  ).join("");
  const q = Array.from({ length: 32 }, (_, i) => "let m_q" + (i + 1) + "=data[" + i + "];").join(
    "\n",
  );
  const sources = images.map((image): SampledImageSource => {
    if (image.kind === "image") return { imageUrl: image.url };
    if (image.kind === "volume") return { volume: noiseVolumes[image.quality] };
    return { imagePixels: milkNoisePixels(image.quality) };
  });
  const sampledBindings = images
    .map((image, index) => {
      const suffix = index || "";
      const group = index + 1;
      const texture = "sampledImage" + group;
      const sampler = "imageSampler" + group;
      const dimension = image.kind === "volume" ? "3d" : "2d";
      const declarations = `@group(${group}) @binding(0) var ${texture}:texture_${dimension}<f32>;
      @group(${group}) @binding(1) var ${sampler}:sampler;`;
      if (image.kind === "volume")
        return (
          declarations +
          `fn sampleVolume${suffix}(uvw:vec3f)->vec4f{return textureSample(${texture},${sampler},uvw);}`
        );
      if (image.kind === "image")
        return (
          declarations +
          `fn sampleNamed${suffix}(uv:vec2f)->vec3f{return textureSample(${texture},${sampler},uv).rgb;}`
        );
      return (
        declarations +
        `fn sampleNoise${suffix}(uv:vec2f)->vec4f{return textureSample(${texture},${sampler},uv);}
       fn sampleNoisePoint${suffix}(uv:vec2f)->vec4f{return textureSample(${texture},samplerPW,uv);}`
      );
    })
    .join("\n");
  return {
    ...sources[0],
    ...(sources.length > 1 ? { additionalImages: sources.slice(1) } : {}),
    addressMode: wrap ? "repeat" : "clamp-to-edge",
    target: kind === "warp" ? "target:warp" : "target:composite",
    read: kind === "warp" ? "previous" : "current",
    ...(useBlur ? { auxiliary: levels.map((level) => blurTarget(level)) } : {}),
    ...(useBlur && kind === "warp" ? { auxiliaryFrame: "previous" as const } : {}),
    vertices: kind === "warp" ? 32 * 24 * 6 : grid ? compositeGridVertices : 3,
    code:
      bindings +
      ["tangentProduct", "roundedProduct"]
        .flatMap((prefix) => [1, 2, 3, 4].map((width) => [prefix + width, width] as const))
        .map(([name, width]) => {
          if (!body.includes(name + "(")) return "";
          const type = width === 1 ? "f32" : "vec" + width + "f";
          // modf observes the rounded intermediate. Its two parts reconstruct the
          // finite input exactly, so a following scale or sum cannot fold into it.
          return `fn ${name}(v:${type})->${type}{let parts=modf(v);return parts.whole+parts.fract;}`;
        })
        .join("") +
      // Observing the float bits keeps Metal from contracting the product into the UV addition.
      (body.includes("roundedUvOffset(")
        ? "fn roundedUvOffset(v:vec2f)->vec2f{return select(v,vec2f(0.),bitcast<vec2u>(v)==vec2u(0x80000000u));}"
        : "") +
      (body.includes("roundedRgb(")
        ? `fn roundedRgb(v:vec3f)->vec3f{return select(v,vec3f(0.),bitcast<vec3u>(v)==vec3u(0x80000000u));}`
        : "") +
      (body.includes("roundedScalar(")
        ? "fn roundedScalar(v:f32)->f32{return select(v,0.,bitcast<u32>(v)==0x80000000u);}"
        : "") +
      (body.includes("roundedVec4(")
        ? "fn roundedVec4(v:vec4f)->vec4f{return select(v,vec4f(0.),bitcast<vec4u>(v)==vec4u(0x80000000u));}"
        : "") +
      (body.includes("packedMatrix2(")
        ? "fn packedMatrix2(v:vec4f)->mat2x2f{return transpose(mat2x2f(v.xy,v.zw));}"
        : "") +
      aux +
      (images.some((image) => image.kind === "noise") && !body.includes("samplePW (")
        ? "@group(0) @binding(11) var samplerPW:sampler;"
        : "") +
      sampledBindings +
      (body.includes("sampleMissing (")
        ? "fn sampleMissing(uv:vec2f)->vec4f{return vec4f(0.,0.,0.,1.);}"
        : "") +
      (dynamicWrap && !body.includes("sampleFC (")
        ? "@group(0) @binding(8) var samplerFC:sampler;"
        : "") +
      ((dynamicWrap || repeatPlain) && !body.includes("sampleFW (")
        ? "@group(0) @binding(9) var samplerFW:sampler;"
        : "") +
      (dynamicWrap
        ? `fn sampleWarpMain(uv:vec2f)->vec4f {
        if (data[${wrapOffset}] > 0.) {return textureSampleLevel(mainImage,samplerFW,uv,0.);}
        return textureSampleLevel(mainImage,samplerFC,uv,0.);}`
        : "") +
      ["FC", "FW", "PC", "PW"]
        .map((mode, index) =>
          body.includes("sample" + mode + " (")
            ? `@group(0) @binding(${8 + index}) var sampler${mode}:sampler;
         fn sample${mode}(uv:vec2f)->vec4f{return ${mainSample(mode)}${maskWarpMain ? "*vec4f(vec3f(data[32]),1.)" : ""};}`
            : "",
        )
        .join("\n") +
      (kind === "warp"
        ? warpMesh(polar, true, radiusOffset)
        : grid
          ? compositeMesh(hueOffset, polar, halfTexelOffset!)
          : fullscreen) +
      (shaderBody === undefined
        ? `@fragment fn fragment(v:V)->@location(0) vec4f {
            let uv=v.uv;
            return ${mainSample("MAIN")}*vec4f(vec3f(params.w),1.);
          }`
        : `
 fn sampleMain(uv:vec2f)->vec3f{return ${mainSample("MAIN")}.rgb${maskWarpMain ? "*data[32]" : ""};}
 @fragment fn fragment(v:${vertexType})->@location(0) vec4f {${hueOffset === undefined ? "" : "var m_hue_shader=v.hue;"}${polarInputs}
 ${body.includes("m_texsize_noise_mq") ? "let m_texsize_noise_mq=vec4f(256.,256.,1./256.,1./256.);" : ""}${body.includes("m_texsize_noise_hq") ? "let m_texsize_noise_hq=vec4f(256.,256.,1./256.,1./256.);" : ""}let m_texsize_noise_lq=vec4f(256.,256.,1./256.,1./256.);var m_uv=${grid ? "v.orig" : "v.uv"};let m_uv_orig=v.orig;let m_texsize=vec4f(params.xy,1./params.xy);let m_time=params.z;${aspect}
 ${randomOffset === undefined ? "" : `let m_rand_frame=vec4f(data[${randomOffset}],data[${randomOffset + 1}],data[${randomOffset + 2}],data[${randomOffset + 3}]);`}
 ${frameOffset !== undefined && body.includes("m_frame") ? "let m_frame=data[" + frameOffset + "];" : ""}${q}${bands}${vectors}${presetRandom ? "var m_rand_preset=vec4f(" + presetRandom.join(",") + ");" : ""}
 var m_ret=vec3f(0.);${body}
 return vec4f(m_ret,1.);}`),
  };
}
// The final stage must read history, so the native-orientation composite arrives as auxiliary.
export const presentComposite: Stage = {
  target: "screen",
  read: "current",
  auxiliary: "target:composite",
  vertices: 3,
  code:
    bindings +
    fullscreen +
    `
  @group(0) @binding(4) var composite:texture_2d<f32>;
  @fragment fn fragment(v:V)->@location(0) vec4f {
    let p=vec2i(v.pos.xy);
    return textureLoad(composite,vec2i(p.x,i32(textureDimensions(composite).y)-1-p.y),0);
  }`,
};
// Copy RGBA texels between the native raster orientation and history orientation.
export const flipRows = (read: Stage["read"], target: Stage["target"]): Stage => ({
  target,
  read,
  vertices: 3,
  code:
    bindings +
    fullscreen +
    `
  @fragment fn fragment(v:V)->@location(0) vec4f {
    let p=vec2i(v.pos.xy);
    return textureLoad(mainImage,vec2i(p.x,i32(textureDimensions(mainImage).y)-1-p.y),0);
  }`,
});
const blurTarget = (level: number) => `target:blur${level}` as const;
export const blurExtent = (size: number, divisor: number, alignment: number) =>
  Math.max(16, Math.floor((Math.floor(size / divisor) + 3) / alignment) * alignment);

interface BlurRange {
  readonly encode: string;
  readonly scale: number;
  readonly minimum: number;
}

// projectM stretches each horizontal pass relative to its parent before RGBA8 quantization.
// GetBlurN converts that stored value back to the absolute range when sampled.
export function blurRanges(values: Readonly<Record<string, number>>, depth: number): BlurRange[] {
  const f = Math.fround;
  let parentMin = 0,
    parentMax = 1;
  return Array.from({ length: depth }, (_, i) => {
    const level = i + 1;
    const requestedMin = f(values["b" + level + "n"] ?? 0);
    const requestedMax = f(values["b" + level + "x"] ?? 1);
    const min = i ? Math.max(requestedMin, parentMin) : requestedMin;
    const max = i ? Math.min(requestedMax, parentMax) : requestedMax;
    const width = f(max - min);
    // In projectM 4.1.3 both bounds become identical below this threshold.
    if (width < f(0.1)) {
      parentMin = f(f(f(min + max) * 0.5) - f(0.05));
      parentMax = parentMin;
      // GetBlurN decodes a zero-width interval to a constant for every stored texel.
      return { encode: "*0", scale: 0, minimum: parentMin };
    }
    const parentWidth = f(parentMax - parentMin);
    const low = f(f(min - parentMin) / parentWidth);
    const high = f(f(max - parentMin) / parentWidth);
    const scale = f(1 / f(high - low)),
      bias = f(-low * scale);
    parentMin = min;
    parentMax = max;
    return {
      encode: scale === 1 && bias === 0 ? "" : "*" + scale + "+" + bias,
      scale: width,
      minimum: min,
    };
  });
}

export function blurStages(edge: number, ranges: readonly BlurRange[]): Stage[] {
  const weights = [4, 3.8, 3.5, 2.9, 1.9, 1.2, 0.7, 0.3].map(Math.fround);
  const addFloat = (a: number, b: number) => Math.fround(a + b);
  const pass = (level: number, vertical: boolean): Stage => {
    const group = vertical ? 4 : 2,
      taps: string[] = [];
    let weightSum = 0;
    for (let i = 0; i < 8; i += group) {
      const weight = weights.slice(i, i + group).reduce(addFloat),
        b = weights.slice(i + group / 2, i + group).reduce(addFloat),
        distance = Math.fround((i * 2) / group + Math.fround((2 * b) / weight));
      weightSum = addFloat(weightSum, weight);
      const offset = vertical
        ? "vec2f(0.," + distance + "/size.y)"
        : "vec2f(" + distance + "/size.x,0.)";
      const pair = "(tap(uv+" + offset + ")+tap(uv-" + offset + "))";
      // Every horizontal pass accumulates four weighted sample pairs in source order.
      taps.push(
        !vertical
          ? "color=fma(vec3f(" + weight + ")," + pair + ",color);"
          : "color+= " + weight + "*" + pair + ";",
      );
    }
    // projectM normalizes the grouped float weights before quantizing each blur target.
    const gain = Math.fround(0.5 / weightSum);
    const divisor = level === 1 && !vertical ? 2 : 2 ** (level + 1);
    const horizontal = `target:horizontal${level}` as const;
    return {
      target: vertical ? blurTarget(level) : horizontal,
      read: vertical ? horizontal : level === 1 ? "current" : blurTarget(level - 1),
      vertices: 3,
      dimensions: (w, h) => [blurExtent(w, divisor, 16), blurExtent(h, divisor, 4)],
      code:
        bindings +
        fullscreen +
        `
 fn tap(uv:vec2f)->vec3f{return textureSample(mainImage,linearSampler,uv).rgb;}
 @fragment fn fragment(v:V)->@location(0) vec4f{let size=vec2f(textureDimensions(mainImage));let uv=v.uv${vertical ? "" : level === 1 ? "+vec2f(1.,-1.)/size" : "+vec2f(1.,1.)/size"};var color=vec3f(0);${taps.join("\n")}
 let fade=${vertical && level === 1 ? "1.-" + edge + "*(1.-saturate(5.*sqrt(min(min(uv.x,uv.y),1.-max(uv.x,uv.y)))))" : "1."};
 return vec4f(color*${gain}*fade${vertical ? "" : ranges[level - 1]!.encode},1.);}`,
    };
  };
  return Array.from({ length: ranges.length }, (_, i) => [
    pass(i + 1, false),
    pass(i + 1, true),
  ]).flat();
}
export function geometryStage(
  start: number,
  vertices: number,
  topology: GPUPrimitiveTopology,
  additive: boolean,
  wave?: "custom" | "smoothed" | "centered-spiro" | "row-aligned-line" | "derivative-line",
  instances = 1,
  loop = false,
  copyPixels = 1,
): Stage {
  const get = `fn point(i:u32)->Point{let k=${start}u+i*6u;return Point(vec4f(data[k],data[k+1u],0,1),vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]));}`;
  // Native custom waves use viewport width for both offsets of the thick line.
  const verticalCopyExtent = wave === "custom" ? "params.x" : "params.y";
  const spiroLine = wave === "centered-spiro" && topology === "line-strip";
  const alignRows = spiroLine || (wave === "row-aligned-line" && topology === "line-strip");
  // Native mode 4 assigns the half-subpixel tie to the next framebuffer row for lines and dots.
  const derivative = wave === "derivative-line";
  const thickCustomLine = wave === "custom" && topology === "line-strip" && instances === 4;
  // Preserve the four float32 terms in projectM CustomWaveform::SmoothWave order. projectM
  // smooths every custom wave this way before drawing its dots, thin lines or thick lines.
  const midpoint =
    wave === "custom"
      ? `let prev=point(max(1u,i)-1u).pos.xy;
 let next=point(i+1u).pos.xy;
 let after=point(min(i+2u,${vertices - 1}u)).pos.xy;
 let pair=fma(vec2f(-.15),prev,1.15*p.pos.xy);
 let triple=fma(vec2f(1.15),next,pair);
 p.pos=vec4f(.5*fma(vec2f(-.15),after,triple),0,1);`
      : `p.pos=.575*(p.pos+point(i+1u).pos)-.075*(point(max(1u,i)-1u).pos+point(min(i+2u,${vertices - 1}u)).pos);`;
  return {
    target: thickCustomLine ? "target:custom-lines" : "history",
    loadIntermediate: thickCustomLine,
    read: "none",
    vertices: wave ? 2 * vertices - 1 : vertices,
    instances,
    topology,
    alphaBlend: "match-color",
    blend: additive ? "add" : "over",
    code:
      bindings +
      (alignRows ? waveformRasterY : "") +
      `
 struct Point{@builtin(position) pos:vec4f,@location(0) color:vec4f}
 ${get}
 @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Point{
 ${wave ? `let i=id/2u;var p=point(i);${loop ? `if(id==${2 * vertices - 1}u){p=point(0u);}else ` : ""}if(id%2u==1u){${midpoint}}` : "var p=point(id);"}
 p.pos.x+=${copyPixels}.*f32(copy==1u||copy==2u)/params.x;p.pos.y-=${copyPixels}.*f32(copy>=2u)/${verticalCopyExtent};
 ${
   // Custom-wave dots use the same native point cells as classic dots. On the Apple GPU,
   // projectM's column comes from x scaled and then biased, each rounded to float32, snapped
   // to 1/256 pixel with ties rounded up. The barrier keeps Metal from fusing the two. Its
   // row comes from one rounding of y scaled and biased from the top, with ties rounded down.
   topology === "point-list" && wave && !derivative
     ? `let half=params.xy*.5;
 let scaled=p.pos.x*half.x;
 let pixel=vec2f(select(scaled,0.,bitcast<u32>(scaled)==0x80000000u)+half.x,fma(-p.pos.y,half.y,half.y));
 let subpixel=vec2f(floor(pixel.x*256.+.5),ceil(pixel.y*256.-.5))/256.;
 let cell=vec2f(ceil(subpixel.x)-1.,floor(subpixel.y));
 p.pos=vec4f(((cell+.5)/params.xy*2.-1.)*vec2f(1,-1),0,1);`
     : derivative
       ? `let row=(1.-p.pos.y)*params.y*.5;
 if(abs(row-round(row))<=1./512.){p.pos.y=(1.-2.*round(row)/params.y)-1./(128.*params.y);}`
       : alignRows
         ? "p.pos.y=waveformRasterY(p.pos.y,params.y);"
         : ""
 }${
   spiroLine
     ? `// Resolve ties on the 1/256-pixel diamond boundary in framebuffer coordinates.
 let pixel=p.pos.xy*(params.xy*vec2f(.5,-.5))+params.xy*.5;
 let relative=fract(round(pixel*256.)/256.)-.5;
 if(abs(relative.x)+abs(relative.y)==.5){p.pos.y-=1./(128.*params.y);}`
     : ""
 }${thickCustomLine ? "p.pos.y=-p.pos.y;" : ""}return p;}
 @fragment fn fragment(v:Point)->@location(0) vec4f{return vec4f(v.color.rgb,v.color.a*data[32]);}`,
  };
}

/** Measure smooth outline coverage at pixel centers along the minor framebuffer axis. */
export function outlineStage(
  start: number,
  segments: number,
  additive: boolean,
  thick = false,
): Stage {
  return {
    target: "history",
    read: "none",
    vertices: segments * 6,
    instances: thick ? 4 : 1,
    alphaBlend: "match-color",
    blend: additive ? "add" : "over",
    code:
      bindings +
      `
 struct Edge{
 @builtin(position) pos:vec4f,@location(0) color:vec4f,
 @location(1) @interpolate(flat) origin:vec2f,@location(2) @interpolate(flat) gradient:vec2f
 }
 @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Edge{
 let k=${start}u+(id/6u)*12u;
 let a=vec2f(data[k],data[k+1u]);let b=vec2f(data[k+6u],data[k+7u]);
 let delta=(b-a)*params.xy;
 let minor=select(vec2f(1,0),vec2f(0,1),abs(delta.x)>=abs(delta.y));
 let gradient=vec2f(-delta.y,delta.x)/max(max(abs(delta.x),abs(delta.y)),.00001);
 let corners=array<vec2f,6>(vec2f(0,-1),vec2f(1,-1),vec2f(0,1),vec2f(1,-1),vec2f(1,1),vec2f(0,1));let corner=corners[id%6u];
 let shift=vec2f(f32(copy==1u||copy==2u),-f32(copy>=2u));
 let origin=vec2f(.5+.5*a.x,.5-.5*a.y)*params.xy+.5*vec2f(shift.x,-shift.y);
 return Edge(vec4f(mix(a,b,corner.x)+(shift+2.*minor*corner.y)/params.xy,0,1),
 vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]),origin,vec2f(gradient.x,-gradient.y));}
 @fragment fn fragment(v:Edge)->@location(0) vec4f{
 let coverage=saturate(1.-abs(dot(v.pos.xy-v.origin,v.gradient)));
 return vec4f(v.color.rgb,v.color.a*data[32]*coverage);}
 `,
  };
}

export const borderStart = meshStorage;
export const borderNames = [
  "ob_size",
  "ib_size",
  "ob_r",
  "ob_g",
  "ob_b",
  "ob_a",
  "ib_r",
  "ib_g",
  "ib_b",
  "ib_a",
  "darken_center",
] as const;
export const borderStage: Stage = {
  target: "history",
  read: "none",
  alphaBlend: "match-color",
  blend: "over",
  // One center triangle, followed by four quads for each of the two borders.
  vertices: 51,
  code:
    bindings +
    `
struct BorderVertex {
 @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) @interpolate(flat) layer:u32,
}
@vertex fn vertex(@builtin(vertex_index) id:u32)->BorderVertex {
 let k=${borderStart}u;let outer=data[k];let inner=data[k+1u];
 if(id<3u){
   let uv=vec2f(f32((id<<1u)&2u),f32(id&2u));
   return BorderVertex(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv,0u);
 }
 // projectM rotates one four-vertex triangle fan around each side of each border.
 let n=id-3u;let layer=n/24u;
 let r=select(1.,1.-outer,layer==1u);let s=select(1.-outer,1.-outer-inner,layer==1u);
 let corners=array<vec2f,4>(vec2f(s,s),vec2f(r,r),vec2f(r,-r),vec2f(s,-s));
 let tri=array<u32,6>(0,1,2,0,2,3);var p=corners[tri[n%6u]];
 switch (n/6u)%4u {case 1u:{p=vec2f(-p.y,p.x);}case 2u:{p=-p;}case 3u:{p=vec2f(p.y,-p.x);}default:{}}
 return BorderVertex(vec4f(p.x,-p.y,0,1),vec2f(0),layer+1u);
}
@fragment fn fragment(v:BorderVertex)->@location(0) vec4f{
 if(data[32]==0.){discard;}
 let k=${borderStart}u;let xy=abs(2.*v.uv-1.);
 if(v.layer>0u) {
   let at=k+select(2u,6u,v.layer==2u);
   if(data[at+3u]<=.001){discard;}
   return vec4f(data[at],data[at+1u],data[at+2u],data[at+3u]);
 }
 let center=max(0.,1.-xy.x/(.05*min(1.,params.y/params.x))-xy.y/.05);
 return vec4f(0,0,0,data[k+10u]*.09375*center);}`,
};

export function texturedShapeStage(
  start: number,
  texture: number,
  sides: number,
  instances: number,
  additive: boolean,
  variableSides = false,
): Stage {
  const sideCount = variableSides ? "u32(data[settings+2u])" : sides + "u";
  return {
    target: "history",
    read: "previous",
    addressMode: "repeat",
    alphaBlend: "match-color",
    blend: additive ? "add" : "over",
    vertices: sides * 3 * instances,
    code:
      bindings +
      `
  @group(0) @binding(8) var blurSampler:sampler;
  @group(0) @binding(11) var shapeSampler:sampler;
  struct ShapeVertex{@builtin(position) pos:vec4f,@location(0) color:vec4f,@location(1) uv:vec2f,@location(2) @interpolate(flat) blur:u32}
  @vertex fn vertex(@builtin(vertex_index) id:u32)->ShapeVertex{
   let k=${start}u+id*6u;let settings=${texture}u+(id/${3 * sides}u)*6u; let corner=id%3u;
   let side=((id/3u)%${sides}u+u32(corner==2u))%${sideCount};
   let angle=f32(side)*6.2831853/f32(${sideCount})+data[settings]+.78539816;
   var uv=vec2f(.5);
   if(corner!=0u){uv+=.5*vec2f(cos(angle)*min(1.,params.y/params.x),sin(angle))/data[settings+1u];}
   return ShapeVertex(vec4f(data[k],data[k+1u],0,1),vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]),uv,u32(data[settings+5u]));
  }
  @fragment fn fragment(v:ShapeVertex)->@location(0) vec4f{var sample:vec4f;
   if(v.blur!=0u){sample=textureSampleLevel(mainImage,blurSampler,v.uv,0.);}
   else{sample=textureSampleLevel(mainImage,shapeSampler,v.uv,0.);}
   return sample*v.color*vec4f(1,1,1,data[32]);}`,
  };
}

export const motionMapStage: Stage = {
  target: "target:motion",
  read: "none",
  format: "rg16float",
  vertices: 32 * 24 * 6,
  code:
    bindings +
    warpMesh(false, false) +
    `@fragment fn fragment(v:V)->@location(0) vec4f{return vec4f(v.uv,0,1);}`,
};
export const motionNames = [
  "mv_x",
  "mv_y",
  "mv_dx",
  "mv_dy",
  "mv_l",
  "mv_r",
  "mv_g",
  "mv_b",
  "mv_a",
] as const;
// Evaluate coverage at pixel centers using the unmodified endpoints. Interpolating
// corner offsets can hide subpixel motion that becomes visible at high source alpha.
export function motionStage(start: number): Stage {
  return {
    target: "previous",
    read: "target:motion",
    readFrame: "previous",
    alphaBlend: "match-color",
    blend: "over",
    vertices: 6,
    instances: 64 * 48,
    code:
      bindings +
      `
 struct Edge{@builtin(position) pos:vec4f,@location(0) @interpolate(flat) endpoints:vec4f,@location(1) color:vec4f}
 @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) grid:u32)->Edge{
 let k=${start}u;
 let counts=clamp(vec2f(data[k],data[k+1u]),vec2f(0.),vec2f(64,48));
 let index=vec2f(f32(grid%64u),f32(grid/64u));
 let pos=(index+.25)/(counts-.75)+vec2f(data[k+2u],-data[k+3u]);
 let color=vec4f(data[k+5u],data[k+6u],data[k+7u],data[k+8u]);
 if(any(index>=floor(counts))||any(pos<=vec2f(.0001))||any(pos>=vec2f(.9999))||color.a<.0001){return Edge(vec4f(2,2,0,1),vec4f(0),vec4f(0));}
 let oldUV=textureSampleLevel(mainImage,linearSampler,pos,0.).rg;
 let dist=(oldUV-pos)*data[k+4u];let len=length(dist);let minimum=length(1.25/params.xy);
 var delta=dist;
 if(len<=minimum){if(len>1e-8){delta*=minimum/len;}else{delta=vec2f(minimum);}}
 let corners=array<vec2f,6>(vec2f(0,-1),vec2f(1,-1),vec2f(0,1),vec2f(1,-1),vec2f(1,1),vec2f(0,1));
 // A smooth native line covers two neighboring samples on the minor screen axis.
 // Its end planes stay perpendicular to the major axis, including for short trails.
 let line=delta*params.xy;
 let minor=select(vec2f(1,0),vec2f(0,1),abs(line.x)>=abs(line.y));
 let corner=corners[id];
 let uv=pos+corner.x*delta+minor*corner.y/params.xy;
 return Edge(vec4f(uv*2.-1.,0,1),vec4f(pos*params.xy,(pos+delta)*params.xy),color);}
 @fragment fn fragment(v:Edge)->@location(0) vec4f{
 let start=v.endpoints.xy;
 let line=v.endpoints.zw-start;
 let pixel=vec2f(v.pos.x,params.y-v.pos.y)-start;
 var offset:f32;
 if(abs(line.x)>=abs(line.y)){offset=pixel.y-pixel.x*line.y/line.x;}
 else{offset=pixel.x-pixel.y*line.x/line.y;}
 return vec4f(v.color.rgb,v.color.a*max(0.,1.-abs(offset)));}`,
  };
}
