import { atan2f, fma32 } from "./float32";
// projectM's comparison profile fixes the four per-preset hue phase offsets to zero.
export function fillHueCorners(time: number, storage: Float32Array, offset: number) {
  const f = Math.fround;
  const t = f(f(time) * 30);
  for (let corner = 0; corner < 4; corner++) {
    const channel = (rate: number, phase: number, step: number) =>
      f(0.6) + f(0.3) * Math.sin(f(f(f(t * f(rate)) + phase) + corner * step));
    const red = channel(0.0143, 3, 21);
    const green = channel(0.0107, 1, 13);
    const blue = channel(0.0129, 6, 9);
    const maximum = Math.max(red, green, blue);
    storage[offset++] = 0.5 + 0.5 * (red / maximum);
    storage[offset++] = 0.5 + 0.5 * (green / maximum);
    storage[offset++] = 0.5 + 0.5 * (blue / maximum);
  }
}

// The native 32 by 24 grid duplicates both center lines to handle the polar-angle seam.
// Cells on the seam have no area. Draw the 30 by 22 remaining cells directly.
export const compositeGridVertices = 30 * 22 * 6;
// projectM computes each composite vertex's radius and angle on the CPU in float32. Seam
// vertices take fixed angles, which each quadrant applies to its own copy of the center lines.
const compositePolar = (polarOffset: number) => `
fn compositePolar(grid:vec2u,left:bool,top:bool)->vec2f {
  let pi=3.141592653589793;
  let point=grid.y*31u+grid.x;
  var angle=data[${polarOffset + 31 * 23}u+point];
  if (grid.x==15u && grid.y==11u) {
    // Each quadrant owns its center vertex and its own angle there.
    angle=pi*select(select(.25,.75,left),select(1.75,1.25,left),top);
  } else if (grid.x==15u) {
    angle=pi*select(.5,1.5,top);
  } else if (grid.y==11u) {
    angle=select(select(0.,2.*pi,top),pi,left);
  }
  return vec2f(data[${polarOffset}u+point],angle);
}
`;

// projectM's FinalComposite::SquishToCenter with exponent 3, rounded as float32 like powf.
function squishToCenter(x: number) {
  const f = Math.fround;
  return x > 0.5 ? f(f(f(x * 2 - 1) ** 3) * 0.5 + 0.5) : f(f(1 - f(f(1 - x * 2) ** 3)) * 0.5);
}

// projectM builds the composite grid on the CPU in float32 and interpolates texture coordinates
// from it. Bilinear filtering quantizes its weights, so a last-bit difference in an interpolated
// coordinate can change a sampled texel. Each entry is a clip-space position and texture
// coordinate before the half-texel offset, for the 31 by 23 distinct grid points.
const compositeGrid = (() => {
  const f = Math.fround;
  const points: string[] = [];
  for (let y = 0; y <= 22; y++) {
    const v = squishToCenter(f(y * f(1 / 22)));
    for (let x = 0; x <= 30; x++) {
      const u = squishToCenter(f(x * f(1 / 30)));
      points.push(`vec4f(${f(u * 2 - 1)},${-f(v * 2 - 1)},${u},${v})`);
    }
  }
  return `const compositeGrid=array<vec4f,${points.length}>(${points.join(",")});`;
})();

/**
 * projectM's FinalComposite::UvToMathSpace for the 31 by 23 distinct grid points: each radius,
 * then each angle, as the float32 values the reference host computes.
 */
export function fillCompositePolar(aspectX: number, aspectY: number, out: Float32Array) {
  const f = Math.fround;
  const ax = f(aspectX);
  const ay = f(aspectY);
  const diagonal = f(Math.sqrt(fma32(ax, ax, f(ay * ay))));
  for (let y = 0; y <= 22; y++) {
    const py = f(f(squishToCenter(f(y * f(1 / 22))) * 2 - 1) * ay);
    for (let x = 0; x <= 30; x++) {
      const px = f(f(squishToCenter(f(x * f(1 / 30))) * 2 - 1) * ax);
      const point = y * 31 + x;
      out[point] = f(f(Math.sqrt(fma32(px, px, f(py * py)))) / diagonal);
      const angle = atan2f(py, px);
      out[31 * 23 + point] = angle < 0 ? f(angle + f(6.2831853071796)) : angle;
    }
  }
}

export const compositeMesh = (
  offset: number | undefined,
  polarOffset: number | undefined,
  halfTexelOffset: number,
) => `
${compositeGrid}
struct HueVertex {
  @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) orig:vec2f${offset === undefined ? "" : ", @location(2) hue:vec3f"}${polarOffset === undefined ? "" : ", @location(3) polar:vec2f"}
}
${polarOffset === undefined ? "" : compositePolar(polarOffset)}${
  offset === undefined
    ? ""
    : `fn hueCorner(corner:u32)->vec3f {
  let k=${offset}u+corner*3u;
  return vec3f(data[k],data[k+1u],data[k+2u]);
}`
}
@vertex fn vertex(@builtin(vertex_index) id:u32)->HueVertex {
  let cell=vec2u(id/6u%30u,id/6u/30u);
  let left=cell.x<15u;
  let top=cell.y<11u;
  let central=all(cell==vec2u(15,11));
  let diagonal=(left!=top)!=central;
  let slash=array<vec2u,6>(vec2u(0,1),vec2u(0,0),vec2u(1,0),vec2u(1,0),vec2u(1,1),vec2u(0,1));
  let backslash=array<vec2u,6>(vec2u(0,0),vec2u(1,0),vec2u(1,1),vec2u(1,1),vec2u(0,1),vec2u(0,0));
  let grid=cell+select(slash[id%6u],backslash[id%6u],diagonal);
  let center=2.*vec2f(grid)/vec2f(30,22)-1.;
  let position=center*center*center;
  let uv=position*.5+.5;
  ${offset === undefined ? "" : "let hue=mix(mix(hueCorner(1u),hueCorner(0u),uv.x),mix(hueCorner(3u),hueCorner(2u),uv.x),uv.y);"}
  let native=compositeGrid[grid.y*31u+grid.x];
  let halfTexel=vec2f(data[${halfTexelOffset}],data[${halfTexelOffset + 1}]);
  // Rasterize in projectM's bottom-up row order; presentation flips the rows back.
  return HueVertex(vec4f(native.x,-native.y,0,1),uv,native.zw+halfTexel${offset === undefined ? "" : ",hue"}${polarOffset === undefined ? "" : ",compositePolar(grid,left,top)"});
}`;
