import { Effect } from "effect";

// How far a track has got, from being asked for to sounding, as marks on the page's own
// timeline. They cost next to nothing, and a benchmark reads them back with
// performance.getEntriesByType("mark") to time each step (browser/latency.spec.ts).

/** A step a track passes on its way to the speakers. */
type Milestone =
  | "library asked"
  | "library fetched"
  | "load started"
  | "decode started"
  | "decoded"
  | "ready"
  | "extended"
  | "analysed"
  | "play asked"
  | "sounding"
  // The deck reached the track's end, as the platter said.
  | "ended"
  // The track queued after it took the deck on the sample the last one ended on.
  | "turned"
  // The deck had nothing to play: its count of starved blocks so far, in `detail`.
  | "underran";

/** The mark's name on the page's timeline. */
const markName = (milestone: Milestone) => `mleko:${milestone}`;

/** Marks that a track reached `milestone`, with whatever helps read the timing. */
export const reached = (milestone: Milestone, detail: Record<string, string | number> = {}) =>
  Effect.sync(() => {
    performance.mark(markName(milestone), { detail });
  });
