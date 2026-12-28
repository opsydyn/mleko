// Fixed-function GPU counterpart of mleko_milk_warp and mleko_milk_blur.
// All intermediate texture rows use the same increasing y order as Blood.
// The final display pass alone accounts for the direction of the canvas.
export function makeMilkWarpGL(gl, w, h) {
  function dimensions(x, y, limit) {
    return Number.isInteger(x) && Number.isInteger(y) && x > 0 && y > 0 && x <= limit && y <= limit;
  }
  if (!dimensions(w, h, gl.getParameter(gl.MAX_TEXTURE_SIZE)) || w * h > 1048576)
    throw Error('Invalid GPU feedback dimensions');

  const vertex = `#version 300 es
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(p*2.0-1.0, 0.0, 1.0);
    }`;
  const header = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    uniform sampler2D image;
    out vec4 result;

    // texelFetch bypasses the limited precision of hardware linear filtering.
    vec3 rgb(ivec2 p) {
      return floor(texelFetch(image, p, 0).rgb * 255.0 + 0.5);
    }
  `;
  const classic = `
    uniform sampler2D grid;
    uniform sampler2D axes;
    uniform bool wrapUV;
    uniform float decay;
    void main() {
      ivec2 pixel = ivec2(gl_FragCoord.xy);
      vec2 x = texelFetch(axes, ivec2(pixel.x,0), 0).rg;
      vec2 y = texelFetch(axes, ivec2(pixel.y,1), 0).rg;
      ivec2 cell = ivec2(x.x, y.x);
      vec2 a = texelFetch(grid,cell,0).rg;
      vec2 b = texelFetchOffset(grid,cell,0,ivec2(1,0)).rg;
      vec2 c = texelFetchOffset(grid,cell,0,ivec2(0,1)).rg;
      vec2 d = texelFetchOffset(grid,cell,0,ivec2(1,1)).rg;
      // Preserve Blood's multiply/add order on both interpolations.
      vec2 top = a*(1.0-x.y) + b*x.y;
      vec2 bottom = c*(1.0-x.y) + d*x.y;
      vec2 uv = top*(1.0-y.y) + bottom*y.y;
      if (wrapUV) uv = fract(uv);
      // shader_sat maps NaN and nonpositive values to zero as well.
      uv = mix(vec2(0.0),min(vec2(1.0),uv),greaterThan(uv,vec2(0.0)));
      ivec2 size = textureSize(image,0);
      vec2 p = max(vec2(0.0),uv*vec2(size)-0.5);
      ivec2 lo = ivec2(p), hi = min(lo+1,size-1);
      vec2 f = p-vec2(lo);
      vec3 row0 = rgb(lo)*(1.0-f.x) + rgb(ivec2(hi.x,lo.y))*f.x;
      vec3 row1 = rgb(ivec2(lo.x,hi.y))*(1.0-f.x) + rgb(hi)*f.x;
      vec3 value = floor((row0*(1.0-f.y)+row1*f.y)*decay);
      result = vec4(value/255.0,1.0);
    }`;
  const filter = `
    uniform ivec2 delta;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      ivec2 edge = textureSize(image,0)-1;
      vec3 sides = rgb(max(p-delta,ivec2(0))) + rgb(min(p+delta,edge));
      vec3 ends = rgb(max(p-2*delta,ivec2(0))) + rgb(min(p+2*delta,edge));
      // Integer taps fit exactly in highp. Quantise at each axis, including
      // the horizontal scratch pass, with ties rounded up as in milk_filter.
      vec3 value = floor((6.0*rgb(p)+4.0*sides+ends+8.0)/16.0);
      result = vec4(value/255.0,1.0);
    }`;

  const T = gl.TEXTURE_2D;
  const textures = [],
    programs = [];
  let warpPass,
    blurPass,
    grid,
    axes,
    cols,
    rows,
    closed = false;
  function close() {
    if (closed) return;
    closed = true;
    for (const texture of textures) gl.deleteTexture(texture);
    for (const program of programs) gl.deleteProgram(program);
  }
  function program(code, names) {
    const handle = gl.createProgram();
    if (!handle) throw Error('Cannot create feedback program');
    programs.push(handle);
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, header + code],
    ]) {
      const shader = gl.createShader(type);
      if (!shader) throw Error('Cannot create feedback shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader));
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle));
    gl.useProgram(handle);
    gl.uniform1i(gl.getUniformLocation(handle, 'image'), 0);
    const pass = { handle };
    for (const name of names) pass[name] = gl.getUniformLocation(handle, name);
    return pass;
  }
  function lookup() {
    const tex = gl.createTexture();
    if (!tex) throw Error('Cannot allocate feedback lookup');
    textures.push(tex);
    gl.bindTexture(T, tex);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return tex;
  }
  try {
    warpPass = program(classic, ['grid', 'axes', 'wrapUV', 'decay']);
    gl.uniform1i(warpPass.grid, 1);
    gl.uniform1i(warpPass.axes, 2);
    blurPass = program(filter, ['delta']);
    gl.activeTexture(gl.TEXTURE0);
    grid = lookup();
    axes = lookup();
  } catch (error) {
    close();
    throw error;
  }

  function begin(pass) {
    if (closed) throw Error('Feedback passes already closed');
    gl.viewport(0, 0, w, h);
    gl.bindVertexArray(null);
    gl.useProgram(pass.handle);
  }
  function draw(source, target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(T, source);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function coordinates(nx, ny) {
    // GPU division may become a reciprocal multiply. A one-ULP difference
    // can move a decayed colour across an integer boundary on every frame.
    // Upload this small lookup only when the mesh dimensions change.
    const stride = Math.max(w, h);
    const data = new Float32Array(4 * stride);
    const f = Math.fround;
    for (let i = 0; i < w; i++) {
      const cell = Math.floor(((2 * i + 1) * nx) / (2 * w));
      data[2 * i] = cell;
      data[2 * i + 1] = f(f((i + 0.5) * nx) / w) - cell;
    }
    for (let j = 0; j < h; j++) {
      const y = f(f((j + 0.5) * ny) / h);
      const cell = Math.min(ny - 1, Math.floor(y));
      data[2 * (stride + j)] = cell;
      data[2 * (stride + j) + 1] = y - cell;
    }
    gl.texImage2D(T, 0, gl.RG32F, stride, 2, 0, gl.RG, gl.FLOAT, data);
  }
  function warp(source, target, frame) {
    const { mesh, cols: nx, rows: ny, vars } = frame;
    if (
      !dimensions(nx, ny, 512) ||
      // The engine's typed arrays can belong to the parent window.
      !ArrayBuffer.isView(mesh) ||
      Object.prototype.toString.call(mesh) !== '[object Float32Array]' ||
      mesh.length < 2 * (nx + 1) * (ny + 1)
    )
      throw Error('Invalid GPU feedback mesh');
    begin(warpPass);
    const resize = nx !== cols || ny !== rows;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(T, axes);
    if (resize) coordinates(nx, ny);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(T, grid);
    if (resize) gl.texImage2D(T, 0, gl.RG32F, nx + 1, ny + 1, 0, gl.RG, gl.FLOAT, mesh);
    else gl.texSubImage2D(T, 0, 0, 0, nx + 1, ny + 1, gl.RG, gl.FLOAT, mesh);
    cols = nx;
    rows = ny;
    gl.uniform1i(warpPass.wrapUV, Number(vars.wrap > 0.0001));
    gl.uniform1f(warpPass.decay, vars.decay > 0 ? Math.min(1, vars.decay) : 0);
    draw(source, target);
  }
  function blur(source, scratch, scratchFramebuffer, target, radius) {
    if (!Number.isInteger(radius) || radius < 1 || radius > 4)
      throw Error('Invalid GPU blur spacing');
    begin(blurPass);
    gl.uniform2i(blurPass.delta, radius, 0);
    draw(source, scratchFramebuffer);
    gl.uniform2i(blurPass.delta, 0, radius);
    draw(scratch, target);
  }
  return { warp, blur, close };
}
