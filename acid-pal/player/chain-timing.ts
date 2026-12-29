// Read on the control thread only. A missing or reset counter cannot prove
// a clean pass, and a late UI message is not itself an audio dropout.
type Stats = { underrunEvents?: number; underrunDuration?: number }

export function observePlayback(initial: Stats | undefined, start: number) {
  const events = initial?.underrunEvents ?? null
  const duration = initial?.underrunDuration ?? null
  let previousEvents = events
  let previousDuration = duration
  let previousTime = start
  let longest = 0
  let firstObserved: number | null = null
  let lastObserved: number | null = null
  function read(stats: Stats | undefined, now: number) {
    const count = stats?.underrunEvents ?? null
    const seconds = stats?.underrunDuration ?? null
    longest = Math.max(longest, now - previousTime)
    previousTime = now
    if (previousEvents === null || count === null || count < previousEvents) {
      previousEvents = null
    } else {
      if (count > previousEvents) {
        firstObserved ??= now - start
        lastObserved = now - start
      }
      previousEvents = count
    }
    previousDuration =
      previousDuration === null || seconds === null || seconds < previousDuration ? null : seconds
    return events === null || previousEvents === null ? null : previousEvents - events
  }
  return {
    read,
    summary: () => ({
      underruns_before_start: events,
      underrun_seconds:
        duration === null || previousDuration === null ? null : previousDuration - duration,
      first_xrun_observed_ms: firstObserved,
      last_xrun_observed_ms: lastObserved,
      max_status_gap_ms: longest,
    }),
  }
}

// The graph clock can skip or repeat frames while the sequencer advances
// only by the number of samples actually rendered. Keep a bounded history
// of contiguous runs so a late input still maps to the run it came from.
export class RenderTimeline {
  private readonly graph = new Float64Array(16)
  private readonly musical = new Float64Array(16)
  private runs = 0
  private next = 0
  private rendered = 0
  skipped = 0
  repeated = 0

  get jumps() { return Math.max(0, this.runs - 1) }

  // Audio callback. No calls to the clock, allocations or message traffic.
  advance(start: number, frames: number) {
    if (!this.runs || start !== this.next) {
      if (this.runs) {
        this.skipped += Math.max(0, start - this.next)
        this.repeated += Math.max(0, this.next - start)
      }
      const slot = this.runs++ % this.graph.length
      this.graph[slot] = start
      this.musical[slot] = this.rendered
    }
    this.next = start + frames
    this.rendered += frames
  }

  position(frame: number) {
    // Prefer the latest run in an overlap. Collapse a hole to the common
    // boundary. A timestamp older than our history cannot start a new call.
    let end = this.rendered
    for (let i = this.runs - 1; i >= Math.max(0, this.runs - this.graph.length); i--) {
      const slot = i % this.graph.length
      const offset = frame - this.graph[slot]
      if (offset >= 0) return Math.min(end, this.musical[slot] + offset)
      end = this.musical[slot]
    }
    return 0
  }
}

// Only the full dashboard slows down. The sequencer cursor, bar changes,
// human commands and the status poll keep their normal cadence.
export function panelBudget(eco: boolean) {
  let prior = 0
  let last: number | undefined
  let until = 0
  let reduced = 0
  const normal = eco ? 300 : 200
  return {
    read(now: number, misses: number | null) {
      const late = last !== undefined && now - last > (eco ? 250 : 150)
      if (late || (misses !== null && misses > prior)) until = now + 2500
      if (misses !== null) prior = misses
      last = now
      if (now >= until) return normal
      reduced++
      return normal * 2
    },
    reducedReads: () => reduced,
  }
}
