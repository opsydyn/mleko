import { apply, createPlatter, render, type PlatterCommand, type PlatterReport } from "./platter";

// The audio thread's globals, which the page's type library does not describe.
declare const sampleRate: number;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

// Positions are reported every few blocks: often enough to draw from, without a
// message for every 128 samples.
const reportEvery = 2;

class PlatterProcessor extends AudioWorkletProcessor {
  private readonly platter = createPlatter();
  private left: Float32Array | undefined;
  private right: Float32Array | undefined;
  private jump = 0;
  private blocks = 0;
  private reportedEnd = false;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<PlatterCommand>) => {
      if (data.type === "load") {
        this.left = data.left;
        this.right = data.right;
        return;
      }
      if (data.type === "seek") this.jump = data.jump;
      if (data.type === "seek" || (data.type === "motor" && data.on)) this.reportedEnd = false;
      apply(this.platter, data, sampleRate);
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const output = outputs[0];
    const outLeft = output?.[0];
    if (!this.left || !this.right || !outLeft) return true;
    render(this.platter, this.left, this.right, outLeft, output[1] ?? outLeft, sampleRate);
    const ended = this.platter.ended && !this.reportedEnd;
    if (ended || ++this.blocks % reportEvery === 0) {
      this.reportedEnd ||= ended;
      const report: PlatterReport = {
        seconds: this.platter.position / sampleRate,
        ended,
        jump: this.jump,
      };
      this.port.postMessage(report);
    }
    return true;
  }
}

registerProcessor("platter", PlatterProcessor);
