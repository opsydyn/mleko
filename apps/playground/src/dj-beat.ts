// Which beat of its bar a deck is in: what the desk's beat lamps show, one row for each
// deck, so that two decks in step light the same lamp at the same time.

/** Beats in a bar, as the desk counts them. */
export const barBeats = 4;

// How many of `beats`, in order, are at or before `at`.
function passed(beats: ReadonlyArray<number>, at: number) {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (beats[middle]! <= at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * The beat of its bar that `at` falls in, counted from 0. `beats` is where each beat of the
 * track falls, in order, and `at` the playhead, both from 0 to 1. `downbeat` is which of
 * `beats` opens a bar. Null before the first beat, and where no beat was found.
 */
export function barBeat(beats: ReadonlyArray<number>, at: number, downbeat = 0) {
  const count = passed(beats, at);
  if (count === 0) return null;
  const from = count - 1 - downbeat;
  return ((from % barBeats) + barBeats) % barBeats;
}
