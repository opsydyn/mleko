import { Context, Effect, Layer, PubSub, Schema, Stream } from "effect";
import { frames } from "./line-in";
import { outputPcm, outputPosition, outputReached, outputTime } from "./output-pcm";
import type { PlatterCommand, PlatterReport } from "./platter-protocol";
import type { BeatSpan } from "./tempo";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A fader's travel in [0, 1] as gain. Squared, so the top of the run is not all the loudness. */
export const levelGain = (level: number) => clamp(level, 0, 1) ** 2;

/** A neutral knob bypasses the filter. Either side sweeps the corresponding cutoff. */
export function filterSetting(value: number) {
  const amount = clamp(value, -1, 1);
  if (amount === 0) return { type: "bypass" as const, frequency: 0 };
  return amount < 0
    ? { type: "lowpass" as const, frequency: 20000 * Math.pow(120 / 20000, -amount) }
    : { type: "highpass" as const, frequency: 20 * Math.pow(6000 / 20, amount) };
}

export class TrackFailure extends Schema.TaggedError<TrackFailure>()("TrackFailure", {
  message: Schema.String,
}) {}
const trackFailure = (cause: unknown) =>
  new TrackFailure({ message: cause instanceof Error ? cause.message : String(cause) });

/** The browser graph and the worklet module already installed in it. */
export const TrackAudio = Context.Service<{
  readonly context: AudioContext;
  readonly destination?: AudioNode;
  /** Where to send how far into its beat the needle is, sample by sample, if anywhere. */
  readonly beats?: AudioNode;
  readonly createPlatter: () => AudioWorkletNode;
}>("mleko/TrackAudio");

const liveAudio = (context: AudioContext, destination: AudioNode, beats?: AudioNode) =>
  Layer.succeed(TrackAudio, {
    context,
    destination,
    ...(beats ? { beats } : {}),
    // The sound in stereo, and where the needle is in the beat in mono.
    createPlatter: () =>
      new AudioWorkletNode(context, "platter", {
        numberOfInputs: 0,
        numberOfOutputs: 2,
        outputChannelCount: [2, 1],
      }),
  });

/** Decoded audio, as much of an AudioBuffer as a track reads. */
type Decoded = Pick<
  AudioBuffer,
  "sampleRate" | "length" | "duration" | "numberOfChannels" | "getChannelData"
>;

/**
 * Room for a track that will arrive in pieces: all of its length, at its rate, silent
 * until each piece is copied in (docs/adr/0032-listening-like-a-streaming-service.md).
 */
export const roomFor = (length: number, sampleRate: number, stereo: boolean): Decoded => {
  const left = new Float32Array(length);
  const right = stereo ? new Float32Array(length) : left;
  return {
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: stereo ? 2 : 1,
    getChannelData: (channel) => (channel === 0 ? left : right),
  };
};

/** The first `length` samples of `whole`, as a track of their own. */
const firstOf = (whole: Decoded, length: number): Decoded => ({
  sampleRate: whole.sampleRate,
  length,
  duration: length / whole.sampleRate,
  numberOfChannels: whole.numberOfChannels,
  getChannelData: (channel) => whole.getChannelData(channel).subarray(0, length),
});

/**
 * Opens one track in the caller's scope, with its output and transport subscriptions.
 * `complete` is false where `buffer` is only the track's opening: it plays while the rest
 * decodes, and `extend` hands the track the whole of it. Given `arrived`, `buffer` is
 * instead room for the whole track, from `roomFor`, of which none has come yet: `append`
 * copies each piece in as it comes.
 */
