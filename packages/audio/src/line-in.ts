import { Deferred, Effect, Match, Option } from "effect";

// Live audio from an input the user has plugged in: an interface, a mixer's record
// out, a microphone. The analyzer reads it exactly as it reads a decoded track, so
// whatever is playing in the room can drive the picture. Nothing is sent to the
// speakers from here: a line-in that is also played back feeds on itself.

/** The stereo frames the analyzer reads at a time: a sixtieth of a second at 48 kHz. */
export const frames = 800;

/**
 * How many samples at `sampleRate` hold the sound of the analyzer's `frames` at 48 kHz
 * (docs/adr/0033-audio-at-the-devices-rate.md). The picture reads 800 frames at 48 kHz
 * whatever rate the audio runs at, so a window at another rate is resampled to them.
 */
export const spanAt = (sampleRate: number) => Math.round((frames * sampleRate) / 48000);

/** An analyser window that holds `span` samples: a power of two, and at least 1024. */
export const windowFor = (span: number) => Math.max(1024, 2 ** Math.ceil(Math.log2(span)));

/**
 * Writes the `span` samples of each side from `from` into `pcm` as `frames`, interleaved:
 * as they are where `span` is `frames`, and otherwise drawn evenly across the span, each
 * between its two nearest samples. It reads the newest `frames` by default.
 */
export const interleave = (
  left: Float32Array,
  right: Float32Array,
  pcm: Float32Array,
  from = left.length - frames,
  span = frames,
) => {
  if (span === frames) {
    for (let index = 0; index < frames; index++) {
      pcm[2 * index] = left[from + index]!;
      pcm[2 * index + 1] = right[from + index]!;
    }
    return;
  }
  // The first and last frames land on the span's first and last samples.
  const step = (span - 1) / (frames - 1);
  for (let index = 0; index < frames; index++) {
    const at = from + index * step;
    const below = Math.floor(at);
    const above = Math.min(below + 1, from + span - 1);
    const part = at - below;
    pcm[2 * index] = left[below]! + (left[above]! - left[below]!) * part;
    pcm[2 * index + 1] = right[below]! + (right[above]! - right[below]!) * part;
  }
};

/** Why an input could not be opened. */
export interface LineInFailure {
  // Refused: the user or the page's policy said no. NoInput: there is nothing to
  // listen to. Unreadable: there is, and it could not be opened.
  readonly _tag: "Refused" | "NoInput" | "Unreadable";
  readonly message: string;
}
const named = (cause: unknown) =>
  Match.value(cause).pipe(
    Match.when(Match.instanceOf(Error), (error) => ({ name: error.name, message: error.message })),
    Match.orElse((other) => ({ name: "", message: String(other) })),
  );
/** What the browser's refusal means, from the name it gives the error. */
export const lineInFailure = (cause: unknown): LineInFailure => {
  const { name, message } = named(cause);
  return Match.value(name).pipe(
    Match.whenOr("NotAllowedError", "SecurityError", () => ({ _tag: "Refused" as const, message })),
    Match.whenOr("NotFoundError", "OverconstrainedError", () => ({
      _tag: "NoInput" as const,
      message,
    })),
    Match.orElse(() => ({ _tag: "Unreadable" as const, message })),
  );
};

export interface LineIn {
  /** The input's name, as the browser reports it. */
  readonly device: string;
  /** Fills `pcm` with the newest 800 stereo frames and returns the time they were read at. */
  readonly read: (pcm: Float32Array) => number;
  /** The loudest sample in what was last read, from 0 to 1. */
  readonly level: () => number;
  /** Completes when the input goes away, as when its cable is pulled. */
  readonly unplugged: Effect.Effect<void>;
}

// What comes down the cable is the signal. The browser's voice-call processing would
// gate the quiet parts and pump the loud ones.
const asItArrives = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
};

const peakOf = (samples: Float32Array) => {
  let peak = 0;
  for (let index = samples.length - frames; index < samples.length; index++) {
    peak = Math.max(peak, Math.abs(samples[index]!));
  }
  return peak;
};

/**
 * Opens an audio input for as long as the scope lives. Asking may put a permission
 * prompt in front of the user; closing the scope lets go of the device.
 */
export const openLineIn = (
  context: AudioContext,
  media: Pick<MediaDevices, "getUserMedia"> = navigator.mediaDevices,
) =>
  Effect.gen(function* () {
    const stream = yield* Effect.acquireRelease(
      Effect.tryPromise({ try: () => media.getUserMedia(asItArrives), catch: lineInFailure }),
      (opened) => Effect.sync(() => opened.getAudioTracks().forEach((track) => track.stop())),
    );
    const track = yield* Option.match(Option.fromUndefinedOr(stream.getAudioTracks()[0]), {
      onNone: () =>
        Effect.fail<LineInFailure>({ _tag: "NoInput", message: "The input has no audio track" }),
      onSome: Effect.succeed,
    });
    const span = spanAt(context.sampleRate);
    const windowSize = windowFor(span);
    const nodes = yield* Effect.acquireRelease(
      Effect.sync(() => {
        const source = context.createMediaStreamSource(stream);
        const splitter = context.createChannelSplitter(2);
        const left = context.createAnalyser();
        const right = context.createAnalyser();
        left.fftSize = windowSize;
        right.fftSize = windowSize;
        source.connect(splitter);
        splitter.connect(left, 0);
        splitter.connect(right, 1);
        return { source, left, right };
      }),
      ({ source, left, right }) =>
        Effect.sync(() => {
          source.disconnect();
          left.disconnect();
          right.disconnect();
        }),
    );
    const unplugged = yield* Deferred.make<void>();
    track.onended = () => Deferred.doneUnsafe(unplugged, Effect.void);
    const leftWindow = new Float32Array(windowSize);
    const rightWindow = new Float32Array(windowSize);
    // A one-channel input leaves the second side of the splitter silent.
    const stereo = (track.getSettings().channelCount ?? 1) > 1;
    let level = 0;
    const input: LineIn = {
      device: track.label,
      read(pcm) {
        nodes.left.getFloatTimeDomainData(leftWindow);
        nodes.right.getFloatTimeDomainData(rightWindow);
        const right = stereo ? rightWindow : leftWindow;
        interleave(leftWindow, right, pcm, windowSize - span, span);
        level = Math.max(peakOf(leftWindow), peakOf(right));
        return context.currentTime;
      },
      level: () => level,
      unplugged: Deferred.await(unplugged),
    };
    return input;
  });
