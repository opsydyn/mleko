import { roamVectors, shaderVectors } from "./shader-inputs";
import { compositeMesh, compositeGridVertices } from "./hue-shader";
import { milkNoisePixels } from "./milk-noise";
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
// projectM draws each blur pass as a strip of two triangles, (0,1,2) and (2,1,3), over
// (0,0)..(1,1). The reference GPU's interpolation of the coordinate across them is the
// hardware's own, and the same two triangles drawn here get the same bits.
const blurQuad = `@vertex fn vertex(@builtin(vertex_index) id:u32)->V {
let k=array<u32,6>(0u,1u,2u,2u,1u,3u)[id];let uv=vec2f(f32(k&1u),f32(k>>1u));return V(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv,uv);}`;
// q1–q32, history availability, aspect, inverse aspect, half-texel center and warp animation
// precede the mesh.
export const warpVertexStart = 45;
export const warpVertexStride = 12;
// Reconstruct the original UV from the float32 clip-space mesh position, as projectM does.
// Motion reads only the transformed UV, so keep its existing vertex program.
const warpMesh = (
  polar: boolean,
  inverted: boolean,
  radiusOffset?: number,
  texelOffset = 0.5,
) => `${
  polar
    ? `struct WarpVertex {
  @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) orig:vec2f, @location(2) polar:vec2f
}
${
  radiusOffset === undefined
    ? `fn warpPolar(uv:vec2f,index:vec2u)->vec2f {
  if (all(index==vec2u(16,12))) {return vec2f(0.);}
  let p=(2.*uv-1.)*(params.xy/max(params.x,params.y));
  // The signed branch cut runs along the negative x axis, including +pi on the axis.
  var angle=select(0.,3.141592653589793,p.x<0.);
  if(index.y!=12u) {angle=atan2(p.y,p.x);}
  return vec2f(length(p),angle);
}`
    : // projectM's float32 hypotf and atan2f of each vertex, computed on the CPU.
      `fn warpPolar(uv:vec2f,index:vec2u)->vec2f {
  return vec2f(data[${radiusOffset}u+index.x+33u*index.y],data[${radiusOffset + 33 * 25}u+index.x+33u*index.y]);
}`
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
// projectM computes (u - cx)/sx; a rounded reciprocal multiplied differs by a unit in the last place.
let base=fma(position*(.5*invZoom),aspect,.5-center)/stretch;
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
return ${polar ? "WarpVertex" : "V"}(vec4f(${inverted ? "uv*vec2f(2,2)-vec2f(1,1)" : "uv*vec2f(2,-2)+vec2f(-1,1)"},0,1),transformed,(position*.5+.5)${texelOffset ? "+.5/params.xy" : ""}${polar ? ",warpPolar(uv,index)" : ""});}`;
const meshStorage = warpVertexStart + 33 * 25 * warpVertexStride;
export function imageStage(
  stage:
    | { kind: "warp"; texelOffset: 0 | 0.5; warpRange?: "native" | "bounded" }
    | { kind: "comp"; halfTexelOffset: number },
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
  roamOffset?: number,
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
  const { kind } = stage;
  // Restore the normalised write boundary without quantising the floating-point history.
  const store = (value: string) =>
    stage.kind === "warp" && stage.warpRange === "bounded" ? `saturate(${value})` : value;
  const grid = kind === "comp";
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
          // projectM's GetBlurN is `tex2D(…).xyz*range + minimum`, and on the reference GPU the
          // product is rounded before the minimum is added. Metal fuses the two when they are one
          // expression, so the product's bits are observed in between.
          const apart = scale !== 0 && scale !== 1 && minimum !== 0;
          const decoded = apart
            ? `select(product,vec3f(0.),bitcast<vec3u>(product)==vec3u(0x80000000u))+${minimum}`
            : `${sample}.rgb*${scale}+${minimum}`;
          // Both blur formats store normalised colour. Its decoded endpoints bound the float that
          // projectM rounds before applying any subsequent preset arithmetic.
          const rgb =
            scale === 1 && minimum === 0
              ? sample + ".rgb"
              : scale === 0
                ? decoded
                : `clamp(${decoded},vec3f(${minimum}),vec3f(${Math.fround(scale + minimum)}))`;
          return (
            `@group(0) @binding(${4 + index}) var blurImage${level}:texture_2d<f32>; fn sampleBlur${level}(uv:vec2f)->vec3f{${apart ? `let product=${sample}.rgb*${scale};` : ""}return ${rgb};}` +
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
  const roam = roamVectors
    .map((name, vector) => {
      if (!new RegExp("\\bm_" + name + "\\b").test(body)) return "";
      if (roamOffset === undefined) throw new Error("Missing roam vector slots for " + name);
      const lanes = [0, 1, 2, 3].map((lane) => "data[" + (roamOffset + 4 * vector + lane) + "]");
      return "var m_" + name + "=vec4f(" + lanes.join(",") + ");";
    })
    .join("");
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
      [1, 2, 3, 4]
        .map((width) => {
          const type = width === 1 ? "f32" : "vec" + width + "f";
          return body.includes("shaderMod" + width + "(")
            ? `fn shaderMod${width}(x:${type},y:${type})->${type}{return x-y*floor(x/y);}`
            : "";
        })
        .join("\n") +
      ["tangentProduct", "roundedProduct", "roundedTerm"]
        .flatMap((prefix) => [1, 2, 3, 4].map((width) => [prefix, prefix + width, width] as const))
        .map(([prefix, name, width]) => {
          if (!body.includes(name + "(")) return "";
          const type = width === 1 ? "f32" : "vec" + width + "f";
          const bits = width === 1 ? "u32" : "vec" + width + "u";
          // modf observes the rounded intermediate. Its two parts reconstruct the
          // finite input exactly, so a following scale or sum cannot fold into it.
          const parts = "let parts=modf(v);";
          // A term's recombined parts are also observed through their bits, so Metal cannot add
          // the whole part after the term's partner in the sum.
          return prefix === "roundedTerm"
            ? `fn ${name}(v:${type})->${type}{${parts}let r=parts.whole+parts.fract;return select(r,${type}(0.),bitcast<${bits}>(r)==${bits}(0x80000000u));}`
            : `fn ${name}(v:${type})->${type}{${parts}return parts.whole+parts.fract;}`;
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
        ? warpMesh(polar, true, radiusOffset, stage.texelOffset)
        : compositeMesh(hueOffset, polar ? radiusOffset : undefined, stage.halfTexelOffset)) +
      (shaderBody === undefined
        ? `@fragment fn fragment(v:V)->@location(0) vec4f {
            let uv=v.uv;
            return ${store(mainSample("MAIN") + "*vec4f(vec3f(params.w),1.)")};
          }`
        : `
 fn sampleMain(uv:vec2f)->vec3f{return ${mainSample("MAIN")}.rgb${maskWarpMain ? "*data[32]" : ""};}
 @fragment fn fragment(v:${vertexType})->@location(0) vec4f {${hueOffset === undefined ? "" : "var m_hue_shader=v.hue;"}${polarInputs}
 ${body.includes("m_texsize_noise_mq") ? "let m_texsize_noise_mq=vec4f(256.,256.,1./256.,1./256.);" : ""}${body.includes("m_texsize_noise_hq") ? "let m_texsize_noise_hq=vec4f(256.,256.,1./256.,1./256.);" : ""}let m_texsize_noise_lq=vec4f(256.,256.,1./256.,1./256.);var m_uv=${grid ? "v.orig" : "v.uv"};let m_uv_orig=v.orig;let m_texsize=vec4f(params.xy,1./params.xy);let m_time=params.z;${aspect}
 ${randomOffset === undefined ? "" : `let m_rand_frame=vec4f(data[${randomOffset}],data[${randomOffset + 1}],data[${randomOffset + 2}],data[${randomOffset + 3}]);`}
 ${frameOffset !== undefined && body.includes("m_frame") ? "let m_frame=data[" + frameOffset + "];" : ""}${q}${bands}${vectors}${roam}${presetRandom ? "var m_rand_preset=vec4f(" + presetRandom.join(",") + ");" : ""}
 var m_ret=vec3f(0.);${body}
 return ${store("vec4f(m_ret,1.)")};}`),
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

export const presentReference: Stage = {
  ...presentComposite,
  code:
    bindings +
    fullscreen +
    `
  @group(0) @binding(4) var composite:texture_2d<f32>;
  @fragment fn fragment(v:V)->@location(0) vec4f {
    let p=vec2i(v.pos.xy);
    let size=vec2f(textureDimensions(composite));
    let footprint=abs(vec2f(dpdx(v.uv.x),dpdy(v.uv.y)))*size;
    if(all(round(size/footprint)==size)){
      return textureLoad(composite,vec2i(p.x,i32(size.y)-1-p.y),0);
    }
    // Integrate texel overlap when presenting the reference grid on a smaller
    // canvas. Bound work on tiny previews with a stratified four-tap fallback.
    let center=vec2f(v.uv.x,1.-v.uv.y)*size;
    if(max(footprint.x,footprint.y)>2.){
      let d=footprint*.25;
      return .25*(textureSampleLevel(composite,linearSampler,(center+d)/size,0.)+
        textureSampleLevel(composite,linearSampler,(center-d)/size,0.)+
        textureSampleLevel(composite,linearSampler,(center+d*vec2f(-1,1))/size,0.)+
        textureSampleLevel(composite,linearSampler,(center+d*vec2f(1,-1))/size,0.));
    }
    let lo=max(center-footprint*.5,vec2f(0));
    let hi=min(center+footprint*.5,size);
    var sum=vec4f(0);
    for(var y=i32(lo.y);y<i32(ceil(hi.y));y++){
      for(var x=i32(lo.x);x<i32(ceil(hi.x));x++){
        let origin=vec2f(f32(x),f32(y));
        let overlap=min(hi,origin+1.)-max(lo,origin);
        sum+=textureLoad(composite,vec2i(x,y),0)*overlap.x*overlap.y;
      }
    }
    return sum/(footprint.x*footprint.y);
  }`,
};
// Upsample the bare warp once, before the simulation receives any foreground draws.
// Replay both orientations, keeping previous-frame reads on the simulation grid.
export function displayGeometry(draws: readonly Stage[], warp?: Stage): Stage[] {
  const base: Stage = warp
    ? {
        ...warp,
        displayOnly: true,
        doubleGrid: true,
        target: "target:geometry",
        read: "target:fine",
        readFrame: "previous",
      }
    : {
        displayOnly: true,
        target: "target:geometry",
        read: "target:warp",
        vertices: 3,
        code:
          bindings +
          fullscreen +
          `
    @fragment fn fragment(v:V)->@location(0) vec4f {
      return textureSampleLevel(mainImage,linearSampler,v.uv,0.);
    }`,
      };
  // Repeated draws share an occurrence counter. Keep it separate from the simulation.
  const copies = new Map<Stage, Stage>();
  return [
    base,
    ...draws.map((stage) => {
      const existing = copies.get(stage);
      if (existing) return existing;
      const copy: Stage = {
        ...stage,
        displayOnly: true,
        target: stage.target === "history" ? "target:picture" : "target:geometry",
        read:
          stage.read === "current"
            ? "target:picture"
            : stage.read === "target:warp" || stage.read === flippedRows
              ? "target:geometry"
              : stage.read,
        loadIntermediate:
          stage.read === "none" || stage.read === "previous" || !!stage.loadIntermediate,
      };
      copies.set(stage, copy);
      return copy;
    }),
  ];
}
// The native warp carries the sub-texel signal. Remove its block mean each frame
// so slow changes still come from the reference recursion. Scale all four deviations
// together per channel to stay in range without biasing the mean near black or white.
export const fineHistory: Stage = {
  displayOnly: true,
  target: "target:fine",
  format: "rgba16float",
  read: "current",
  auxiliary: "target:picture",
  vertices: 3,
  code:
    bindings +
    fullscreen +
    `
  @group(0) @binding(4) var picture:texture_2d<f32>;
  @fragment fn fragment(v:V)->@location(0) vec4f {
    let p=vec2i(v.pos.xy);
    let block=p/2;
    let origin=block*2;
    let a=textureLoad(picture,origin,0).rgb;
    let b=textureLoad(picture,origin+vec2i(1,0),0).rgb;
    let c=textureLoad(picture,origin+vec2i(0,1),0).rgb;
    let d=textureLoad(picture,origin+vec2i(1,1),0).rgb;
    let mean=(a+b+c+d)*.25;
    let base=textureLoad(mainImage,block,0);
    let lower=mean-min(min(a,b),min(c,d));
    let upper=max(max(a,b),max(c,d))-mean;
    let floorSpan=vec3f(0.000001);
    let gain=saturate(min(base.rgb/max(lower,floorSpan),(1.-base.rgb)/max(upper,floorSpan)));
    let right=p.x!=origin.x;
    let value=select(select(a,b,right),select(c,d,right),p.y!=origin.y);
    return vec4f(base.rgb+(value-mean)*gain,base.a);
  }`,
};
// Reuse the foreground surface after fineHistory consumes it. Only the composite
// sees this attenuated signal. The next warp reads the full-strength fine texture.
export const balancedDisplay: Stage = {
  displayOnly: true,
  target: "target:picture",
  format: "rgba16float",
  read: "current",
  auxiliary: "target:fine",
  vertices: 3,
  code:
    bindings +
    fullscreen +
    `
  @group(0) @binding(4) var fine:texture_2d<f32>;
  @fragment fn fragment(v:V)->@location(0) vec4f {
    let p=vec2i(v.pos.xy);
    let base=textureSampleLevel(mainImage,linearSampler,v.uv,0.);
    let detail=textureLoad(fine,p,0).rgb-textureLoad(mainImage,p/2,0).rgb;
    // Preserve overbright foreground colours. Only bound the added detail.
    let correction=clamp(detail*.25,-max(base.rgb,vec3f(0.)),max(1.-base.rgb,vec3f(0.)));
    return vec4f(base.rgb+correction,base.a);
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

// projectM stretches each horizontal pass relative to its parent before storage.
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

// 4.1.8 blurs the previous framebuffer after motion vectors, before it is
// reused for composite. Historical replay starts from the fresh warp instead.
export function blurStages(
  edge: number,
  ranges: readonly BlurRange[],
  source: "previous" | "current",
  highPrecision = false,
): Stage[] {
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
    // Preserve the normalised write boundary after range encoding, including
    // before the vertical filter reads horizontal samples outside the authored range.
    const rgb = `color*${gain}*fade${vertical ? "" : ranges[level - 1]!.encode}`;

    return {
      ...(highPrecision ? { format: "rgba16float" as const } : {}),
      target: vertical ? blurTarget(level) : horizontal,
      read: vertical ? horizontal : level === 1 ? source : blurTarget(level - 1),
      vertices: 6,
      dimensions: (w, h) => [blurExtent(w, divisor, 16), blurExtent(h, divisor, 4)],
      code:
        bindings +
        blurQuad +
        `
 fn tap(uv:vec2f)->vec3f{return textureSample(mainImage,linearSampler,uv).rgb;}
 @fragment fn fragment(v:V)->@location(0) vec4f{let size=vec2f(textureDimensions(mainImage));let uv=v.uv${vertical ? "" : level === 1 ? "+vec2f(1.,-1.)/size" : "+vec2f(1.,1.)/size"};var color=vec3f(0);${taps.join("\n")}
 let fade=${vertical && level === 1 ? "1.-" + edge + "*(1.-saturate(5.*sqrt(min(min(uv.x,uv.y),1.-max(uv.x,uv.y)))))" : "1."};
 return vec4f(${highPrecision ? "saturate(" + rgb + ")" : rgb},1.);}`,
    };
  };
  return Array.from({ length: ranges.length }, (_, i) => [
    pass(i + 1, false),
    pass(i + 1, true),
  ]).flat();
}

