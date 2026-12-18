import { expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Scope } from "effect";

import { frames, interleave, lineInFailure, openLineIn, spanAt, windowFor } from "./line-in";

it("holds a sixtieth of a second at 48 kHz at any rate, in a window that fits it", () => {
  expect([44100, 48000, 96000, 192000].map(spanAt)).toEqual([735, 800, 1600, 3200]);
  expect([735, 800, 1600, 3200].map(windowFor)).toEqual([1024, 1024, 2048, 4096]);
});

it("draws a window at another rate evenly across its span, as 800 frames", () => {
  // A ramp at 44.1 kHz, drawn as 800 frames, is still a ramp from the span's first sample
  // to its last: each frame lies between its two nearest samples.
  const left = Float32Array.from({ length: 1024 }, (_, index) => index);
  const right = Float32Array.from({ length: 1024 }, (_, index) => -2 * index);
  const pcm = new Float32Array(frames * 2);
  const span = spanAt(44100);
  interleave(left, right, pcm, 1024 - span, span);
  const step = (span - 1) / (frames - 1);
  for (const index of [0, 1, 399, 798, 799]) {
    expect(pcm[2 * index]).toBeCloseTo(1024 - span + index * step, 3);
    expect(pcm[2 * index + 1]).toBeCloseTo(-2 * (1024 - span + index * step), 3);
  }
  expect([pcm[0], pcm[2 * frames - 2]]).toEqual([1024 - span, 1023]);
});

it("takes the newest samples of each side, in step, for the analyzer", () => {
  const left = Float32Array.from({ length: 1024 }, (_, index) => index);
  const right = Float32Array.from({ length: 1024 }, (_, index) => -index);
  const pcm = new Float32Array(frames * 2);
  interleave(left, right, pcm);
  // The analyzer reads 800 frames; the window holds 1024, and the newest are last.
  expect([pcm[0], pcm[1]]).toEqual([224, -224]);
  expect([pcm[2 * frames - 2], pcm[2 * frames - 1]]).toEqual([1023, -1023]);
});

it("says why the browser would not hand over an input", () => {
  const named = (name: string) => Object.assign(new Error("x"), { name });
  expect(lineInFailure(named("NotAllowedError"))._tag).toBe("Refused");
  expect(lineInFailure(named("SecurityError"))._tag).toBe("Refused");
  expect(lineInFailure(named("NotFoundError"))._tag).toBe("NoInput");
  expect(lineInFailure(named("OverconstrainedError"))._tag).toBe("NoInput");
  expect(lineInFailure(named("NotReadableError"))._tag).toBe("Unreadable");
  expect(lineInFailure("anything else")).toEqual({ _tag: "Unreadable", message: "anything else" });
});

// The smallest surface of the browser a line-in touches, recording what it is asked.
const open = (options: { channels?: number; refuse?: string } = {}) => {
  const log: string[] = [];
  const track = {
    label: "Scarlett 2i2",
    stop: () => log.push("track stopped"),
    getSettings: () => ({ channelCount: options.channels ?? 2 }),
    onended: null as (() => void) | null,
  };
  const analyser = (name: string, fill: number) => ({
    fftSize: 0,
    getFloatTimeDomainData: (into: Float32Array) => into.fill(fill),
    disconnect: () => log.push(`${name} off`),
  });
  const analysers = [analyser("left", 0.25), analyser("right", -0.5)];
  let made = 0;
  const node = (name: string) => ({
    connect: () => log.push(`${name} connected`),
    disconnect: () => log.push(`${name} off`),
  });
  const context = {
    currentTime: 12.5,
    sampleRate: 48000,
    createMediaStreamSource: () => node("source"),
    createChannelSplitter: () => node("splitter"),
    createAnalyser: () => analysers[made++]!,
  };
  const media = {
    getUserMedia: (constraints: MediaStreamConstraints) => {
      log.push(`asked ${JSON.stringify(constraints)}`);
      return options.refuse
        ? Promise.reject(Object.assign(new Error("no"), { name: options.refuse }))
        : Promise.resolve({ getAudioTracks: () => [track] });
    },
  };
  return {
    log,
    track,
    lineIn: openLineIn(
      context as unknown as AudioContext,
      media as unknown as Pick<MediaDevices, "getUserMedia">,
    ),
  };
};

it.effect("opens the input as it arrives, names the device, and reads both sides", () =>
  Effect.gen(function* () {
    const { lineIn, log } = open();
    const input = yield* lineIn;
    // What comes down the cable is the signal: the browser must not tidy it up.
    expect(log[0]).toBe(
      'asked {"audio":{"echoCancellation":false,"noiseSuppression":false,"autoGainControl":false}}',
    );
    expect(input.device).toBe("Scarlett 2i2");
    const pcm = new Float32Array(frames * 2);
    expect(input.read(pcm)).toBe(12.5);
    expect([pcm[0], pcm[1], pcm[1598], pcm[1599]]).toEqual([0.25, -0.5, 0.25, -0.5]);
    expect(input.level()).toBe(0.5);
  }),
);

it.effect("plays a one-channel input on both sides", () =>
  Effect.gen(function* () {
    const input = yield* open({ channels: 1 }).lineIn;
    const pcm = new Float32Array(frames * 2);
    input.read(pcm);
    expect([pcm[0], pcm[1]]).toEqual([0.25, 0.25]);
  }),
);

it.effect("lets go of the device and its nodes when its scope closes", () =>
  Effect.gen(function* () {
    const { lineIn, log } = open();
    const scope = yield* Scope.make();
    yield* Scope.provide(lineIn, scope);
    expect(log).not.toContain("track stopped");
    yield* Scope.close(scope, Exit.void);
    expect(log.slice(-4).sort()).toEqual(
      ["left off", "right off", "source off", "track stopped"].sort(),
    );
  }),
);

it.effect("says when the cable is pulled out", () =>
  Effect.gen(function* () {
    const { lineIn, track } = open();
    const input = yield* lineIn;
    let pulled = false;
    const waiting = yield* Effect.forkChild(
      input.unplugged.pipe(Effect.tap(() => Effect.sync(() => (pulled = true)))),
    );
    yield* Effect.yieldNow;
    expect(pulled).toBe(false);
    track.onended?.();
    yield* Fiber.join(waiting);
    expect(pulled).toBe(true);
  }),
);

it.effect("fails with the reason when the browser refuses, and takes nothing", () =>
  Effect.gen(function* () {
    const { lineIn, log } = open({ refuse: "NotAllowedError" });
    const failed = yield* Effect.flip(lineIn);
    expect(failed._tag).toBe("Refused");
    expect(log).toHaveLength(1);
  }),
);
