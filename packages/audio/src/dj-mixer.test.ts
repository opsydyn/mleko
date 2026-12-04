import { expect, it } from "@effect/vitest";
import { Effect, Exit, Scope } from "effect";
import { openDjMixer } from "./dj-mixer";

class TestParam {
  value = 1;
  /** Values the param was sent gliding toward, latest last. */
  readonly glides: number[] = [];
  cancelAndHoldAtTime() {}
  linearRampToValueAtTime(value: number) {
    this.value = value;
  }
  setTargetAtTime(value: number) {
    this.value = value;
    this.glides.push(value);
  }
}
class TestNode {
  constructor(readonly appliesGain = false) {}
  readonly gain = new TestParam();
  readonly frequency = new TestParam();
  readonly Q = new TestParam();
  readonly delayTime = new TestParam();
  curve: Float32Array | null = null;
  readonly edges: { to: TestNode | TestParam; from: number; port: number }[] = [];
  fftSize = 1024;
  channelCount = 2;
  maxChannelCount = 4;
  channelInterpretation = "speakers";
  connect(to: TestNode | TestParam, from = 0, port = 0) {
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
  const delays: TestNode[] = [];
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
    createDelay: () => {
      const delay = new TestNode();
      delays.push(delay);
      return delay;
    },
    createWaveShaper: () => new TestNode(),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  return {
    open: openDjMixer(context as unknown as AudioContext),
    destination,
    merge,
    events,
    context,
    delays,
  };
};
// Sum every audible signal path, including its gain. The final stereo splitter
// contributes one path per channel when feeding the four-channel cue merger. A path
// goes once round a feedback loop's nodes, so an echo counts by its first repeat.
function mounted(node: unknown) {
  if (!(node instanceof TestNode)) throw new TypeError("Expected a test audio node");
  return node;
}
function amplitude(from: TestNode | TestParam, to: TestNode, seen = new Set<TestNode>()): number {
  if (from === to) return 1;
  if (!(from instanceof TestNode) || seen.has(from)) return 0;
  const passed = new Set(seen).add(from);
  return (
    (from.appliesGain ? from.gain.value : 1) *
    from.edges.reduce((sum, edge) => sum + amplitude(edge.to, to, passed), 0)
  );
}

it.effect(
  "sends a channel into its echo only while Echo's knob is turned, and lets the tail ring",
  () =>
    Effect.gen(function* () {
      const { open, destination, delays } = fixture();
      const mix = yield* open;
      const a = mounted(mix.inputs.A);
      const echo = delays[0]!;
      expect(delays).toHaveLength(2);
      mix.setColour("A", "Echo");
      expect(amplitude(a, echo)).toBe(0);
      mix.setFilter("A", -0.5);
      expect(amplitude(a, echo)).toBe(1);
      // The dry sound goes on through the filter as before.
      expect(amplitude(a, destination)).toBeGreaterThan(1);
      // Back at centre nothing more goes in, and what is already in the echo still comes out.
      mix.setFilter("A", 0);
      expect(amplitude(a, echo)).toBe(0);
      expect(amplitude(echo, destination)).toBeGreaterThan(0);
      // Another colour with the knob still turned stops sending; choosing Echo again resumes.
      mix.setFilter("A", 0.75);
      mix.setColour("A", "Gate");
      expect(amplitude(a, echo)).toBe(0);
      mix.setColour("A", "Echo");
      expect(amplitude(a, echo)).toBe(1);
      // One channel's echo is its own.
      expect(amplitude(mounted(mix.inputs.B), echo)).toBe(0);
    }),
);

it.effect(
  "leaves the channel as the plain filter had it under Filter, and gates it under Gate",
  () =>
    Effect.gen(function* () {
      const { open, destination, delays } = fixture();
      const mix = yield* open;
      const a = mounted(mix.inputs.A);
      for (const value of [-1, -0.5, -0.1, 0, 0.3, 1]) {
        mix.setFilter("A", value);
        expect(amplitude(a, delays[0]!)).toBe(0);
        expect(amplitude(a, destination)).toBe(1);
      }
      // Under Gate the channel's steady gain gives way to the beat by the gate's depth.
      mix.setColour("A", "Gate");
      mix.setFilter("A", -0.25);
      expect(amplitude(a, destination)).toBeCloseTo(0.5, 12);
      mix.setFilter("A", -1);
      expect(amplitude(a, destination)).toBe(0);
      mix.setColour("A", "Filter");
      expect(amplitude(a, destination)).toBe(1);
    }),
);

it.effect("times the echo to three quarters of the deck's beat and glides to a new tempo", () =>
  Effect.gen(function* () {
    const { open, delays } = fixture();
    const mix = yield* open;
    const time = delays[1]!.delayTime;
    // The deck's first tempo is taken at once: nothing is ringing yet to bend.
    mix.setBeat("B", 60 / 124);
    expect(time.value).toBeCloseTo(0.75 * (60 / 124), 12);
    expect(time.glides).toEqual([]);
    // A tempo that wanders by a hair leaves the repeats where they are.
    mix.setBeat("B", (60 / 124) * 1.0005);
    for (const nonsense of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      mix.setBeat("B", nonsense);
    expect(time.glides).toEqual([]);
    expect(time.value).toBeCloseTo(0.75 * (60 / 124), 12);
    // A new tempo glides there, so repeats already ringing bend rather than click.
    mix.setBeat("B", 60 / 128);
    expect(time.glides).toHaveLength(1);
    expect(time.glides[0]).toBeCloseTo(0.75 * (60 / 128), 12);
    expect(delays[0]!.delayTime.value).toBeCloseTo(0.375, 12);
  }),
);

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
      function ports(from: TestNode | TestParam, seen = new Set<TestNode>()): number[] {
        if (!(from instanceof TestNode) || seen.has(from)) return [];
        const passed = new Set(seen).add(from);
        return from.edges.flatMap(({ to, port }) => (to === merge ? [port] : ports(to, passed)));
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