// The float32 product a*b as the Apple GPU's viewport transform rounds it. The multiplier adds
// half an ulp of the binade the product has before it is normalised and then truncates, so a
// product that stays in that binade rounds a tie away from zero, and one that carries into the
// next binade rounds up only from three quarters of an ulp. The 48-bit mantissa product is
// held in two 24-bit limbs. Zero and values outside the normal range keep the plain product.
const viewportProduct = `
 fn viewportProduct(a:f32,b:f32)->f32{
 let ua=bitcast<u32>(a);let ub=bitcast<u32>(b);
 let ea=(ua>>23u)&255u;let eb=(ub>>23u)&255u;
 if(ea==0u||eb==0u||ea==255u||eb==255u){return a*b;}
 let ma=(ua&0x7fffffu)|0x800000u;let mb=(ub&0x7fffffu)|0x800000u;
 let ah=ma>>12u;let al=ma&0xfffu;let bh=mb>>12u;let bl=mb&0xfffu;
 let mid=ah*bl+al*bh;
 let low=((mid&0xfffu)<<12u)+al*bl+0x400000u;
 let high=ah*bh+(mid>>12u)+(low>>24u);
 let carry=high>>23u;
 let mantissa=select((high<<1u)|((low>>23u)&1u),high,carry==1u);
 let exponent=ea+eb+carry;
 if(exponent<128u||exponent>381u){return a*b;}
 return bitcast<f32>(((ua^ub)&0x80000000u)|((exponent-127u)<<23u)|(mantissa&0x7fffffu));
}`;

