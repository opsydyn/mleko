import type { Stage } from "@widmo/webgpu";
import type { Registers } from "./eel";

interface DisplayPass {
  /** The weight of the image this pass draws: one, or its share of the video echo. */
  readonly mix: number;
  /** The gamma redraw's share: one, except for the last redraw. */
  readonly gamma: number;
}

/** The passes projectM's VideoEcho draws, in order, each added to the eight-bit target. */
export function displayPasses(gammaAdj: number, echoAlpha: number): DisplayPass[] {
  const f = Math.fround,
    gamma = f(gammaAdj),
    echo = f(echoAlpha);
  if (echo > f(0.001)) {
    // Each image is drawn once and then redrawn while the gamma lasts beyond one.
    const redraws = gamma > f(0.001) ? Math.trunc(f(gamma - f(0.0001))) : 0;
    const image = (mix: number) => [
      { mix, gamma: 1 },
      ...Array.from({ length: redraws }, (_, r) => ({
        mix,
        gamma: r === redraws - 1 ? f(gamma - redraws) : 1,
      })),
    ];
    return [...image(f(1 - echo)), ...image(echo)];
  }
  const count = Math.trunc(f(gamma - f(0.0001))) + 1;
  return Array.from({ length: count }, (_, r) => ({
    mix: 1,
    gamma: r === count - 1 ? f(gamma - r) : 1,
  }));
}

/** VideoEcho's four corner shades, computed in projectM's float steps with zero hue offsets. */
export function fillDisplayShades(time: number, storage: Float32Array, offset: number): void {
  const f = Math.fround,
    t = f(f(time) * 30);
  for (let corner = 0; corner < 4; corner++) {
    const channel = (rate: number, phase: number, step: number) =>
      f(f(0.6) + f(f(0.3) * f(Math.sin(f(f(f(t * f(rate)) + phase) + corner * step)))));
    const shade = [channel(0.0143, 3, 21), channel(0.0107, 1, 13), channel(0.0129, 6, 9)];
    const maximum = Math.max(...shade);
    for (const value of shade) storage[offset++] = f(0.5 + f(0.5 * f(value / maximum)));
  }
}

// MilkDrop's gamma control and video echo add passes into an eight-bit colour target.
export function classicDisplay(v: Registers, shades: number): Stage {
  const echo = v.fvideoechoalpha ?? 0,
    zoom = v.fvideoechozoom ?? 2,
    orientation = Math.max(0, Math.trunc(v.nvideoechoorientation ?? 0) % 4);
  if (Math.fround(echo) > Math.fround(0.001) && zoom <= 0)
    throw new Error("Video echo zoom must be positive");
  const passes = displayPasses(Math.max(0, v.fgammaadj ?? 2), echo);
  const filters = [
    v.bbrighten ? "col=written(1.-written((1.-col)*(1.-col)));" : "",
    v.bdarken ? "col=written(col*col);" : "",
    v.bsolarize ? "col=2.*written(col*(1.-col));" : "",
    v.binvert ? "col=1.-col;" : "",
  ].join("\n");
  const f = Math.fround,
    echoes = f(echo) > f(0.001);
  // Each pass's vertex colour is its weight times the corner's shade, rounded to float.
  const weights = [...new Set(passes.map((pass) => f(pass.gamma * pass.mix)))];
  // The first pass replaces the target and each later one is added to the stored levels. With
  // a video echo, the second half of the passes draws the reflected image.
  const draws = passes
    .map((pass, i) => {
      const image = echoes && i >= passes.length / 2 ? "reflected" : "base";
      const src = `observed(${image}*v.color${weights.indexOf(f(pass.gamma * pass.mix))})`;
      return i === 0 ? `var col=written(${src});` : `col=written(col+${src});`;
    })
    .join("\n");
  return {
    target: "screen",
    read: "current",
    vertices: 4,
    topology: "triangle-strip",
    code: `
 @group(0) @binding(0) var<uniform> p:vec4f;
 @group(0) @binding(1) var samp:sampler;
 @group(0) @binding(2) var image:texture_2d<f32>;
 @group(0) @binding(3) var<storage,read> data:array<f32>;
 struct V{@builtin(position) pos:vec4f,@location(0) uv:vec2f,${weights.map((_, j) => `@location(${j + 1}) color${j}:vec3f`).join(",")}}
 @vertex fn vertex(@builtin(vertex_index) i:u32)->V{
 let uv=vec2f(f32(i%2u),f32(i/2u));let k=${shades}u+i*3u;
 let shade=vec3f(data[k],data[k+1u],data[k+2u]);
 let aspect=max(1.,p.y/p.x);
 return V(vec4f((uv*2.-1.)*vec2f(1,-1)*(1.+1./p.xy)*vec2f(aspect,1),0,1),uv,${weights.map((w) => `${w}f*shade`).join(",")});}
 // modf observes the product, so Metal cannot fuse it into the sum the blend computes.
 fn observed(v:vec3f)->vec3f{let parts=modf(v);return parts.whole+parts.fract;}
 // The float an eight-bit level reads back as, k/255 rounded once.
 fn level(k:vec3f)->vec3f{let d=k*(1./255.);return fma(fma(-d,vec3f(255.),k),vec3f(1./255.),d);}
 // A float written to an eight-bit target takes the nearest level, and a half rounds up.
 fn written(v:vec3f)->vec3f{
 let s=saturate(v);let m=floor(s*255.);
 return level(m+step(vec3f(0.),fma(s,vec3f(255.),-(m+.5))));}
 @fragment fn fragment(v:V)->@location(0) vec4f {
 let base=textureSample(image,samp,v.uv).rgb;
 ${
   echoes
     ? `let other=vec2f(.5)+(v.uv-.5)*vec2f(${orientation & 1 ? "-1" : "1"},${orientation & 2 ? "-1" : "1"})/${zoom};let reflected=textureSample(image,samp,other).rgb;`
     : ""
 }
 ${draws}
 ${filters}return vec4f(col,1.);}`,
  };
}
