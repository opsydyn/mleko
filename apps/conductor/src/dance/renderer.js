// The stage has three passes: opaque figures and depth, the liquid feedback
// pair, then the lens. Text and instrument controls never enter the history.
function makeTheatre(canvas, engine, shaders, surfaces) {
  const gl = canvas.getContext('webgl2', {
    // Combined scores expose the Milk canvas through the empty parts of the
    // lens pass. Standalone Dance and Swarm still output opaque frames.
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;
  const { min, max, sin, cos, floor } = Math;
  const screen = `#version 300 es
    precision highp float;
    out vec2 uv;
    #ifdef MILK_LAYER
    uniform vec4 clock;
    uniform vec4 play;
    flat out vec4 globalFlow;
    #endif
    void main(){
       #ifdef MILK_LAYER
       float strength=clock.z*(clock.w==2.?.82:clock.w==3.?.92:clock.w==4.?.8:1.);
       globalFlow=vec4(cos(play.z),sin(play.z),.004*sin(clock.x),pow(strength,max(.06,clock.y)));
       #endif
       uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
       gl_Position=vec4(uv*2.-1.,0.,1.);
    }`;
  function program(vertex, frag) {
    const p = gl.createProgram();
    function attach(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
      gl.deleteShader(sh);
    }
    attach(gl.VERTEX_SHADER, vertex);
    attach(gl.FRAGMENT_SHADER, frag);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name;
      uniforms[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    return { p, ...uniforms };
  }
  const people = program(shaders.vertex, shaders.robot),
    backdrop = program(screen, shaders.field),
    lens = program(screen, shaders.lens);
  // The lens blends neighbouring mip levels for two fractional radii.
  // Its integer radius can sample the same texture without that extra blend.
  const bloom = gl.createSampler();
  gl.samplerParameteri(bloom, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
  gl.samplerParameteri(bloom, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(bloom, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindSampler(8, bloom);
  let overlay = null;
  const model = makeMachine();
  const mesh = gl.createVertexArray();
  gl.bindVertexArray(mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, model.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.indices, gl.STATIC_DRAW);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, i * 12);
  }
  gl.bindVertexArray(null);

  // Compile the optional composite shader lazily. Dance can still run on
  // a driver that supports the original stage but rejects the extension.
  let assembly = null;
  function prepare(forms, timeline) {
    // Layered cues need the velocity field and trails, but never a second
    // sky or floor. Link once during score preparation, outside the draw loop.
    if (!overlay && engine.current?.milkLayer) {
      const field = shaders.field.replace('\n', '\n#define MILK_LAYER\n');
      // Broadcast the exact GLSL results for the global roll, phase and
      // history decay to every fragment without a CPU trigonometry round trip.
      const vertex = screen.replace('\n', '\n#define MILK_LAYER\n');
      overlay = program(vertex, field);
    }
    if (!assembly)
      assembly = makeAssembly(gl, program, shaders, engine, model, mesh, surfaces, {
        use,
        target,
        texture,
      });
    assembly.prepare(forms, timeline);
  }
  function texture(w, h, depth = false, repeat = false, bytes = null, mip = false) {
    const id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    const filter = depth ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter);
    for (const dir of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, dir, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      depth ? gl.DEPTH_COMPONENT24 : gl.RGBA8,
      w,
      h,
      0,
      depth ? gl.DEPTH_COMPONENT : gl.RGBA,
      depth ? gl.UNSIGNED_INT : gl.UNSIGNED_BYTE,
      bytes
    );
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return id;
  }
  function noiseTexture(fractal) {
    let seed = 80723;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const bytes = new Uint8Array(256 * 256 * 4);
    if (!fractal) for (let i = 0; i < bytes.length; i++) bytes[i] = random() * 256;
    else
      for (let c = 0; c < 2; c++) {
        const output = new Float32Array(65536);
        for (let n = 4; n <= 128; n *= 2) {
          const grid = Float32Array.from({ length: n * n }, () => random() - 0.5);
          const value = (i, j) => grid[(i % n) + n * (j % n)];
          for (let y = 0; y < 256; y++)
            for (let x = 0; x < 256; x++) {
              const u = (x * n) / 256,
                v = (y * n) / 256,
                i = floor(u),
                j = floor(v);
              const f = u - i,
                g = v - j,
                k = f * f * (3 - 2 * f),
                l = g * g * (3 - 2 * g);
              output[y * 256 + x] +=
                ((1 - k) * ((1 - l) * value(i, j) + l * value(i, j + 1)) +
                  k * ((1 - l) * value(i + 1, j) + l * value(i + 1, j + 1))) *
                Math.pow(4 / n, 0.91);
            }
        }
        for (let i = 0; i < output.length; i++)
          bytes[i * 4 + c] = max(0, min(255, 127.5 + output[i] * 220));
      }
    return texture(256, 256, false, true, bytes, true);
  }
  const grain = noiseTexture(false),
    clouds = noiseTexture(true);
  function use(slot, loc, id) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.uniform1i(loc, slot);
  }
  let width = 0,
    height = 0,
    scene,
    last,
    next,
    reset = true,
    lastTime = -1;
  const targets = [];
  function target(withDepth, w = width, h = height) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const color = texture(w, h, false, false, null, !withDepth);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    const depth = withDepth ? texture(w, h, true) : null;
    if (depth)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Stage texture unavailable');
    return { fb, color, depth };
  }
  // The framebuffer budget follows sustained frame times. Short stalls,
  // paused transport and resuming a tab do not change the resolution.
  const ceiling = 2350000,
    floorPixels = 230400;
  let targetW = 0,
    targetH = 0,
    budget = ceiling,
    slow = 0,
    fast = 0,
    staticMode = -1;
  function adjust(dt) {
    if (dt <= 0 || dt > 0.9 || reset) {
      slow = fast = 0;
      return;
    }
    slow = dt > 0.052 ? slow + 1 : max(0, slow - 2);
    fast = dt < 0.023 ? fast + 1 : max(0, fast - 4);
    if (slow >= 10 && width * height > floorPixels * 1.03) {
      budget = max(floorPixels, width * height * (dt > 0.14 ? 0.44 : 0.707));
    } else if (fast >= 180 && budget < ceiling) {
      budget = min(ceiling, budget * 1.35);
    } else return;
    slow = fast = 0;
    resize(targetW, targetH);
  }
  function resize(w, h, fixed = false) {
    if (fixed) budget = ceiling;
    targetW = w;
    targetH = h;
    const down = Math.min(1, Math.sqrt(budget / (w * h)), 3200 / Math.max(w, h));
    const x = max(2, Math.round(w * down)),
      y = max(2, Math.round(h * down));
    if (x === width && y === height) return;
    width = canvas.width = x;
    height = canvas.height = y;
    for (const t of targets) {
      gl.deleteTexture(t.color);
      if (t.depth) gl.deleteTexture(t.depth);
      gl.deleteFramebuffer(t.fb);
    }
    targets.length = 0;
    scene = target(true);
    last = target(false);
    next = target(false);
    targets.push(scene, last, next);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    reset = true;
  }
  const palettes = [
    [
      [1, 0.104, 0.018],
      [0.012, 0.56, 1],
    ],
    [
      [1, 0.026, 0.26],
      [0.013, 0.92, 0.72],
    ],
    [
      [0.97, 0.3, 0.006],
      [0.36, 0.063, 1],
    ],
    [
      [0.99, 0.052, 0.007],
      [0.01, 0.71, 0.99],
    ],
  ];
  function render({
    time,
    beat,
    kick,
    air,
    touch,
    origin,
    offset = 0,
    feedback,
    cast,
    phrase,
    still = false,
    ice = false,
    now = time,
    running = false,
    layout = null,
    layer = null,
    bass = 0,
    brush = [0, 0, 0, 0],
  }) {
    const dt = now - lastTime;
    lastTime = now;
    if (dt < 0 || dt > 0.9) reset = true;
    if (running && !still) adjust(dt);
    const aspect = width / height;
    if (still) {
      time = 0;
      beat = 0;
      kick = 0;
      touch = 0;
      air = 0;
    }
    const section = floor(beat / phrase) + offset;
    const mode = section % 4,
      progress = (beat % phrase) / phrase;
    const key = layout ? 4 + layout.index : mode;
    if (still && staticMode === key && !reset) return mode;
    staticMode = still ? key : -1;
    const cross = floor(section / 4) % 2;
    const flow = sin(progress * Math.PI);
    const blend = max(0, 1 - progress * phrase * 2.7);
    const hit = still ? 0 : Math.exp(-(beat % 1) * 5) * 0.51 + 0.65 * kick;
    const melt = still ? 0 : Math.pow(max(0, (progress - 0.84) / 0.16), 2) + 0.32 * touch;
    let palette = palettes[(mode + (ice ? 1 : 0)) % 4];
    const audio = [beat, hit, air, touch];
    // Wider framing for the step sequence. A push-in follows the arm wave.
    const distance = [
      5.62 - 0.39 * flow,
      4.55 - flow * (cross ? 1.77 : 1.26),
      5.4 + 0.46 * flow,
      4.72 - 1.11 * flow,
    ][mode];
    const focal = 2.69 * min(1, aspect / 0.99);
    const cam = [
      sin(time * 0.68) * 0.22 * (mode === 2 ? 1.8 : 1),
      distance + 0.052 * hit,
      1.58 + max(0, 5.21 - distance) * 0.369,
      focal,
    ];
    const delta = min(2.4, max(0.1, dt * 30));
    const clock = [time, delta, reset || still ? 0 : feedback, mode];
    const footing = new Float32Array(12);
    gl.viewport(0, 0, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    if (layout) {
      palette = assembly.draw(
        layout,
        time,
        audio,
        aspect,
        still ? 0 : origin,
        still ? 0 : bass,
        scene.fb,
        width,
        height,
        layer?.milkLayerScale ?? 1
      );
      clock[3] = 4;
    } else {
      gl.useProgram(people.p);
      gl.bindVertexArray(mesh);
      gl.uniform4fv(people.camera, cam);
      gl.uniform4fv(people.audio, audio);
      gl.uniform1f(people.aspect, aspect);
      gl.uniform1f(people.backlight, mode === 2 ? 1 : 0);
      gl.uniform3fv(people.hot, palette[0]);
      gl.uniform3fv(people.cold, palette[1]);
      use(0, people.grain, grain);
      function drawFigure(side, id) {
        const t = beat - (side ? 0.09 + 0.052 * side : 0);
        const pose = engine.dance(t, mode, hit, air, touch).slice();
        if (blend > 0 && beat >= phrase && !still) {
          const prev = engine.dance(t, (mode + 3) % 4, hit, air, touch);
          const weight = blend * blend * (3 - 2 * blend);
          for (let k = 0; k < pose.length; k++) pose[k] += (prev[k] - pose[k]) * weight;
        }
        const m = model.skeleton(pose, side < 0);
        const dx = side * min(2.61, max(1.65, aspect * 1.41)),
          z = side ? -1.77 : 0;
        const yaw = side ? -0.24 * side : 0;
        gl.uniform4f(people.figure, dx, z, yaw, side);
        gl.uniformMatrix4fv(people.bones, false, m);
        gl.drawElements(gl.TRIANGLES, model.indices.length, gl.UNSIGNED_INT, 0);
        const scale = (cam[3] * 0.5) / (cam[1] + dx * sin(cam[0]) - z * cos(cam[0]));
        footing.set(
          [(dx * cos(cam[0]) + z * sin(cam[0])) * scale, -cam[2] * scale, scale, 1],
          id * 4
        );
      }
      drawFigure(0, 0);
      if (cast === 3 && aspect > 1.16) {
        drawFigure(-1, 1);
        drawFigure(1, 2);
      }
    }
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb);
    const field = layer ? overlay : backdrop;
    gl.useProgram(field.p);
    gl.uniform2f(field.size, width, height);
    gl.uniform4fv(field.clock, clock);
    gl.uniform1i(field.depthEmpty, layout && assembly.depthEmpty() ? 1 : 0);
    gl.uniform1f(field.haze, layout?.cue?.abstract ?? -1);
    gl.uniform4fv(field.audio, audio);
    gl.uniform4f(
      field.play,
      origin,
      touch,
      0.028 * sin(0.74 * time) + 0.021 * sin(time * 1.91) * hit,
      layout ? layout.flight * 0.43 : melt
    );
    if (!layer) {
      gl.uniform3fv(field.hot, palette[0]);
      gl.uniform3fv(field.cold, palette[1]);
      gl.uniform4fv(field.footing, footing);
      use(4, field.grain, grain);
    }
    gl.uniform4fv(field.brush, brush);
    use(0, field.bodies, scene.color);
    use(1, field.depth, scene.depth);
    use(2, field.previous, last.color);
    use(3, field.clouds, clouds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(lens.p);
    gl.uniform1f(lens.layerOpacity, layer ? (layer.milkLayerOpacity ?? 1) : -1);
    use(0, lens.frame, next.color);
    gl.generateMipmap(gl.TEXTURE_2D);
    use(8, lens.bloom, next.color);
    use(1, lens.grain, grain);
    gl.uniform4fv(lens.audio, audio);
    gl.uniform4fv(lens.clock, clock);
    gl.uniform2f(lens.size, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    [next, last] = [last, next];
    reset = false;
    return mode;
  }
  return {
    resize,
    prepare,
    render,
    clear() {
      reset = true;
      lastTime = -1;
      slow = fast = 0;
    },
  };
}