export function geometryStage(
  start: number,
  vertices: number,
  topology: GPUPrimitiveTopology,
  additive: boolean,
  wave?: "custom" | "smoothed" | "centered-spiro" | "derivative-line",
  instances = 1,
  loop = false,
  copyPixels = 1,
  invertWaveY = false,
): Stage {
  const get = `fn point(i:u32)->Point{let k=${start}u+i*6u;return Point(vec4f(data[k],data[k+1u],0,1),vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]));}`;
  // Native custom waves use viewport width for both offsets of the thick line.
  const verticalCopyExtent = wave === "custom" ? "params.x" : "params.y";
  const spiroLine = wave === "centered-spiro" && topology === "line-strip";
  // Native mode 4 assigns a dot's half-subpixel tie to the next framebuffer row. Its lines once
  // moved the same way, which tilted a sloped segment into the next row a column early.
  const derivative = wave === "derivative-line";
  const customLine = wave === "custom" && topology === "line-strip";
  // projectM rasterizes into a framebuffer whose rows run the other way. A line sample exactly
  // on a row boundary then lights the other row, and a line through a pixel corner the other
  // column, so these lines, custom ones thin or thick, centered-spiro and derivative ones, are
  // drawn between two row flips.
  // An untextured shape's fan lands on a half level at single pixels, and the row decides which
  // way it rounds, as for textured shapes.
  const shapeFill = !wave && topology === "triangle-list";
  const derivativeLine = derivative && topology === "line-strip";
  const flipped =
    customLine ||
    spiroLine ||
    derivativeLine ||
    (wave === "smoothed" && topology === "line-strip") ||
    shapeFill;
  // 4.1.8 reverses built-in wave Y after all thick copies. For lines that cancels the
  // intermediate target's row inversion. Dots need the projection before viewport snapping.
  const projectDots = invertWaveY && !flipped;
  const invertRows = flipped && !invertWaveY;
  const dots = topology === "point-list" && wave !== undefined && !derivative;
  // Preserve the four float32 terms in projectM's SmoothWave order. projectM smooths every
  // custom and classic wave this way before drawing its dots, thin lines or thick lines.
  const midpoint = `let prev=point(max(1u,i)-1u).pos.xy;
 let next=point(i+1u).pos.xy;
 let after=point(min(i+2u,${vertices - 1}u)).pos.xy;
 let pair=fma(vec2f(-.15),prev,1.15*p.pos.xy);
 let triple=fma(vec2f(1.15),next,pair);
 p.pos=vec4f(.5*fma(vec2f(-.15),after,triple),0,1);`;
  return {
    target: flipped ? flippedRows : "history",
    loadIntermediate: flipped,
    read: "none",
    vertices: wave ? 2 * vertices - 1 : vertices,
    instances,
    topology,
    alphaBlend: "match-color",
    blend: additive ? "add" : "over",
    code:
      bindings +
      (dots ? viewportProduct : "") +
      `
 struct Point{@builtin(position) pos:vec4f,@location(0) color:vec4f}
 ${get}
 @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Point{
 ${wave ? `let i=id/2u;var p=point(i);${loop ? `if(id==${2 * vertices - 1}u){p=point(0u);}else ` : ""}if(id%2u==1u){${midpoint}}` : "var p=point(id);"}
 p.pos.x+=${copyPixels}.*f32(copy==1u||copy==2u)/params.x;p.pos.y-=${copyPixels}.*f32(copy>=2u)/${verticalCopyExtent};${projectDots ? "p.pos.y=-p.pos.y;" : ""}
 ${
   // Custom-wave dots use the same native point cells as classic dots. On the Apple GPU,
   // projectM's window coordinate is the clip coordinate times half the viewport, rounded as
   // the viewport transform rounds it, plus half the viewport. Columns count from the left
   // and rows from the bottom. The coordinate snaps to 1/256 pixel with ties rounded up.
   dots
     ? `let half=params.xy*.5;
 let window=vec2f(viewportProduct(p.pos.x,half.x),viewportProduct(p.pos.y,half.y))+half;
 let cell=ceil(floor(window*256.+.5)/256.)-1.;
 p.pos=vec4f((cell+.5)/params.xy*2.-1.,0,1);`
     : derivative && !derivativeLine
       ? `let row=(1.-p.pos.y)*params.y*.5;
 if(abs(row-round(row))<=1./512.){p.pos.y=(1.-2.*round(row)/params.y)-1./(128.*params.y);}`
       : ""
 }${invertRows ? "p.pos.y=-p.pos.y;" : ""}return p;}
 @fragment fn fragment(v:Point)->@location(0) vec4f{return vec4f(v.color.rgb,v.color.a*data[32]);}`,
  };
}

