// Render the decoded song a few ticks ahead. Keep its recursive feedback
// sequential while the display workers shade independent strips in parallel.
function startMilkClock(canvas, duration, audioTime, produce, active) {
  const interval = 1000 / 60,
    depth = 5,
    maxLag = 12 * interval;
  const queue = [];
  let tick = 0,
    dropped = 0,
    timer,
    raf,
    stopped = false,
    last = -Infinity;
  let outstanding = 0,
    held = false,
    primed = false;
  let start = performance.now() + depth * interval;
  let source = audioTime() + depth / 60;
  const deadline = (n) => start + n * interval;
  canvas.dataset.clock = '60';
  canvas.dataset.dropped = '0';

  function discard(job) {
    job.obsolete = true;
    job.present?.(false);
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    while (queue.length) discard(queue.shift());
  }
  function hold() {
    if (!primed) return false;
    held = true;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    return true;
  }
  function resume() {
    if (!held || stopped) return;
    held = false;
    last = -Infinity;
    start = performance.now() + interval - (tick / 60) * 1000;
    // The transport restarts at a position inside the current loop. Keep
    // pending images, and move the time origin by whole loops only.
    source += Math.round((audioTime() - source - tick / 60) / duration) * duration;
    raf = requestAnimationFrame(refresh);
    schedule();
  }
  function fill() {
    // Limit unfinished work as well as ready frames. Discarding an expired
    // image doesn't release its worker until its transfer has completed.
    while (queue.length < depth && outstanding < depth) {
      const n = tick + queue.length;
      const job = { n, obsolete: false };
      queue.push(job);
      outstanding++;
      // The audio clock advances in blocks. Keep normal simulation steps
      // exactly 1/60 s and correct significant hardware clock drift.
      const expected = audioTime() + (deadline(n) - performance.now()) / 1000;
      const error = expected - (source + n / 60);
      // A late audio callback must not look like a backwards seek. Slew
      // small offsets rather than jumping across a feedback reset boundary.
      if (Math.abs(error) > 0.006) {
        source += Math.max(-0.0005, Math.min(0.0005, error));
      }
      const seconds = Math.max(0, source + n / 60) % duration;
      Promise.resolve(produce(seconds, n)).then((present) => {
        outstanding--;
        if (job.obsolete || stopped) present?.(false);
        else job.present = present;
      });
    }
  }
  function schedule() {
    // Use the display pulse when it is on time. If the browser skips a
    // callback, an independent deadline still services the ready queue.
    const wait = Math.max(deadline(tick) + 4, last + 11) - performance.now();
    timer = setTimeout(pump, Math.max(1, Math.round(wait)));
  }
  function refresh(stamp) {
    if (stopped || held) return;
    raf = requestAnimationFrame(refresh);
    if (!active()) return;
    const phase = stamp - deadline(tick);
    if (phase < -2 || performance.now() - last < 9) return;
    if (Math.abs(phase) < 2) start += phase * 0.05;
    clearTimeout(timer);
    pump();
  }
  function pump() {
    if (stopped || held) return;
    if (!active()) {
      timer = setTimeout(pump, 100);
      return;
    }
    const at = performance.now();
    if (!primed) {
      // Compilation and the first static-field pass can be longer than a
      // refresh. Start the clock only once a complete image is available.
      if (!queue[depth - 1]?.present) {
        schedule();
        return;
      }
      primed = true;
      // The first frames can take longer than the lookahead to compile.
      // Anchor future production to the audio clock as playback starts.
      source = Math.max(source, audioTime());
      start = at;
    }
    // Keep the five-frame memory bound independent of the recovery window.
    // For short stalls present in order, at most one frame per pump. A late
    // audio callback can lag the last image already rendered by the worker.
    if (at - deadline(tick) > maxLag) {
      // A suspended tab or an overloaded host should resume at the audio
      // playhead instead of racing through a batch of stale images.
      const skip = Math.floor((at - deadline(tick)) / interval);
      // Discarding queued output does not undo its feedback. The next
      // audio position must follow the last one produced, even if the
      // browser also suspended its audio graph during this interruption.
      const afterQueue = source + (tick + queue.length) / 60;
      source = Math.max(afterQueue, audioTime()) - (tick + skip) / 60;
      for (let j = 0; j < skip && queue.length; j++) discard(queue.shift());
      tick += skip;
      dropped += skip;
      canvas.dataset.dropped = String(dropped);
    }
    const head = queue[0];
    if (head?.present) {
      queue.shift();
      canvas.dataset.tick = String(head.n);
      head.present();
      last = at;
      tick++;
    }
    fill();
    schedule();
  }
  fill();
  raf = requestAnimationFrame(refresh);
  schedule();
  return { stop, hold, resume };
}
