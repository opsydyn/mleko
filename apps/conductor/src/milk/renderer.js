// The feedback canvas carries only the warped history and the current geometry.
// The composite image is presentation-only, so sky colour never leaks into trails.
function makeMilkStage(canvas, display, fallback) {
  const buffer = document.createElement('canvas');
  const g = buffer.getContext('2d', { alpha: false, willReadFrequently: true });
  const result = canvas.getContext('2d', { alpha: false });
  const left = new Float32Array(512),
    right = new Float32Array(512);
  let vm, preset, width, height, count, lastTime, lastTrack, lastStill, previous;
  let bands,
    epoch = 0;
  let wide, gl, pipeline, textures, activeShader, canvasSize;
  // A restored context invalidates every texture, program and uniform
  // location. Recreate them lazily on the user's next GPU selection.
  display?.addEventListener('webglcontextrestored', () => {
    gl = pipeline = textures = activeShader = canvasSize = null;
  });
  let paint, feedback, clock, signals, graph;
  const storage = [];
  const pending = new Set();
  const clamp = (n) => Math.min(1, Math.max(0, n));

  // Shader strings only come from the validated scalar register program.
  // Never send the text of an imported file to a graphics driver.
  function accelerate(shader) {
    if (!gl) {
      gl = display.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        powerPreference: 'high-performance',
      });
      if (!gl) throw Error('WebGL 2 unavailable');
      storage.length = 0;
      textures = [0, 1, 2, 3].map((i) => {
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
          gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
        for (const kind of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
          gl.texParameteri(gl.TEXTURE_2D, kind, gl.LINEAR);
        return texture;
      });
    }
    if (gl.isContextLost()) throw Error('GPU context lost');
    if (activeShader === shader) return;
    if (pipeline) gl.deleteProgram(pipeline);
    activeShader = null;
    pipeline = gl.createProgram();
    function attach(type, code) {
      const part = gl.createShader(type);
      gl.shaderSource(part, '#version 300 es\nprecision highp float;\n' + code);
      gl.compileShader(part);
      gl.attachShader(pipeline, part);
      gl.deleteShader(part);
      if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part));
    }
    attach(
      gl.VERTEX_SHADER,
      `
      void main() {
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(p*2.-1.,0.,1.);
      }`
    );
    attach(
      gl.FRAGMENT_SHADER,
      shader.glsl +
        `
      uniform highp vec2 canvasSize;
      out vec4 result;
      void main(){
        // Match the Wasm pixel centres exactly, including half-texel ties.
        vec2 coord=vec2(gl_FragCoord.x, canvasSize.y-gl_FragCoord.y)/canvasSize;
        result=vec4(milkShader(coord,coord),1.);
      }`
    );
    gl.linkProgram(pipeline);
    if (!gl.getProgramParameter(pipeline, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(pipeline));
    gl.useProgram(pipeline);
    canvasSize = gl.getUniformLocation(pipeline, 'canvasSize');
    activeShader = shader;
  }
  function graphDisplay(vars, sources) {
    gl.useProgram(pipeline);
    gl.viewport(0, 0, display.width, display.height);
    gl.uniform2f(canvasSize, display.width, display.height);
    for (let i = 0; i < sources.length; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, sources[i]);
    }
    activeShader.bind(gl, pipeline, vars, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function gpu(vars, main, soft) {
    gl.useProgram(pipeline);
    gl.viewport(0, 0, display.width, display.height);
    gl.uniform2f(canvasSize, display.width, display.height);
    for (let i = 0; i <= activeShader.levels; i++) {
      const pixels = i === 0 ? main : soft.subarray((i - 1) * main.length, i * main.length);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, textures[i]);
      // Reuse allocated texture storage across frames of the same size.
      if (storage[i]?.width === width && storage[i]?.height === height) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      } else {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          width,
          height,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels
        );
        storage[i] = { width, height };
      }
    }
    activeShader.bind(gl, pipeline, vars, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function classic(v, data) {
    if (v.echo_alpha > 0) {
      g.save();
      const zoom = Math.max(0.01, Math.min(16, v.echo_zoom));
      g.globalAlpha = clamp(v.echo_alpha);
      g.translate(width / 2, height / 2);
      g.scale(v.echo_orient & 1 ? -zoom : zoom, v.echo_orient & 2 ? -zoom : zoom);
      g.drawImage(buffer, -width / 2, -height / 2);
      g.restore();
      data = g.getImageData(0, 0, width, height).data;
    }
    for (let i = 0; i < data.length; i += 4) {
      for (let c = i; c < i + 3; c++) {
        let v0 = clamp((data[c] * v.gamma) / 255);
        if (v.brighten) v0 = Math.sqrt(v0);
        if (v.darken) v0 *= v0;
        if (v.solarize) v0 = 4 * v0 * (1 - v0);
        if (v.invert) v0 = 1 - v0;
        data[c] = 255 * v0;
      }
    }
    return data;
  }

  function cancelClock() {
    clock?.stop();
    clock = null;
    canvas.dataset.clock = 'off';
  }
  function release() {
    epoch++;
    cancelClock();
    graph?.close();
    graph = null;
    feedback?.close();
    feedback = null;
    bands?.close();
    bands = null;
  }
  function clear(loop = false) {
    // At a natural wrap the final few outstanding frames are still due.
    // Seeks, edits, track changes and motion toggles invalidate them.
    if (!loop) {
      epoch++;
      pending.clear();
      cancelClock();
    }
    previous = null;
    count = 0;
    lastTime = -1;
  }
  function setup(patch, fast, offline = false, fixed = false, resident = false) {
    release();
    vm = patch.milkRuntime;
    preset = patch.milk;
    if (fast && vm.comp) accelerate(vm.comp);
    const visible = fast ? display : canvas;
    const vw = fixed ? 1920 : visible.clientWidth;
    const vh = fixed ? 1080 : visible.clientHeight;
    const area = Math.max(1, vw * vh);
    wide = !fast && !offline && !vm.warp && vw >= 4 && vm.comp?.wide;
    // The offline exporter uses the original scalar reference. Live scalar
    // draws leave time for audio. SIMD uses the WebGL feedback budget.
    const limit = offline
      ? Math.min(vm.limit, vm.comp?.maxPixels ?? Infinity)
      : Math.min(
          vm.limit,
          vm.comp && !fast && !wide
            ? Math.min(vm.comp.maxPixels, 52000, 9000000 / Math.max(1, vm.comp.instructions))
            : 335000,
          vm.warp ? 6000000 / Math.max(1, vm.warp.instructions) : Infinity
        );
    const ratio = Math.min(1, Math.sqrt(limit / area));
    width = buffer.width = Math.max(1, Math.floor(vw * ratio));
    height = buffer.height = Math.max(1, Math.floor(vh * ratio));
    paint = makeMilkPaint(g, width, height, preset);
    if (width < 4) wide = null;
    if (fast) {
      const d = fixed ? 1 : Math.min(devicePixelRatio || 1, Math.sqrt(2100000 / area));
      display.width = Math.max(1, Math.floor(d * vw));
      display.height = Math.max(1, Math.floor(d * vh));
    }
    // WebGL keeps feedback smaller than its final shader viewport. Do
    // the same for direct bilinear samplers, preserving texsize uniforms.
    const d =
      wide && vm.comp.scalable
        ? Math.min(Math.max(1, devicePixelRatio || 1), Math.sqrt(2073600 / area))
        : 0;
    canvas.width = Math.max(width, Math.floor(d * vw));
    canvas.height = Math.max(height, Math.floor(d * vh));
    visible.dataset.workers = '0';
    delete visible.dataset.graphFallback;
    delete visible.dataset.inkGroups;
    if (fast && resident && !offline && vm.comp && !vm.warp) {
      graph = makeMilkGraph(
        gl,
        width,
        height,
        vm.comp.levels,
        preset,
        makeMilkWarpGL,
        makeMilkPaint
      );
    }
    if (
      wide &&
      vm.comp.parallel &&
      canvas.width >= 2 * width &&
      canvas.width % 4 === 0 &&
      canvas.width * canvas.height >= 1350000 &&
      canvas.height >= 32 &&
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined'
    ) {
      try {
        const threads = Math.min(6, Math.max(2, (navigator.hardwareConcurrency || 4) - 1));
        bands = makeMilkBands(
          vm.comp.parallel,
          width,
          height,
          canvas.width,
          canvas.height,
          threads
        );
        visible.dataset.workers = String(threads);
      } catch (e) {
        console.warn('Using single-threaded Wasm', e);
      }
    }
    // Hardware display can also overlap the sequential Blood feedback worker
    // with 3D rendering. Only the final composite runs in the GPU context.
    const gpuWorker =
      !graph &&
      fixed &&
      fast &&
      !vm.warp &&
      vm.comp.levels <= 1 &&
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined';
    if (bands || gpuWorker) {
      try {
        feedback = makeMilkFeedback(preset, width, height, vm.comp.levels);
        if (gpuWorker) visible.dataset.workers = '1';
      } catch (e) {
        bands?.close();
        bands = null;
        visible.dataset.workers = '0';
        console.warn('Using single-threaded Wasm', e);
      }
    }
    visible.dataset.feedback = width + 'x' + height;
    visible.dataset.frame = '0';
    delete visible.dataset.section;
    delete visible.dataset.flight;
    visible.dataset.kernel = graph ? 'graph' : fast ? 'webgl2' : wide ? 'simd' : 'scalar';
    clear();
  }
  // One producer advances the score sequentially. The independent bands can
  // finish later. The clock gets a commit function for a complete image only.
  function draw(time, track, duration, still, fast, pace = false, music = null) {
    signals = music;
    // A conducted score uses live controls at the playhead. Allow feedback
    // for the next observed frame to overlap the current display bands.
    // The feedback worker and each strip are FIFO, so commits stay ordered.
    // Never queue a third image or extrapolate future musical input.
    if (pace && vm.controls && bands && feedback && track) {
      if (pending.size >= 2 && track === lastTrack && time >= lastTime) return;
      const job = render(time, track, duration, still, fast, null);
      canvas.dataset.clock = 'audio';
      if (job) {
        pending.add(job);
        job.finally(() => pending.delete(job));
      }
      return job;
    }
    if (pace && bands && feedback && track && duration > 0) {
      if (!clock || lastTrack !== track || lastStill !== still) {
        clear();
        const version = epoch;
        lastTrack = track;
        lastStill = still;
        clock = startMilkClock(
          canvas,
          duration,
          () => actx.currentTime - origin,
          (t, tick) => render(t, track, duration, false, false, tick),
          () => version === epoch && playing && !document.hidden && !still
        );
      } else clock.resume();
      return;
    }
    // A pause leaves the last displayed image intact. Explicit seeks always
    // clear the clock first, so they still produce a fresh, exact frame.
    if (clock && !playing && !still && track === lastTrack && clock.hold()) return;
    if (clock) clear();
    return render(time, track, duration, still, fast, null);
  }
  function pair(time, track, duration, fast, music) {
    signals = music;
    return render(time, track, duration, false, fast, null, true);
  }
  function render(time, track, duration, still, fast, tick, defer = false) {
    const paced = tick !== null;
    if (lastTrack !== track || lastStill !== still) clear();
    else if (time < lastTime) clear(paced || defer);
    if (!paced && !defer && previous && (still || (time === lastTime && !signals?.modulation)))
      return;
    const reset = lastTime < 0;
    const dt = reset || paced ? 1 / 60 : Math.min(0.25, Math.max(0.001, time - lastTime));
    if (reset && !feedback) {
      vm.reset(width, height);
      graph?.reset();
    }
    lastTrack = track;
    lastTime = time;
    lastStill = still;
    left.fill(0);
    right.fill(0);
    if (track) {
      const start = Math.max(
        0,
        Math.min(track.length - 1, Math.floor(time * track.sampleRate) - 511)
      );
      track.copyFromChannel(left, 0, start);
      if (track.numberOfChannels > 1) track.copyFromChannel(right, 1, start);
      else right.set(left);
    }
    const controls = vm.controls?.(time, signals);
    const drive = controls?.values;
    const index = count++;
    previous = true;
    const visible = fast ? display : canvas;
    if (defer) visible.dataset.clock = 'paired';
    const version = epoch,
      current = () => version === epoch;
    function mark() {
      visible.dataset.renderer = graph ? 'graph' : fast ? 'gpu' : 'wasm';
      if (controls) {
        visible.dataset.section = controls.kind;
        visible.dataset.flight = String(controls.music.flight);
      }
      visible.dataset.frame = String(index + 1);
    }
    function recover(error) {
      if (!current()) return;
      console.warn('Resuming single-threaded Wasm', error);
      release();
      visible.dataset.workers = '0';
      clear();
      render(time, track, duration, still, fast, null);
    }
    if (feedback) {
      const job = feedback.step({ time, duration, index, dt, reset, left, right, drive });
      return job
        .then(({ vars, main, soft, recycle }) => {
          if (!current()) {
            recycle();
            return;
          }
          if (fast) {
            function present(publish = true) {
              try {
                if (!publish || !current() || gl.isContextLost()) return false;
                gpu(vars, main, soft);
                mark();
                return true;
              } finally {
                recycle();
              }
            }
            if (defer) return present;
            present();
            return;
          }
          const output = bands.draw(vars, main, soft, result, current, mark, paced || defer);
          recycle();
          return output;
        })
        .catch(recover);
    }
    const audio = vm.audio(left, right, dt);
    const input = {
      ...audio,
      drive,
      time,
      progress: time / duration,
      frame: index,
      fps: 1 / dt,
    };
    let frame;
    if (graph) {
      const prepared = vm.evaluate(input);
      const reason = graph.unsupported(prepared);
      if (!reason) {
        const sources = graph.run(prepared, audio);
        graphDisplay(prepared.vars, sources);
        vm.saveMesh(prepared);
        visible.dataset.inkGroups = String(graph.groups());
        mark();
        return;
      }
      // Preserve current register state and the previous mesh. Replaying
      // the frame here would advance q registers and the random stream twice.
      graph.handoff(vm);
      graph.close();
      graph = null;
      visible.dataset.graphFallback = reason;
      fallback?.(reason);
      visible.dataset.kernel = 'webgl2';
      delete visible.dataset.inkGroups;
      frame = vm.rasterize(prepared);
    } else frame = vm.step(input);
    const rgba = paint(frame, audio);
    const { main, soft } = vm.capture(rgba);
    if (fast) gpu(frame.vars, main, soft);
    else {
      const out = wide
        ? wide(frame.vars, width, height, main, soft, canvas.width, canvas.height)
        : vm.comp
          ? vm.comp.renderDisplay(frame.vars, width, height, main, soft)
          : classic(frame.vars, rgba);
      present(out);
    }
    mark();
  }
  function present(out) {
    result.putImageData(
      new ImageData(
        new Uint8ClampedArray(out.buffer, out.byteOffset, out.byteLength),
        canvas.width,
        canvas.height
      ),
      0,
      0
    );
  }
  return { setup, draw, pair, clear, release };
}