// A smooth line's major axis is the longer of its snapped ends' spans, x on a tie.
const snappedXMajor = `
 fn snappedXMajor(a:vec2f,b:vec2f)->bool{let d=abs(floor(b*256.+.5)-floor(a*256.+.5));return d.x>=d.y;}`;
// projectM draws motion vectors and shape outlines as 1-pixel smooth lines. On the reference GPU
// each line's endpoints snap to a 1/256-pixel grid on its major axis. The minor offset is
// measured from the snapped line, the snap's shift at the pixel is lost from coverage, and the
// span is half-open on the major axis. The major axis is the longer of the snapped ends'
// spans, x on a tie. Fragments exist only inside the quad a pixel either side of the line on
// the minor axis, with its corners on the 1/256-pixel grid. Arguments are window coordinates
// with y up, as OpenGL counts them.
const smoothLineCoverage = `
 fn smoothLineCoverage(ax:f32,ay:f32,bx:f32,by:f32,px:f32,py:f32)->f32{
 let sax=floor(ax*256.+.5)/256.;let say=floor(ay*256.+.5)/256.;
 let sbx=floor(bx*256.+.5)/256.;let sby=floor(by*256.+.5)/256.;
 let xMajor=abs(sbx-sax)>=abs(sby-say);
 let a=select(ay,ax,xMajor);let b=select(by,bx,xMajor);
 let am=select(ax,ay,xMajor);let bm=select(bx,by,xMajor);
 let p=select(py,px,xMajor);let pm=select(px,py,xMajor);
 let sa=select(say,sax,xMajor);let sb=select(sby,sbx,xMajor);
 if(p<min(sa,sb)||p>=max(sa,sb)){return 0.;}
 let t=(p-sa)/(sb-sa);
 let lo0=floor((am-1.)*256.+.5)/256.;let lo1=floor((bm-1.)*256.+.5)/256.;
 let hi0=floor((am+1.)*256.+.5)/256.;let hi1=floor((bm+1.)*256.+.5)/256.;
 if(pm<=lo0+t*(lo1-lo0)||pm>=hi0+t*(hi1-hi0)){return 0.;}
 let offset=pm-(am+t*(bm-am));
 let shift=(sa-a)*(1.-t)+(sb-b)*t;
 return max(0.,1.-abs(offset)-abs(shift));
}
 // The major axis of the coverage, for the quad that carries it.
`;

