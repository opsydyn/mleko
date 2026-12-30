// Workers own separate Blood heaps. A transferable buffer carries the two
// cropped textures out and the finished RGBA band back. No shared-memory
// headers or network access are required by the downloadable instrument.
function milkBandWorker() {
  self.onmessage = ({ data }) => {
    const { blood, program, w, h, ow, oh, start, stop, first, bytes } = data;
    const wasm = new WebAssembly.Instance(blood).exports;
    wasm.__wasm_call_ctors?.();
    const scale = makeMilkScale(wasm.memory, w, h, ow, oh, start, stop);
    const length = ow * (stop - start) * 4;
    const reserve = (n) => {
      const ptr = wasm.blood_alloc(Math.max(16, n), 16) >>> 0;
      if (!ptr) throw Error('Cannot allocate a Milk band');
      return ptr;
    };
    const regs = reserve(2048 * 4);
    const curve = reserve(65536);
    const fields = reserve(length * program.planes);
    const main = reserve(length);
    const blur = reserve(length);
    const temp = reserve(scale.scratch);
    const out = reserve(Math.max(length, bytes));
    const offset = (scale.first - first) * 4 * w;
    const needed = scale.rows * 4 * w;
    if (offset < 0 || offset + needed > bytes) throw Error('Invalid band crop');
    if (program.gamma && !wasm.mleko_shader_gamma(program.gamma, curve, 65536))
      throw Error('Invalid display curve');
    const render = new WebAssembly.Instance(program.module, {
      m: { m: wasm.memory, f: wasm.mleko_shader_math },
    }).exports.r;
    const values = new Float32Array(wasm.memory.buffer, regs + 16, 2044);
    const input = new Uint8Array(wasm.memory.buffer, out, needed);
    const pixels = new Uint8Array(wasm.memory.buffer, out, length);
    let dirty = true;
    self.onmessage = ({ data: { buffer, uniforms } }) => {
      values.set(uniforms);
      if (program.main) {
        input.set(new Uint8Array(buffer, offset, needed));
        scale.run(out, main, temp);
      }
      if (program.blur) {
        input.set(new Uint8Array(buffer, bytes + offset, needed));
        scale.run(out, blur, temp);
      }
      render(ow, oh, regs, main, blur, out, curve, fields, dirty, start, stop - start);
      dirty = false;
      new Uint8Array(buffer, 0, length).set(pixels);
      self.postMessage(buffer, [buffer]);
    };
  };
}

function makeMilkBands(shader, w, h, ow, oh, count) {
  const blob = new Blob([makeMilkScale.toString(), '\n(', milkBandWorker.toString(), ')();'], {
    type: 'text/javascript',
  });
  const url = URL.createObjectURL(blob);
  const bands = [];
  let stopped = false;
  function close(error) {
    if (stopped) return;
    stopped = true;
    for (const { worker, queue } of bands) {
      worker.terminate();
      for (const task of queue.splice(0)) task.reject(error);
    }
  }
  try {
    for (let i = 0; i < count; i++) {
      const start = Math.floor((oh * i) / count);
      const stop = Math.floor((oh * (i + 1)) / count);
      // Include a guard texel at each end for bilinear taps and fixed-point ties.
      const first = Math.max(0, Math.floor(((start + 0.5) * h) / oh - 0.5) - 1);
      const last = Math.min(h, Math.floor(((stop - 0.5) * h) / oh - 0.5) + 3);
      const bytes = 4 * w * (last - first);
      const worker = new Worker(url);
      const queue = [],
        free = [];
      const band = { worker, queue, free, start, rows: stop - start, begin: first * w * 4, bytes };
      bands.push(band);
      worker.onmessage = ({ data }) => queue.shift()?.resolve(data);
      worker.onerror = (e) => {
        e.preventDefault();
        close(Error(e.message));
      };
      worker.onmessageerror = () => close(Error('Cannot receive Wasm band'));
      worker.postMessage({
        blood: engine.module,
        program: shader.program,
        w,
        h,
        ow,
        oh,
        start,
        stop,
        first,
        bytes,
      });
    }
  } catch (e) {
    close(e);
    throw e;
  } finally {
    URL.revokeObjectURL(url);
  }
  async function draw(vars, image, soft, ctx, current, commit, pace) {
    if (stopped) throw Error('Milk workers unavailable');
    const uniforms = shader.inputs(vars, w, h);
    const results = await Promise.all(
      bands.map(
        (band) =>
          new Promise((resolve, reject) => {
            const { begin, bytes, rows, free, worker, queue } = band;
            const buffer = free.pop() || new ArrayBuffer(Math.max(2 * bytes, ow * rows * 4));
            const data = new Uint8Array(buffer);
            if (shader.program.main) data.set(image.subarray(begin, begin + bytes));
            if (shader.program.blur) data.set(soft.subarray(begin, begin + bytes), bytes);
            queue.push({ resolve, reject });
            worker.postMessage({ uniforms, buffer }, [buffer]);
          })
      )
    );
    // Commit a complete frame in one task. Never mix stripes from two seeks.
    function present(display = true) {
      const publish = display && current();
      bands.forEach(({ start, rows, free }, i) => {
        const buffer = results[i];
        if (publish) {
          const pixels = new Uint8ClampedArray(buffer, 0, ow * rows * 4);
          ctx.putImageData(new ImageData(pixels, ow, rows), 0, start);
        }
        free.push(buffer);
      });
      if (publish) commit();
      return publish;
    }
    if (pace && current()) return present;
    present();
  }
  return { draw, close };
}
