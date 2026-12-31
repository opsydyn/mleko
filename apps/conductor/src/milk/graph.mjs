// The Milk graph owns persistent RGBA8 targets in the display context. The
// previous and next images are always distinct, even if a shader has no blur.
// The feedback loop never includes the display shader, DOM controls or actors.
export function makeMilkGraph(gl, w, h, levels, preset, makeWarp, makePaint) {
  if (!Number.isInteger(levels) || levels < 0 || levels > 3)
    throw Error('Unsupported graph blur count');
  const T = gl.TEXTURE_2D,
    F = gl.FRAMEBUFFER;
  const textures = [],
    buffers = [];
  let program, warp, ink, scratch, paint, history, next, layers;
  let closed = false,
    populated = false,
    groups = 0;
  function target(attachment = true) {
    const tex = gl.createTexture();
    if (!tex) throw Error('Cannot allocate a Milk texture');
    textures.push(tex);
    gl.bindTexture(T, tex);
    gl.texStorage2D(T, 1, gl.RGBA8, w, h);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (!attachment) return tex;
    const fb = gl.createFramebuffer();
    if (!fb) throw Error('Cannot allocate a Milk framebuffer');
    buffers.push(fb);
    gl.bindFramebuffer(F, fb);
    gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, tex, 0);
    if (gl.checkFramebufferStatus(F) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Incomplete Milk graph target');
    return { tex, fb };
  }
  function attach(type, code) {
    const shader = gl.createShader(type);
    if (!shader) throw Error('Cannot allocate an ink shader');
    try {
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    } finally {
      gl.deleteShader(shader);
    }
  }
  function close() {
    if (closed) return;
    closed = true;
    warp?.close();
    if (program) gl.deleteProgram(program);
    for (const fb of buffers) gl.deleteFramebuffer(fb);
    for (const tex of textures) gl.deleteTexture(tex);
    paint = null;
  }
  function reset() {
    gl.bindFramebuffer(F, history.fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(F, null);
    populated = false;
  }
  try {
    warp = makeWarp(gl, w, h);
    gl.activeTexture(gl.TEXTURE0);
    history = target();
    next = target();
    if (levels) scratch = target();
    layers = Array.from({ length: levels }, () => target());
    ink = target(false);
    program = gl.createProgram();
    if (!program) throw Error('Cannot allocate an ink program');
    attach(
      gl.VERTEX_SHADER,
      `#version 300 es
      void main() {
        vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
        gl_Position=vec4(p*2.-1.,0.,1.);
      }`
    );
    attach(
      gl.FRAGMENT_SHADER,
      `#version 300 es
      precision highp float;
      uniform highp sampler2D ink;
      out vec4 result;
      void main() { result=texelFetch(ink,ivec2(gl_FragCoord.xy),0); }`
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program));
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(w, h)
        : document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
    if (!ctx) throw Error('Cannot allocate the Milk brush surface');
    paint = makePaint(ctx, w, h, preset);
    reset();
  } catch (error) {
    close();
    throw error;
  } finally {
    gl.bindFramebuffer(F, null);
  }

  // Textured geometry and motion vectors need access to the *previous*
  // image before the warp. They stay with the Wasm rasteriser. An edited
  // score may enable them mid-song, so check the evaluated frame as well.
  function unsupported(frame) {
    const v = frame.vars;
    if (v.mv_a >= 0.0001 && v.mv_x >= 1 && v.mv_y >= 1) return 'motion vectors';
    let runs = 0,
      last;
    for (const shape of frame.shapes) {
      if (Math.trunc(shape.textured || 0)) return 'textured shapes';
      const add = !!Math.trunc(shape.additive);
      if (last !== add) {
        last = add;
        runs++;
      }
    }
    // Avoid a full-surface upload per instance on adversarial blend changes.
    return runs > 12 ? 'many shape blend changes' : null;
  }
  function stamp(canvas, mode, x, y, width, height) {
    // Preserve the Canvas rasteriser's edge coverage and premultiplied colours.
    // Upload directly from its surface, without materialising a JS pixel plane.
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texSubImage2D(T, 0, x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.scissor(x, y, width, height);
    gl.blendFuncSeparate(
      gl.ONE,
      mode === 'lighter' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA,
      gl.ZERO,
      gl.ONE
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    groups++;
  }
  const inputs = new Array(levels + 1);
  function run(frame, audio) {
    if (closed) throw Error('Milk graph released');
    groups = 0;
    gl.disable(gl.DITHER);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    try {
      warp.warp(history.tex, next.fb, frame);
      gl.bindFramebuffer(F, next.fb);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(T, ink);
      gl.enable(gl.BLEND);
      gl.enable(gl.SCISSOR_TEST);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try {
        paint.ink(frame, audio, stamp);
      } finally {
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
      }
      inputs[0] = next.tex;
      for (let i = 0; i < levels; i++) {
        const to = layers[i];
        warp.blur(inputs[i], scratch.tex, scratch.fb, to.fb, 1 << i);
        inputs[i + 1] = to.tex;
      }
      [history, next] = [next, history];
      populated = true;
      return inputs;
    } finally {
      gl.enable(gl.DITHER);
      gl.bindFramebuffer(F, null);
    }
  }

  // Only for a one-way runtime handoff when a later equation requests a
  // reference-only effect. The normal graph has no readPixels call.
  function handoff(vm) {
    if (!populated || gl.isContextLost()) return;
    const rgba = new Uint8Array(4 * w * h);
    gl.bindFramebuffer(F, history.fb);
    try {
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      vm.capture(rgba);
    } finally {
      gl.bindFramebuffer(F, null);
    }
  }
  return { run, reset, close, unsupported, handoff, groups: () => groups };
}
