import { expect, it } from "@effect/vitest";
import { Effect, Exit, Scope } from "effect";
import { openDjMixer } from "./dj-mixer";

class TestParam {
  value = 1;
  cancelAndHoldAtTime() {}
  linearRampToValueAtTime(value: number) {
    this.value = value;
  }
}
class TestNode {
  constructor(readonly appliesGain = false) {}
  readonly gain = new TestParam();
  readonly frequency = new TestParam();
  readonly Q = new TestParam();
  readonly edges: { to: TestNode; from: number; port: number }[] = [];
  fftSize = 1024;
  channelCount = 2;
  maxChannelCount = 4;
  channelInterpretation = "speakers";
  connect(to: TestNode, from = 0, port = 0) {
    this.edges.push({ to, from, port });
  }
  disconnect() {
    this.edges.length = 0;
  }
  getFloatTimeDomainData(data: Float32Array) {
    data.fill(0);
  }
}
const fixture = (max = 4) => {
  const destination = new TestNode();
  destination.maxChannelCount = max;
  const events = new EventTarget();
  const merge = new TestNode();
  const context = {
    destination,
    currentTime: 0,
    sampleRate: 48000,
    state: "running",
    getOutputTimestamp: () => ({
      contextTime: context.currentTime,
      performanceTime: performance.now(),
    }),
    createGain: () => new TestNode(true),
    createChannelSplitter: () => new TestNode(),
    createChannelMerger: () => merge,
    createBiquadFilter: () => new TestNode(),
    createAnalyser: () => new TestNode(),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  return {
    open: openDjMixer(context as unknown as AudioContext),
    destination,
    merge,
    events,
    context,
  };
};
// Sum every audible signal path, including its gain. The final stereo splitter
// contributes one path per channel when feeding the four-channel cue merger.
function mounted(node: unknown) {
  if (!(node instanceof TestNode)) throw new TypeError("Expected a test audio node");
  return node;
}
function amplitude(from: TestNode, to: TestNode): number {
  if (from === to) return 1;
  return (
    (from.appliesGain ? from.gain.value : 1) *
    from.edges.reduce((sum, edge) => sum + amplitude(edge.to, to), 0)
  );
}

it.effect("isolates A/B at the ends of the crossfader and supplies equal power at centre", () =>
  Effect.gen(function* () {
    const { open, destination } = fixture();
    const mix = yield* open;
    const a = mounted(mix.inputs.A);
    const b = mounted(mix.inputs.B);
    expect(amplitude(a, destination)).toBe(1);
    expect(amplitude(b, destination)).toBe(0);
    mix.setCrossfader(0.5);
    expect(amplitude(a, destination)).toBeCloseTo(Math.SQRT1_2, 8);
    expect(amplitude(b, destination)).toBeCloseTo(Math.SQRT1_2, 8);
    mix.setCrossfader(1);
    expect(amplitude(a, destination)).toBe(0);
    expect(amplitude(b, destination)).toBe(1);
    mix.setLevel("B", 0.5);
    expect(amplitude(b, destination)).toBeCloseTo(0.25, 8);
  }),
);

it.effect("keeps private cue off stereo; a stereo route cannot enable headphones", () =>
  Effect.gen(function* () {
    const { open, destination } = fixture(2);
    const mix = yield* open;
    mix.setCue("B", true);
    expect(mix.enableHeadphones()).toBe(false);
    expect(amplitude(mounted(mix.inputs.B), destination)).toBe(0);
  }),
);

it.effect(
  "delivers pre-fader cue only to 3/4 and disconnects it on output changes or scope close",
  () =>
    Effect.gen(function* () {
      const { open, destination, merge, events } = fixture();
      const scope = yield* Scope.make();
      const mix = yield* Scope.provide(open, scope);
      const b = mounted(mix.inputs.B);
      mix.setLevel("B", 0);
      mix.setCue("B", true);
      expect(amplitude(b, destination)).toBe(0);
      expect(mix.enableHeadphones()).toBe(true);
      expect(destination.channelCount).toBe(4);
      expect(destination.channelInterpretation).toBe("discrete");
      expect(amplitude(b, merge)).toBe(2);
      function ports(from: TestNode): number[] {
        return from.edges.flatMap(({ to, port }) => (to === merge ? [port] : ports(to)));
      }
      expect([...new Set(ports(b))].sort()).toEqual([2, 3]);
      events.dispatchEvent(new Event("sinkchange"));
      expect(mix.headphonesEnabled()).toBe(false);
      expect(amplitude(b, destination)).toBe(0);
      expect(destination.channelCount).toBe(2);
      yield* Scope.close(scope, Exit.void);
      expect(amplitude(b, destination)).toBe(0);
    }),
);

it.effect(
  "presents fader reversals on the output clock, including their five millisecond ramp",
  () =>
    Effect.gen(function* () {
      const { open, context } = fixture();
      const mix = yield* open;
      let audible = 1;
      context.getOutputTimestamp = () => ({
        contextTime: audible,
        performanceTime: performance.now(),
      });
      context.currentTime = 1.1;
      mix.setCrossfader(1);
      context.currentTime = 1.1025;
      mix.setCrossfader(0);
      expect(mix.crossfaderAtOutput()).toBe(0);
      context.currentTime = 1.2;
      audible = 1.1025;
      expect(mix.crossfaderAtOutput()).toBeCloseTo(0.5, 2);
      audible = 1.105;
      expect(mix.crossfaderAtOutput()).toBeCloseTo(0.25, 2);
      audible = 1.12;
      expect(mix.crossfaderAtOutput()).toBe(0);
    }),
);
