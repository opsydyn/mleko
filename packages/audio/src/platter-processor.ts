import { fillBeatPhase, type BeatGrid } from "./beat-grid";
import { append, createPlatter, loaded, opened, render, step, turned } from "./platter";
import type { PlatterCommand, PlatterReport } from "./platter-protocol";

// The audio thread's globals, which the page's type library does not describe.
declare const sampleRate: number;
declare const currentFrame: number;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

// Positions are reported every few blocks: often enough to draw from, without a
// message for every 128 samples.
const reportEvery = 2;

class PlatterProcessor extends AudioWorkletProcessor {
  #platter = createPlatter();
  // Undefined while awaiting the initial PCM, null after the scope closes.
  #audio: ReturnType<typeof opened> | undefined | null;
  // The track queued to follow, while it is.
  #next: ReturnType<typeof opened> | undefined;
  #jump = 0;
  #blocks = 0;
  #transition = false;
  #last = new Float32Array(2);
  #grid: BeatGrid = { spans: [], count: 1 };

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<PlatterCommand>) => {
      if (data._tag === "Dispose") {
        this.#audio = null;
        return;
      }
      if (data._tag === "Load") {
        // A later Load is the same track with more of it: the needle stays where it is.
        this.#audio = loaded(data.left, data.right, data.complete);
        return;
      }
      if (data._tag === "Open") {
        this.#audio = opened(data.length);
        return;
      }
      if (data._tag === "Append") {
        const to = data.next ? this.#next : this.#audio;
        if (to) append(to, data.left, data.right, data.last);
        return;
      }
      if (data._tag === "Queue") {
        this.#next = data.length > 0 ? opened(data.length) : undefined;
        return;
      }
      if (data._tag === "Grid") {
        this.#grid = data;
        return;
      }
      if (data._tag === "Transport" || data._tag === "Seek") this.#transition = true;
      if (data._tag === "Seek") this.#jump = data.jump;
      this.#platter = step(this.#platter, data, sampleRate);
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const output = outputs[0];
    const outLeft = output?.[0];
    if (!this.#audio || !outLeft) return this.#audio !== null;
    const wasEnded = this.#platter.ended;
    let from = this.#platter.position;
    const outRight = output[1] ?? outLeft;
    const endedAt = render(
      this.#platter,
      this.#audio.left,
      this.#audio.right,
      outLeft,
      outRight,
      sampleRate,
      this.#audio.complete,
      this.#audio.filled,
    );
    // The track ran off its end: the one queued after it plays from the very next sample,
    // where enough of it has come to fill the rest of the block.
    const next = this.#next;
    const turning =
      endedAt >= 0 &&
      next !== undefined &&
      (next.complete || next.filled >= outLeft.length - endedAt);
    if (turning) {
      this.#audio = next;
      this.#next = undefined;
      this.#platter = turned(this.#platter);
      this.#grid = { spans: [], count: 1 };
      from = 0;
      render(
        this.#platter,
        next.left,
        next.right,
        outLeft.subarray(endedAt),
        outRight.subarray(endedAt),
        sampleRate,
        next.complete,
        next.filled,
      );
    }
    for (let side = 0; side < output.length; side++) {
      const samples = output[side]!;
      if (this.#transition) {
        // A 1.33 ms bridge begins a new position at the previous sample's level.
        const tail = this.#last[side]!;
        const count = Math.min(64, samples.length);
        for (let j = 0; j < count; j++)
          samples[j] = tail + ((samples[j]! - tail) * (j + 1)) / count;
      }
      this.#last[side] = samples[samples.length - 1]!;
    }
    this.#transition = false;
    // The second output, where the host asks for it, is where the needle is in the beat.
    const beat = outputs[1]?.[0];
    if (beat) fillBeatPhase(beat, this.#grid, from, this.#platter.position, sampleRate);
    const ended = this.#platter.ended && !wasEnded;
    if (turning || ended || ++this.#blocks % reportEvery === 0) {
      const report: PlatterReport = {
        _tag: turning ? "Turned" : ended ? "Ended" : "Position",
        seconds: this.#platter.position / sampleRate,
        contextTime: (currentFrame + outLeft.length) / sampleRate,
        jump: this.#jump,
        underruns: this.#platter.underruns,
      };
      this.port.postMessage(report);
    }
    return true;
  }
}

registerProcessor("platter", PlatterProcessor);
