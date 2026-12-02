import { createPlatter, render, step } from "./platter";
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
  private platter = createPlatter();
  private left: Float32Array | undefined;
  private right: Float32Array | undefined;
  private jump = 0;
  private blocks = 0;
  private reportedEnd = false;
  private disposed = false;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<PlatterCommand>) => {
      if (data._tag === "Dispose") {
        this.disposed = true;
        this.left = this.right = undefined;
        return;
      }
      if (data._tag === "Load") {
        this.left = data.left;
        this.right = data.right;
        return;
      }
      if (data._tag === "Seek") this.jump = data.jump;
      if (data._tag === "Seek" || (data._tag === "Motor" && data.on)) this.reportedEnd = false;
      this.platter = step(this.platter, data, sampleRate);
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    if (this.disposed) return false;
    const output = outputs[0];
    const outLeft = output?.[0];
    if (!this.left || !this.right || !outLeft) return true;
    render(this.platter, this.left, this.right, outLeft, output[1] ?? outLeft, sampleRate);
    const ended = this.platter.ended && !this.reportedEnd;
    if (ended || ++this.blocks % reportEvery === 0) {
      this.reportedEnd ||= ended;
      const report: PlatterReport = {
        _tag: ended ? "Ended" : "Position",
        seconds: this.platter.position / sampleRate,
        contextTime: (currentFrame + outLeft.length) / sampleRate,
        jump: this.jump,
      };
      this.port.postMessage(report);
    }
    return true;
  }
}

registerProcessor("platter", PlatterProcessor);
