import type { Stage } from "@widmo/webgpu";
import type { Registers } from "./eel";
// MilkDrop's gamma control adds passes into an eight-bit colour target.
export function classicDisplay(v: Registers): Stage {
  const gamma = Math.max(0, v.fgammaadj ?? 2),
    echo = v.fvideoechoalpha ?? 0,
    zoom = v.fvideoechozoom ?? 2,
    orientation = Math.max(0, Math.trunc(v.nvideoechoorientation ?? 0) % 4);
  if (echo > 0.001 && zoom <= 0) throw new Error("Video echo zoom must be positive");
  const displayGamma = echo > 0.001 ? Math.max(1, gamma) : gamma;
  const filters = [
    v.bbrighten ? "col=quantized(1.-quantized((1.-col)*(1.-col)));" : "",
    v.bdarken ? "col=quantized(col*col);" : "",
    v.bsolarize ? "col=2.*quantized(col*(1.-col));" : "",
    v.binvert ? "col=1.-col;" : "",
  ].join("\n");
  return {
    target: "screen",
    read: "current",
    vertices: 4,
    topology: "triangle-strip",
    code: `
 @group(0) @binding(0) var<uniform> p:vec4f;
 @group(0) @binding(1) var samp:sampler;
 @group(0) @binding(2) var image:texture_2d<f32>;
 struct V{@builtin(position) pos:vec4f,@location(0) uv:vec2f,@location(1) shade:vec3f}
 @vertex fn vertex(@builtin(vertex_index) i:u32)->V{
 let uv=vec2f(f32(i%2u),f32(i/2u));let n=f32(i);
 let rgb=.6+.3*sin(p.z*vec3f(.429,.321,.387)+vec3f(3,1,6)+n*vec3f(21,13,9));
 let shade=.5+.5*rgb/max(rgb.r,max(rgb.g,rgb.b));
 let aspect=max(1.,p.y/p.x);
 return V(vec4f((uv*2.-1.)*vec2f(1,-1)*(1.+1./p.xy)*vec2f(aspect,1),0,1),uv,shade);}
 fn quantized(v:vec3f)->vec3f{return round(saturate(v)*255.)/255.;}
 fn gammaPass(col:vec3f)->vec3f{return floor(${displayGamma}f)*quantized(col)+quantized(fract(${displayGamma}f)*col);}
 @fragment fn fragment(v:V)->@location(0) vec4f {
 let base=textureSample(image,samp,v.uv).rgb*v.shade;
 ${
   echo > 0.001
     ? `let other=vec2f(.5)+(v.uv-.5)*vec2f(${orientation & 1 ? "-1" : "1"},${orientation & 2 ? "-1" : "1"})/${zoom};let reflected=textureSample(image,samp,other).rgb*v.shade;
 var col=saturate(gammaPass(base*(1.-${echo}))+gammaPass(reflected*${echo}));`
     : "var col=saturate(gammaPass(base));"
 }
 ${filters}return vec4f(col,1.);}`,
  };
}
