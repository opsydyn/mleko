// Take an opt-in sample in the actual player. Fence polls never block the
// render thread. A successful fence proves GL work finished, not scanout.
export function makeStageAudit(canvases, duration = 30, warmup = 5) {
  const started = performance.now() + warmup * 1000;
  const end = started + duration * 1000;
  const [background] = canvases;
  const initialRenderer = background.dataset.renderer;
  const contexts = canvases
    .filter((c) => c !== background || c.id === 'milkGPU')
    .map((c) => c.getContext('webgl2'));
  const devices = contexts.map((gl) => {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return (ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || 'unknown';
  });
  const software =
    /swiftshader|llvmpipe|softpipe|software|basic render|warp|lavapipe|virtualbox|svga3d/i;
  const accelerated = devices.every(
    (name) =>
      !software.test(name) &&
      /NVIDIA|AMD|Radeon|Intel|Apple|Adreno|Mali|GeForce|PowerVR|Qualcomm/i.test(name)
  );
  const pending = [],
    samples = [],
    problems = new Set();
  let lastFrame,
    firstSlot,
    lastSlot,
    result,
    completed = 0,
    carried = 0;
  function poll(now) {
    while (pending.length) {
      const row = pending[0];
      const ready = row.fences.every((sync, i) => {
        if (!sync) return true;
        const gl = contexts[i];
        const state = gl.clientWaitSync(sync, 0, 0);
        if (state === gl.WAIT_FAILED) problems.add('Fence failed');
        return state !== gl.TIMEOUT_EXPIRED;
      });
      if (!ready && now < end + 2000) return;
      if (!ready) problems.add('Fence timeout');
      row.sample[3] = ready ? now - started : null;
      if (ready && now >= started && now < end) {
        completed++;
        if (row.sample[0] < 0) carried++;
      }
      pending.shift();
      dispose(row);
    }
  }
  function dispose(row) {
    row.fences.forEach((s, i) => {
      if (s) contexts[i].deleteSync(s);
    });
  }
  function cancel() {
    pending.splice(0).forEach(dispose);
  }
  function update(stats, scoreTime, playhead, period) {
    if (result) return result;
    const now = performance.now();
    poll(now);
    const changed = lastFrame !== undefined && lastFrame !== stats.frames;
    lastFrame = stats.frames;
    if (document.hidden) problems.add('Hidden tab');
    if (now < started - 250) return;
    if (now < end) {
      if (now >= started) {
        firstSlot ??= stats.slot;
        lastSlot = stats.slot;
      }
      if (!changed) return;
      if (
        canvases.some((c) => c.width !== 1920 || c.height !== 1080 || c.hidden) ||
        contexts.some((g) => g.drawingBufferWidth !== 1920 || g.drawingBufferHeight !== 1080)
      )
        problems.add('Full HD unavailable');
      if (background.dataset.renderer !== initialRenderer)
        problems.add('Renderer changed during measurement');
      if (samples.length && samples.at(-1)[2] === scoreTime)
        problems.add('Repeated playhead position');
      if (background.dataset.feedback !== '771x434') problems.add('Feedback resized');
      if (contexts.some((g) => g.isContextLost())) problems.add('Context lost');
      const lag = (((playhead - scoreTime + period * 1.5) % period) - period / 2) * 1000;
      const sample = [now - started, stats.slot, scoreTime, null, lag, background.dataset.section];
      if (now >= started) samples.push(sample);
      if (pending.length >= 12) {
        problems.add('GPU queue overflow');
        return;
      }
      const fences = contexts.map((gl) => {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) problems.add('No GPU fence');
        gl.flush();
        return sync;
      });
      pending.push({ sample, fences });
      return;
    }
    if (pending.length) return;
    const gaps = samples
      .slice(1)
      .map((s, i) => s[0] - samples[i][0])
      .sort((a, b) => a - b);
    const worst = gaps.at(-1) ?? null;
    const missed = Math.max(
      0,
      duration * 60 - samples.length,
      (lastSlot ?? 0) - (firstSlot ?? 0) + 1 - samples.length
    );
    // A continuous pipeline can retire a frame issued just before the
    // window. Record that separately and drain the final fences as well.
    const fenceWaits = samples.filter((s) => s[3] !== null).map((s) => s[3] - s[0]);
    const maxFenceMs = fenceWaits.reduce((a, b) => Math.max(a, b), 0);
    const lags = samples.map((s) => s[4]).sort((a, b) => a - b);
    const p95 = (values) => values[Math.max(0, Math.ceil(values.length * 0.95) - 1)] ?? null;
    const target = 60 * duration;
    result = {
      renderer: background.dataset.renderer,
      workers: Number(background.dataset.workers),
      devices,
      accelerated,
      duration,
      warmup,
      target,
      pairedFrames: samples.length,
      pairedFps: samples.length / duration,
      completedInWindow: completed,
      carried,
      maxFenceMs,
      missed,
      worstGapMs: worst,
      p95GapMs: p95(gaps),
      p95AudioLagMs: p95(lags),
      problems: [...problems],
      passed:
        accelerated &&
        !problems.size &&
        missed === 0 &&
        completed >= target &&
        worst !== null &&
        worst < 25 &&
        maxFenceMs <= 50 &&
        p95(lags) <= 50,
      columns: ['submittedMs', 'slot', 'scoreSeconds', 'fenceObservedMs', 'audioLagMs', 'section'],
      samples,
    };
    return result;
  }
  return { update, cancel, remaining: () => Math.ceil((end - performance.now()) / 1000) };
}
