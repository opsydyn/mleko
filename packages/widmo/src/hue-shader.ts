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
export const hueVertices = 30 * 22 * 6;
export const hueMesh = (offset: number) => `
struct HueVertex {
  @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) orig:vec2f, @location(2) hue:vec3f
}
fn hueCorner(corner:u32)->vec3f {
  let k=${offset}u+corner*3u;
  return vec3f(data[k],data[k+1u],data[k+2u]);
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
  let hue=mix(mix(hueCorner(1u),hueCorner(0u),uv.x),mix(hueCorner(3u),hueCorner(2u),uv.x),uv.y);
  return HueVertex(vec4f(position.x,-position.y,0,1),uv,uv+.5/params.xy,hue);
}`;
