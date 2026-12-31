// One 60 Hz presentation slot can consume at most one complete pair. The two
// producers use identical live inputs. Neither guesses a future drum hit.
export function makeStageCadence(onCommit = null) {
  let immediate = false;
  const quantum = 1000 / 60;
  let queue = [],
    anchor,
    slot,
    last,
    started,
    frames,
    missed,
    since,
    count,
    rate;

  function reset(lowLatency = false) {
    immediate = lowLatency;
    for (const task of queue) {
      task.stale = true;
      task.present?.(false);
    }
    queue = [];
    anchor = last = since = undefined;
    slot = -1;
    started = false;
    count = frames = missed = rate = 0;
  }
  reset();

  function advance(stamp) {
    anchor ??= stamp;
    const next = Math.floor((stamp - anchor) / quantum + 0.1);
    if (next <= slot) return false;
    // Small drift between a 59.94 Hz display and 60 Hz must not produce a
    // double submission. A long pause consumes slots without a catch-up burst.
    if (started) missed += next - slot - 1;
    slot = next;
    const head = queue[0];
    // Software GL often spends hundreds of milliseconds in a single draw.
    // Wait for just one worker result and issue the pair as soon as it lands.
    // Do not wait an extra refresh or enqueue a second, ageing snapshot.
    if (immediate) {
      if (head && started) missed++;
      return !head;
    }
    if (head?.ready) {
      queue.shift();
      if (head.present?.(true)) commit(head.overlay);
    } else if (head && started) missed++;
    return queue.length < 2;
  }

  function commit(overlay) {
    overlay();
    last = performance.now();
    since ??= last;
    started = true;
    frames++;
    if (last - since >= 1000) {
      rate = (count * 1000) / (last - since);
      since = last;
      count = 0;
    }
    count++;
    onCommit?.();
  }

  function submit(job, overlay) {
    // Without worker support the producer has already drawn the Milk layer.
    if (!job) return commit(overlay);
    const task = { overlay };
    queue.push(task);
    job.then((present) => {
      if (task.stale) present?.(false);
      else if (immediate) {
        queue.shift();
        if (present?.(true)) commit(overlay);
      } else {
        task.present = present;
        task.ready = true;
      }
    });
  }
  return {
    reset,
    advance,
    submit,
    stats: () => ({ frames, missed, rate, last, slot, pending: queue.length }),
  };
}