export const makeTrack = (buffer: Decoded, complete = true, arrived?: "pieces") =>
  Effect.gen(function* () {
    const { context, createPlatter, destination, beats } = yield* TrackAudio;
    // A deck plays samples as they are, so a track must be at its context's own rate.
    if (context.sampleRate !== buffer.sampleRate || !buffer.length || (arrived && complete))
      return yield* new TrackFailure({
        message: `Expected non-empty audio at ${context.sampleRate} Hz, the audio's own rate`,
      });
    let source = buffer;
    let sourceLeft = buffer.getChannelData(0);
    let sourceRight = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : sourceLeft;
    const reports = yield* Effect.acquireRelease(
      PubSub.sliding<PlatterReport>({ capacity: 64, replay: 1 }),
      PubSub.shutdown,
    );
    const { node, filter, gain, splitter, left, right } = yield* Effect.acquireRelease(
      Effect.try({
        try: () => ({
          filter: context.createBiquadFilter(),
          gain: context.createGain(),
          splitter: context.createChannelSplitter(2),
          left: context.createAnalyser(),
          right: context.createAnalyser(),
          node: createPlatter(),
        }),
        catch: trackFailure,
      }),
      ({ node, filter, gain, splitter, left, right }) =>
        Effect.sync(() => {
          node.port.onmessage = null;
          node.port.postMessage({ _tag: "Dispose" });
          node.port.close();
          for (const part of [node, filter, gain, splitter, left, right]) part.disconnect();
        }),
    );
    const send = (command: PlatterCommand, transfer: Transferable[] = []) =>
      node.port.postMessage(command, transfer);
    // The worklet gets its own copy of the samples, which the page's stay alongside.
    const load = (whole: boolean) => {
      const copyLeft = sourceLeft.slice();
      const copyRight = sourceRight === sourceLeft ? copyLeft : sourceRight.slice();
      send({ _tag: "Load", left: copyLeft, right: copyRight, complete: whole }, [
        ...new Set([copyLeft.buffer, copyRight.buffer]),
      ]);
    };
    yield* Effect.try({
      try: () => {
        // Off is a wire: even an all-pass biquad would change waveform phase.
        node.connect(gain);
        gain.connect(destination ?? context.destination);
        gain.connect(splitter);
        splitter.connect(left, 0);
        splitter.connect(right, 1);
        if (beats) node.connect(beats, 1);
        if (arrived) send({ _tag: "Open", length: buffer.length });
        else load(complete);
      },
      catch: trackFailure,
    });
    // How many samples of an arriving track have come; all of any other.
    let filled = arrived ? 0 : buffer.length;
    let whole = !arrived;
    // The track queued to follow this one on the deck, while it is (ADR 0032, slice 3c).
    let queued: Decoded | undefined;
    /** Copies the next piece of an arriving track in after the last, on the page and the deck. */
    const appendPiece = (pieceLeft: Float32Array, pieceRight: Float32Array, last: boolean) => {
      const count = Math.max(0, Math.min(pieceLeft.length, source.length - filled));
      sourceLeft.set(pieceLeft.subarray(0, count), filled);
      if (sourceRight !== sourceLeft) sourceRight.set(pieceRight.subarray(0, count), filled);
      filled += count;
      whole = last || filled === source.length;
      const copyLeft = pieceLeft.slice(0, count);
      const copyRight = pieceRight === pieceLeft ? copyLeft : pieceRight.slice(0, count);
      send({ _tag: "Append", left: copyLeft, right: copyRight, last: whole }, [
        ...new Set([copyLeft.buffer, copyRight.buffer]),
      ]);
      // A track that stopped short is as long as what came.
      if (whole && filled < source.length) source = firstOf(source, filled);
    };
    const sampleOutput = outputPcm(context, left, right);
    const timeline = outputPosition();
    let at = 0;
    let jump = 0;
    let playing = false;
    let finished = false;
    let pendingEnd: PlatterReport | undefined;
    let underruns = 0;
    let filterInCircuit = false;
    node.port.onmessage = ({ data }: MessageEvent<PlatterReport>) => {
      // Even pre-seek reports can still describe samples in the output device's queue.
      timeline.record(data);
      if (data.jump !== jump) return;
      // The queued track took the needle where this one ended: it is the track now, read
      // from its own start, and its beat is to be found again.
      if (data._tag === "Turned" && queued !== undefined) {
        source = queued;
        sourceLeft = queued.getChannelData(0);
        sourceRight = queued.numberOfChannels > 1 ? queued.getChannelData(1) : sourceLeft;
        filled = queued.length;
        whole = true;
        queued = undefined;
        finished = false;
        pendingEnd = undefined;
        at = data.seconds;
        underruns = data.underruns;
        grid = { spans: [], count: grid.count };
        PubSub.publishUnsafe(reports, data);
        return;
      }
      if (!finished) {
        const moved = data.seconds !== at;
        at = data.seconds;
        if (data._tag === "Ended") {
          finished = true;
          at = source.duration;
          if (playing) pendingEnd = { ...data, seconds: at };
          else
            PubSub.publishUnsafe<PlatterReport>(reports, {
              ...data,
              _tag: "Position",
              seconds: at,
            });
        } else if (moved || data.underruns > underruns) {
          // A needle starved at the edge of what has arrived does not move, but is told.
          PubSub.publishUnsafe(reports, data);
        }
        underruns = data.underruns;
      }
      // EOF is rendered ahead of a physical output. The worklet keeps reporting
      // while its last samples drain, so the device clock can finish the transport.
      if (pendingEnd && outputReached(context, pendingEnd.contextTime)) {
        playing = false;
        send({ _tag: "Motor", on: false });
        PubSub.publishUnsafe(reports, pendingEnd);
        pendingEnd = undefined;
      }
    };
    function seek(seconds: number) {
      pendingEnd = undefined;
      finished = false;
      // An arriving track can be sought anywhere in it: past what has come, the needle
      // waits there for the audio (docs/adr/0032-listening-like-a-streaming-service.md).
      at = clamp(seconds, 0, source.duration);
      send({ _tag: "Seek", seconds: at, jump: ++jump });
    }
    function pause() {
      pendingEnd = undefined;
      playing = false;
      send({ _tag: "Motor", on: false });
    }
    let grid: { spans: ReadonlyArray<BeatSpan>; count: number } = { spans: [], count: 1 };
    const sendGrid = () => send({ _tag: "Grid", spans: grid.spans, count: grid.count });
    return {
      reports: Stream.fromPubSub(reports).pipe(
        Stream.filter(
          (report) => report.jump === jump && (report._tag !== "Ended" || (finished && !playing)),
        ),
      ),
      /**
       * How long the track is: only as long as its opening, until it is extended. An arriving
       * track is as long as its file says from the start.
       */
      get duration() {
        return source.duration;
      },
      /** How much of the track has come, in seconds: all of it, unless it is still arriving. */
      arrived: () => filled / source.sampleRate,
      /**
       * Whether the needle waits, silent, at a place sought past what has come, for the
       * audio to reach it. Only a seek puts it there: a hand and a starved motor stop at the
       * edge (docs/adr/0032-listening-like-a-streaming-service.md).
       */
      waiting: () => !whole && at * source.sampleRate >= filled,
      /**
       * Gives an arriving track its next piece, the samples after the last piece's. With
       * `last`, no more will come: a track that stopped short ends where it stopped.
       */
      append: (
        piece: { readonly left: Float32Array; readonly right: Float32Array },
        last = false,
      ) =>
        Effect.try({
          try: () => {
            if (!arrived || whole) throw new Error("The track is not arriving");
            appendPiece(piece.left, piece.right, last);
          },
          catch: trackFailure,
        }),
      /**
       * Gives a track opened on its opening the whole of itself, decoded. The needle goes
       * on where it is, through samples the opening shared with the whole.
       */
      extend: (whole: Decoded) =>
        Effect.gen(function* () {
          if (whole.sampleRate !== source.sampleRate || whole.length < source.length)
            return yield* new TrackFailure({
              message: "The whole track is shorter than its opening",
            });
          source = whole;
          sourceLeft = whole.getChannelData(0);
          sourceRight = whole.numberOfChannels > 1 ? whole.getChannelData(1) : sourceLeft;
          yield* Effect.try({ try: () => load(true), catch: trackFailure });
        }),
      /**
       * Says the opening is all of the track there will be, where the rest could not be
       * had. The needle then ends where the opening does, and no longer waits for more.
       */
      endAtOpening: Effect.try({
        try: () => {
          if (!arrived) return load(true);
          if (!whole) appendPiece(new Float32Array(0), new Float32Array(0), true);
        },
        catch: trackFailure,
      }),
      position: () => at,
      /** The track position currently reaching the output device, including pending seeks. */
      audiblePosition: () => timeline.at(outputTime(context)),
      playing: () => playing,
      play() {
        if (playing && !pendingEnd) return;
        if (at >= source.duration) seek(0);
        playing = true;
        send({ _tag: "Motor", on: true });
      },
      playImmediate() {
        if (playing && !pendingEnd) return;
        if (at >= source.duration) seek(0);
        playing = true;
        send({ _tag: "Transport", on: true });
      },
      pauseImmediate() {
        pendingEnd = undefined;
        playing = false;
        send({ _tag: "Transport", on: false });
      },
      setTempo(ratio: number) {
        if (Number.isFinite(ratio)) send({ _tag: "Tempo", ratio: clamp(ratio, 0.5, 2) });
      },
      setNudge(bend: number) {
        if (Number.isFinite(bend)) send({ _tag: "Nudge", bend: clamp(bend, -0.08, 0.08) });
      },
      /**
       * Queues `next` to follow this track on the deck, from the sample this one ends on,
       * with no gap and no overlap. The deck says `Turned` when it does, and this track is
       * then `next`. A later queue takes its place; one with nothing lets it go.
       */
      queue: (next: Decoded | undefined) =>
        Effect.try({
          try: () => {
            if (next !== undefined && next.sampleRate !== context.sampleRate)
              throw new Error(`Expected the next track at ${context.sampleRate} Hz`);
            queued = next;
            send({ _tag: "Queue", length: next?.length ?? 0 });
            if (next === undefined) return;
            const copyLeft = next.getChannelData(0).slice();
            const copyRight = next.numberOfChannels > 1 ? next.getChannelData(1).slice() : copyLeft;
            send({ _tag: "Append", left: copyLeft, right: copyRight, last: true, next: true }, [
              ...new Set([copyLeft.buffer, copyRight.buffer]),
            ]);
          },
          catch: trackFailure,
        }),
      /** The beat as the analyser followed it through this track. */
      setGrid(spans: ReadonlyArray<BeatSpan>) {
        grid = { ...grid, spans };
        sendGrid();
      },
      /** How many of the DJ's beats each beat found holds: 2 where it found half the tempo. */
      setBeatCount(count: number) {
        if (!(count > 0 && Number.isFinite(count))) return;
        grid = { ...grid, count };
        sendGrid();
      },
      pause,
      seek,
      reset() {
        pause();
        seek(0);
      },
      step() {
        pause();
        seek(at + 1 / 60);
      },
      setLevel(level: number) {
        gain.gain.value = levelGain(level);
      },
      setFilter(value: number) {
        const setting = filterSetting(value);
        if (setting.type === "bypass") {
          if (filterInCircuit) {
            node.disconnect(filter);
            filter.disconnect(gain);
            node.connect(gain);
            filterInCircuit = false;
          }
          return;
        }
        filter.type = setting.type;
        filter.frequency.value = setting.frequency;
        if (!filterInCircuit) {
          node.disconnect(gain);
          node.connect(filter);
          filter.connect(gain);
          filterInCircuit = true;
        }
      },
      hold(held: boolean) {
        send({ _tag: held ? "Grab" : "Release" });
      },
      scrub(seconds: number) {
        // A hand can pull a finished record back into the groove. Re-arm its EOF
        // generation at the last sample, even when the device is draining the tail.
        if (finished && seconds < 0) seek((source.length - 1) / source.sampleRate);
        send({ _tag: "Move", seconds });
      },
      /** Audio at the output device's estimated playhead, including hand, filter and gain. */
      read(pcm: Float32Array) {
        return timeline.at(sampleOutput(pcm));
      },
      /** Explicit paused cue or step: inspect source samples at the chosen track position. */
      preview(pcm: Float32Array) {
        const end = Math.floor(at * source.sampleRate);
        for (let i = 0; i < frames; i++) {
          const j = end - frames + i;
          pcm[2 * i] = sourceLeft[j] ?? 0;
          pcm[2 * i + 1] = sourceRight[j] ?? 0;
        }
        return at;
      },
    };
  });

export type Track = Effect.Success<ReturnType<typeof makeTrack>>;
/**
 * Opens a track that will arrive in pieces, on room for all of it from `roomFor`. It is
 * silent until its first piece comes, and each `append` gives it the next.
 */
export const openArrivingTrack = (
  context: AudioContext,
  room: Decoded,
  destination: AudioNode = context.destination,
  beats?: AudioNode,
) => makeTrack(room, false, "pieces").pipe(Effect.provide(liveAudio(context, destination, beats)));

export const openTrack = (
  context: AudioContext,
  buffer: Decoded,
  destination: AudioNode = context.destination,
  beats?: AudioNode,
  complete = true,
) => makeTrack(buffer, complete).pipe(Effect.provide(liveAudio(context, destination, beats)));