/** Cover shape outlines as projectM's 1-pixel smooth line loops, one segment at a time. */
export function outlineStage(
  start: number,
  segments: number,
  additive: boolean,
  thick = false,
  flipped = false,
): Stage {
  return {
    target: flipped ? flippedRows : "history",
    loadIntermediate: flipped,
    read: "none",
    vertices: segments * 6,
    instances: thick ? 4 : 1,
    alphaBlend: "match-color",
    blend: additive ? "add" : "over",
    code:
      bindings +
      viewportProduct +
      smoothLineCoverage +
      snappedXMajor +
      `
 struct Edge{@builtin(position) pos:vec4f,@location(0) color:vec4f,@location(1) @interpolate(flat) endpoints:vec4f}
 // Keep endpoints and half-pixel offsets in native window coordinates. Only the
 // raster quad and the fragment row depend on the attachment orientation.
 fn window(clip:vec2f)->vec2f{
 let half=params.xy*.5;
 return vec2f(viewportProduct(clip.x,half.x),viewportProduct(clip.y,half.y))+half;
 }
 @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Edge{
 let k=${start}u+(id/6u)*12u;
 // A thick outline is drawn four times, its points moved by half a pixel in turn.
 let offset=vec2f(f32(copy==1u||copy==2u),-f32(copy>=2u))/params.xy;
 let a=vec2f(data[k],data[k+1u])+offset;let b=vec2f(data[k+6u],data[k+7u])+offset;
 let line=(b-a)*params.xy;let ends=vec4f(window(a),window(b));
 let xMajor=snappedXMajor(ends.xy,ends.zw);
 let minor=select(vec2f(1,0),vec2f(0,1),xMajor);
 let major=select(vec2f(0,sign(line.y)),vec2f(sign(line.x),0),xMajor);
 let corners=array<vec2f,6>(vec2f(0,-1),vec2f(1,-1),vec2f(0,1),vec2f(1,-1),vec2f(1,1),vec2f(0,1));let corner=corners[id%6u];
 // The quad reaches a pixel either side and 1/128 of a pixel past each end.
 let pos=mix(a,b,corner.x)+(2.*minor*corner.y*(1.+1./128.)+major*(corner.x-.5)/32.)/params.xy;
 return Edge(vec4f(${flipped ? "pos.x,-pos.y" : "pos"},0,1),
 vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]),ends);}
 @fragment fn fragment(v:Edge)->@location(0) vec4f{
 let e=v.endpoints;
 let coverage=smoothLineCoverage(e.x,e.y,e.z,e.w,v.pos.x,${flipped ? "v.pos.y" : "params.y-v.pos.y"});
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
  // Four quads for each of the two borders.
  vertices: 48,
  code:
    bindings +
    `
struct BorderVertex {
 @builtin(position) pos:vec4f, @location(0) @interpolate(flat) layer:u32,
}
@vertex fn vertex(@builtin(vertex_index) id:u32)->BorderVertex {
 let k=${borderStart}u;let outer=data[k];let inner=data[k+1u];
 // projectM rotates one four-vertex triangle fan around each side of each border.
 let layer=id/24u;
 let r=select(1.,1.-outer,layer==1u);let s=select(1.-outer,1.-outer-inner,layer==1u);
 let corners=array<vec2f,4>(vec2f(s,s),vec2f(r,r),vec2f(r,-r),vec2f(s,-s));
 let tri=array<u32,6>(0,1,2,0,2,3);var p=corners[tri[id%6u]];
 switch (id/6u)%4u {case 1u:{p=vec2f(-p.y,p.x);}case 2u:{p=-p;}case 3u:{p=vec2f(p.y,-p.x);}default:{}}
 return BorderVertex(vec4f(p.x,-p.y,0,1),layer+1u);
}
@fragment fn fragment(v:BorderVertex)->@location(0) vec4f{
 if(data[32]==0.){discard;}
 let at=${borderStart}u+select(2u,6u,v.layer==2u);
 if(data[at+3u]<=.001){discard;}
 return vec4f(data[at],data[at+1u],data[at+2u],data[at+3u]);}`,
};

// projectM rasterizes into an OpenGL framebuffer whose first row is the bottom of the image.
// Stages that must land on its rows draw into this target, which holds the history with its rows
// reversed, with y negated. A textured shape is one: the GPU interpolates its texture coordinate
// from the window position, and a few units in the last place move a filter weight to the next
// 1/256 step.
export const flippedRows = "target:flipped-rows";

// projectM darkens the center with a four-triangle fan whose alpha is 3/32 at the center and
// 0 at its corners. The GPU interpolates that alpha, and the rows it rasterizes on decide where a
// blend lands on a half level, so the fan is drawn on projectM's rows.
export const darkenCenterStage: Stage = {
  target: flippedRows,
  loadIntermediate: true,
  read: "none",
  alphaBlend: "match-color",
  blend: "over",
  vertices: 12,
  code:
    bindings +
    `
struct CenterVertex { @builtin(position) pos:vec4f, @location(0) alpha:f32 }
@vertex fn vertex(@builtin(vertex_index) id:u32)->CenterVertex {
 let h=.05;let w=h*min(1.,params.y/params.x);
 let rim=array<vec2f,5>(vec2f(-w,0.),vec2f(0.,-h),vec2f(w,0.),vec2f(0.,h),vec2f(-w,0.));
 if(id%3u==0u){return CenterVertex(vec4f(0,0,0,1),data[${borderStart}u+10u]*.09375);}
 let p=rim[id/3u+id%3u-1u];
 return CenterVertex(vec4f(p.x,-p.y,0,1),0.);
}
@fragment fn fragment(v:CenterVertex)->@location(0) vec4f{
 if(data[32]==0.){discard;}
 return vec4f(0,0,0,v.alpha);}`,
};

export function texturedShapeStage(
  start: number,
  texture: number,
  sides: number,
  instances: number,
  additive: boolean,
  variableSides = false,
  corners = 0,
): Stage {
  const sideCount = variableSides ? "u32(data[settings+2u])" : sides + "u";
  return {
    target: flippedRows,
    loadIntermediate: true,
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
   if(corner!=0u){let c=${corners}u+((id/${3 * sides}u)*${sides}u+side)*2u;uv=vec2f(data[c],data[c+1u]);}
   return ShapeVertex(vec4f(data[k],-data[k+1u],0,1),vec4f(data[k+2u],data[k+3u],data[k+4u],data[k+5u]),uv,u32(data[settings+5u]));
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
// Copies of the first-end triangle across each motion vector, the triangle itself included.
// They are spread over the line's two pixels.
const motionCopies = 16;
const motionVertices = 3 * (motionCopies + 2);
// projectM draws each motion vector as a 1-pixel smooth line. The reference GPU's driver draws
// that as one line two pixels wide, with corners on the 1/256-pixel grid. The GPU interpolates
// the line's own window position across it, and the driver covers each pixel by one less its
// distance from that position along x and along y.
//
// WebGPU has no wide lines. The line's interpolation is that of the triangle on its first end:
// the first end a pixel either side on the minor axis, and the second end a pixel toward the
// lower coordinate. That triangle keeps its interpolation when it is moved across the line, and
// no other triangle measured has it. So this stage draws, on projectM's rows and for each
// vector in turn:
//   - the triangle moved two pixels across, which lies just outside the line and draws nothing;
//   - the triangle itself and 15 copies, each an eighth of a pixel further across;
//   - the other half of the quad, for the pixels by the second end that no copy reaches.
// Every vertex of a vector has one depth, and a fragment draws only above the depth already
// there. So each pixel goes to the first of a vector's triangles to cover it, the first triangle
// keeps the copies inside the line, and a later vector draws over an earlier one.
export function motionStage(start: number): Stage {
  return {
    target: flippedRows,
    loadIntermediate: true,
    read: "target:motion",
    readFrame: "previous",
    alphaBlend: "match-color",
    blend: "over",
    vertices: motionVertices,
    instances: 64 * 48,
    depthTest: "greater",
    // The rows are copied in and out only while the vectors are visible.
    vertexRange: {
      stride: 0,
      count: (data) => (motionVisible(data, start) ? motionVertices : 0),
    },
    code:
      bindings +
      viewportProduct +
      snappedXMajor +
      `
 struct Edge{@builtin(position) pos:vec4f,@location(0) @interpolate(linear) line:vec2f,@location(1) color:vec4f}
 @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) grid:u32)->Edge{
 let k=${start}u;
 let pos=vec2f(data[k+${motionNames.length}u+grid%64u],data[k+${motionNames.length + 64}u+grid/64u]);
 let color=vec4f(data[k+5u],data[k+6u],data[k+7u],data[k+8u]);
 if(any(pos<vec2f(0.))||color.a<.0001){return Edge(vec4f(2,2,0,1),vec2f(0),vec4f(0));}
 let oldUV=textureSampleLevel(mainImage,linearSampler,pos,0.).rg;
 let dist=(oldUV-pos)*data[k+4u];let len=length(dist);let minimum=length(1.25/params.xy);
 var delta=dist;
 if(len<=minimum){if(len>1e-8){delta*=minimum/len;}else{delta=vec2f(minimum);}}
 // projectM's clip coordinates of the line's ends. Its window rows count up from the bottom of
 // its framebuffer, which are this target's rows from the top.
 let half=params.xy*.5;
 let a=pos*2.-1.;let b=(pos+delta)*2.-1.;
 // Where the rasterizer places each end, through the GPU's viewport product.
 let ra=vec2f(viewportProduct(a.x,half.x),viewportProduct(a.y,half.y))+half;
 let rb=vec2f(viewportProduct(b.x,half.x),viewportProduct(b.y,half.y))+half;
 let minor=select(vec2f(1,0),vec2f(0,1),snappedXMajor(ra,rb));
 let triangle=id/3u;let guard=triangle==0u;let rest=triangle==${motionCopies + 1}u;
 let firstEnd=array<vec2f,3>(vec2f(0,-1),vec2f(1,-1),vec2f(0,1));
 let secondEnd=array<vec2f,3>(vec2f(1,-1),vec2f(1,1),vec2f(0,1));
 var corner=firstEnd[id%3u];if(rest){corner=secondEnd[id%3u];}
 let first=corner.x<.5;
 // How far across the line this copy of the first triangle lies, in pixels.
 let across=select(f32(triangle-1u)*${2 / motionCopies},2.,guard);
 let at=floor(select(rb,ra,first)*256.+.5)/256.+minor*(corner.y+select(across,0.,rest));
 let depth=f32(grid+1u)*16./65535.;
 // The position the driver interpolates is the clip coordinate scaled and moved in one rounding.
 return Edge(vec4f(at.x/half.x-1.,1.-at.y/half.y,depth,1),fma(select(b,a,first),half,half),
  vec4f(color.rgb,select(color.a,0.,guard)));}
 @fragment fn fragment(v:Edge)->@location(0) vec4f{
 let d=abs(v.pos.xy-v.line);
 return vec4f(v.color.rgb,v.color.a*max(0.,1.-d.x-d.y));}`,
  };
}
/** Whether projectM draws motion vectors this frame: both counts positive and alpha visible. */
const motionVisible = (data: Float32Array, start: number) =>
  data[start]! >= 1 && data[start + 1]! >= 1 && data[start + 8]! >= Math.fround(0.0001);
/** The motion stage's floats: its nine values, then the starts of 64 columns and 48 rows. */
export const motionFloats = motionNames.length + 64 + 48;
/**
 * Where projectM starts each motion vector: 64 columns then 48 rows, and -1 where it draws none.
 * projectM computes these on the CPU in float32 steps, where a quotient is correctly rounded. The
 * GPU's quotient is not, and the line's coverage shows a last-place difference.
 */
export function motionGrid(
  values: { readonly x: number; readonly y: number; readonly dx: number; readonly dy: number },
  out: Float32Array,
  at: number,
) {
  const f = Math.fround;
  const axis = (value: number, cap: number, shift: number, base: number) => {
    // projectM caps the truncated count, so a value below the cap's next whole number keeps its
    // fractional divert and spreads the capped rows over that many cells.
    const whole = Math.trunc(value);
    const count = Math.min(whole, cap);
    const divert = whole > cap ? 0 : Math.min(1, Math.max(0, f(f(value) - whole)));
    const cells = f(f(f(count + divert) + 0.25) - 1);
    for (let i = 0; i < cap; i++) {
      const pos = f(f(f(i + 0.25) / cells) + shift);
      out[base + i] = i < count && pos > f(0.0001) && pos < f(0.9999) ? pos : -1;
    }
  };
  axis(values.x, 64, f(values.dx), at);
  axis(values.y, 48, -f(values.dy), at + 64);
}
/** Copy the previous frame onto projectM's rows for the motion vectors, or back again. */
export const motionRows = (start: number, back: boolean): Stage => ({
  ...(back ? flipRows(flippedRows, "previous") : flipRows("previous", flippedRows)),
  vertexRange: { stride: 0, count: (data) => (motionVisible(data, start) ? 3 : 0) },
});
