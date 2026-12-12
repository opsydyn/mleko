const period = 1000 / 60;

/** Follow nominal 60 Hz refreshes and keep the 60 Hz phase on faster displays. */
export function createFramePacing() {
  let previous: number | undefined;
  let deadline: number | undefined;
  return {
    reset() {
      previous = deadline = undefined;
    },
    due(now: number) {
      // The browser's rounded 16.666 ms callbacks slowly outrun a fixed 1000/60 deadline.
      const native = previous !== undefined && Math.abs(now - previous - period) < 1;
      previous = now;
      if (!native && deadline !== undefined && now < deadline - 1) return false;
      deadline =
        native || deadline === undefined || now >= deadline + period - 1
          ? now + period
          : deadline + period;
      return true;
    },
  };
}
