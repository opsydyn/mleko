import { Newtype } from "effect";

import { interleave, spanAt, windowFor } from "./line-in";
import type { PlatterReport } from "./platter-protocol";

// Offline rendering has the same sample clock and no physical presentation timestamp.
export type OutputClock = Pick<BaseAudioContext, "state" | "sampleRate" | "currentTime"> &
  Partial<Pick<AudioContext, "getOutputTimestamp">> & { readonly sinkId?: unknown };

interface ContextSeconds extends Newtype.Newtype<"ContextSeconds", number> {}
const contextSeconds = Newtype.makeIso<ContextSeconds>();

// Convert the output device's last timestamp to the current performance-clock instant.
// A silent sink, or a browser without an established device clock, uses the render head.
function audibleTime(context: OutputClock, head: number): ContextSeconds {
  if (context.state === "running" && !("sinkId" in context && typeof context.sinkId === "object")) {
    const stamp = context.getOutputTimestamp?.();
    if (
      stamp?.contextTime !== undefined &&
      stamp.performanceTime !== undefined &&
      stamp.performanceTime > 0
    ) {
      const time = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
      if (Number.isFinite(time) && time >= 0) return contextSeconds.set(Math.min(time, head));
    }
  }
  return contextSeconds.set(head);
}

/** The device has consumed audio through the worklet's reported final quantum. */
export const outputReached = (context: OutputClock, end: number) =>
  Newtype.value(audibleTime(context, context.currentTime)) >= end;

/** Estimated presentation time on the audio graph clock, falling back to its render head. */
export const outputTime = (context: OutputClock) => audibleTime(context, context.currentTime);

// Web Audio retains up to 32768 frames of analyser history. Short wired paths only
// need a small window. Grow scratch arrays once when a slower output first needs them.
const maxWindow = 32768;
export function outputPcm(context: OutputClock, left: AnalyserNode, right: AnalyserNode) {
  // The picture's 800 frames at 48 kHz, as so many samples at the context's own rate.
  const span = spanAt(context.sampleRate);
  let size = windowFor(span);
  left.fftSize = right.fftSize = size;
  let leftWindow = new Float32Array(size),
    rightWindow = new Float32Array(size);
  let sampledAt = -1;
  let delay = 0;
  return (pcm: Float32Array): ContextSeconds => {
    const head = context.currentTime;
    if (head !== sampledAt) {
      sampledAt = head;
      const audible = Newtype.value(audibleTime(context, head));
      delay = Math.min(maxWindow - span, Math.round((head - audible) * context.sampleRate));
      if (delay + span > size) {
        size = 2 ** Math.ceil(Math.log2(delay + span));
        left.fftSize = right.fftSize = size;
        leftWindow = new Float32Array(size);
        rightWindow = new Float32Array(size);
      }
      left.getFloatTimeDomainData(leftWindow);
      right.getFloatTimeDomainData(rightWindow);
    }
    interleave(leftWindow, rightWindow, pcm, size - span - delay, span);
    return contextSeconds.set(head - delay / context.sampleRate);
  };
}

// Keep enough transport reports to cover the analyser history. Positions come from
// the platter itself, so reverse motion and coasting use the same timeline as the PCM.
export function outputPosition() {
  const reports = new Array<PlatterReport>(256);
  let count = 0;
  return {
    record(report: PlatterReport) {
      reports[count++ % reports.length] = report;
    },
    at(end: ContextSeconds): number {
      const time = Newtype.value(end);
      let next: PlatterReport | undefined;
      for (let back = 1; back <= Math.min(count, reports.length); back++) {
        const prev = reports[(count - back) % reports.length]!;
        if (prev.contextTime <= time) {
          if (!next || next.jump !== prev.jump || next.contextTime <= prev.contextTime)
            return prev.seconds;
          const share = (time - prev.contextTime) / (next.contextTime - prev.contextTime);
          return prev.seconds + share * (next.seconds - prev.seconds);
        }
        next = prev;
      }
      return next?.seconds ?? 0;
    },
  };
}
