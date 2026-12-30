// Warp history has a strict dependency on the previous frame. Keep it in one
// worker, separate from the independent display bands and the presentation clock.
function milkFeedbackWorker() {
  self.onmessage = ({ data: { blood, preset, width, height, levels, catalogue } }) => {
    const wasm = new WebAssembly.Instance(blood).exports;
    wasm.__wasm_call_ctors?.();
    const regions = [];
    function reserve(Type, size) {
      const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16) >>> 0;
      if (!ptr) throw Error('Cannot reserve feedback region');
      const region = { ptr, size, Type };
      regions.push(region);
      return region;
    }
    const compile = createMilkRuntime(wasm, reserve, catalogue, levels);
    // Construct views after the last allocation so memory growth cannot
    // detach an earlier buffer.
    for (const r of regions) r.view = new r.Type(wasm.memory.buffer, r.ptr, r.size);
    const vm = compile(preset);
    const paint = makeMilkPaint(
      new OffscreenCanvas(width, height).getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      }),
      width,
      height,
      preset
    );
    const n = width * height * 4;
    self.onmessage = ({
      data: { time, duration, index, dt, reset, left, right, drive, buffer },
    }) => {
      if (reset) vm.reset(width, height);
      const audio = vm.audio(left, right, dt);
      const frame = vm.step({
        ...audio,
        drive,
        time,
        progress: time / duration,
        frame: index,
        fps: 1 / dt,
      });
      const { main, soft } = vm.capture(paint(frame, audio));
      const transfer = new Uint8Array(buffer);
      transfer.set(main);
      if (levels) transfer.set(soft, n);
      self.postMessage({ buffer, vars: frame.vars }, [buffer]);
    };
  };
}

function makeMilkFeedback(preset, width, height, levels) {
  const blob = new Blob(
    [
      createMilkEquations.toString(),
      '\n',
      createMilkRuntime.toString(),
      '\n',
      makeMilkPaint.toString(),
      '\n(',
      milkFeedbackWorker.toString(),
      ')();',
    ],
    { type: 'text/javascript' }
  );
  const url = URL.createObjectURL(blob);
  const queue = [],
    free = [],
    n = width * height * 4;
  let worker, failure;
  function close(error = Error('Feedback stopped')) {
    if (failure) return;
    failure = error;
    worker?.terminate();
    URL.revokeObjectURL(url);
    for (const task of queue.splice(0)) task.reject(error);
  }
  try {
    worker = new Worker(url);
    worker.onerror = (e) => {
      e.preventDefault();
      close(Error(e.message || 'Feedback unavailable'));
    };
    worker.onmessageerror = () => close(Error('Cannot receive feedback'));
    worker.onmessage = ({ data: { buffer, vars } }) => {
      queue.shift()?.resolve({
        vars,
        main: new Uint8Array(buffer, 0, n),
        soft: new Uint8Array(buffer, n, n),
        recycle: () => free.push(buffer),
      });
    };
    worker.postMessage({
      blood: engine.module,
      preset,
      width,
      height,
      levels,
      catalogue: milkCore.catalogue,
    });
  } catch (e) {
    close(e);
    throw e;
  }
  function step(input) {
    return new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      const buffer = free.pop() || new ArrayBuffer(2 * n);
      queue.push({ resolve, reject });
      worker.postMessage({ ...input, buffer }, [buffer]);
    });
  }
  return { step, close };
}
