import { Effect, Newtype } from "effect";
import {
  colourSetting,
  echoDamping,
  echoDelay,
  echoFeedback,
  echoReturn,
  gateCurve,
  type Colour,
} from "./colour";
import { levelGain, TrackFailure } from "./local-track";
import { outputPcm, outputTime, type OutputClock } from "./output-pcm";

type Deck = "A" | "B";
type Band = "low" | "mid" | "high";
const unit = (value: number) => Math.max(0, Math.min(1, value));
const decibels = (value: number) => Math.max(-24, Math.min(12, value));
const gains = (value: number) => {
  const x = unit(value);
  return [
    x === 1 ? 0 : Math.cos((x * Math.PI) / 2),
    x === 0 ? 0 : Math.sin((x * Math.PI) / 2),
  ] as const;
};

const rampSeconds = 0.005;
// A tempo this much off the echo's leaves it where it is: the beat found wanders by
// hundredths of a BPM through a track. A real change glides over about this long.
const retimeAbove = 0.002;
const glideSeconds = 0.05;

// A render head can be many milliseconds ahead of the speaker. Preserve the control
// history so a reversal on screen follows its audible ramp, even across device latency.
function crossfaderHistory() {
  const capacity = 512;
  const time = new Float64Array(capacity),
    from = new Float64Array(capacity),
    to = new Float64Array(capacity);
  let count = 0;
  function at(t: number) {
    for (let i = count - 1; i >= Math.max(0, count - capacity); i--) {
      const j = i % capacity,
        age = t - time[j]!;
      if (age >= 0) return from[j]! + (to[j]! - from[j]!) * unit(age / rampSeconds);
    }
    return count >= capacity ? from[count % capacity]! : 0;
  }
  return {
    at,
    record(t: number, value: number) {
      const j = count % capacity;
      from[j] = at(t);
      time[j] = t;
      to[j] = unit(value);
      count++;
    },
  };
}

/** The caller owns the 48 kHz context. The scope owns just the mixer graph and its routing. */
export const openDjMixer = (context: BaseAudioContext & OutputClock) =>
  Effect.gen(function* () {
    const nodes = yield* Effect.acquireRelease(
      Effect.sync((): AudioNode[] => []),
      (parts) =>
        Effect.sync(() => {
          for (const part of parts) part.disconnect();
        }),
    );
    const own = <N extends AudioNode>(node: N) => {
      nodes.push(node);
      return node;
    };
    const gain = (value = 1) => {
      const node = own(context.createGain());
      node.gain.value = value;
      return node;
    };
    // Reversing a fader during a ramp must continue from its instantaneous value.
    const hold = (param: AudioParam, now: number) => {
      if (typeof param.cancelAndHoldAtTime === "function") {
        param.cancelAndHoldAtTime(now);
      } else {
        const held = param.value;
        param.cancelScheduledValues(now);
        param.setValueAtTime(held, now);
      }
    };
    const ramp = (param: AudioParam, value: number) => {
      const now = context.currentTime;
      hold(param, now);
      param.linearRampToValueAtTime(value, now + rampSeconds);
    };
    const stereoTap = (source: AudioNode) => {
      const split = own(context.createChannelSplitter(2));
      const left = own(context.createAnalyser()),
        right = own(context.createAnalyser());
      source.connect(split);
      split.connect(left, 0);
      split.connect(right, 1);
      return outputPcm(context, left, right);
    };
    const biquad = (type: BiquadFilterType, frequency: number) => {
      const node = own(context.createBiquadFilter());
      node.type = type;
      node.frequency.value = frequency;
      node.gain.value = 0;
      node.Q.value = type === "peaking" ? 0.8 : Math.SQRT1_2;
      return node;
    };
    const graph = yield* Effect.try({
      try: () => {
        if (context.sampleRate !== 48000)
          throw new RangeError("DJ mixer requires a 48 kHz audio context");
        const master = gain();
        master.connect(context.destination);
        const readMaster = stereoTap(master);
        const pfl = gain(),
          monitorMaster = gain(0),
          headphones = gain();
        pfl.connect(headphones);
        master.connect(monitorMaster);
        monitorMaster.connect(headphones);
        const split = own(context.createChannelSplitter(2));
        const cueOutput = own(context.createChannelMerger(4));
        headphones.connect(split);
        split.connect(cueOutput, 0, 2);
        split.connect(cueOutput, 1, 3);
        // The private bus is disconnected until the destination accepts four discrete channels.
        const channel = (fade: number) => {
          const trim = gain(),
            eqDry = gain(),
            eqWet = gain(0),
            eqOut = gain();
          const low = biquad("lowshelf", 250),
            mid = biquad("peaking", 1200),
            high = biquad("highshelf", 4000);
          trim.connect(eqDry);
          eqDry.connect(eqOut);
          trim.connect(low);
          low.connect(mid);
          mid.connect(high);
          high.connect(eqWet);
          eqWet.connect(eqOut);
          const dry = gain(),
            lowWet = gain(0),
            highWet = gain(0),
            filtered = gain();
          const lowpass = biquad("lowpass", 20000),
            highpass = biquad("highpass", 20);
          eqOut.connect(dry);
          dry.connect(filtered);
          eqOut.connect(lowpass);
          lowpass.connect(lowWet);
          lowWet.connect(filtered);
          eqOut.connect(highpass);
          highpass.connect(highWet);
          highWet.connect(filtered);
          // The colour's effects follow the filter, ahead of the level and its tap, so the
          // deck's picture sees them too. The gate's gain is its steady part, 1 less its
          // depth, plus the depth of the deck's beat run through the gate's shape. At no
          // depth it is exactly 1, and the channel exactly as the filter left it.
          const gate = gain(),
            beats = gain(),
            depth = gain(0),
            shape = own(context.createWaveShaper());
          shape.curve = gateCurve();
          beats.connect(shape);
          shape.connect(depth);
          depth.connect(gate.gain);
          filtered.connect(gate);
          // The echo is fed only while its knob is turned. Closing the feed leaves what is
          // already in the delay to ring out through its darkening feedback.
          const send = gain(0),
            delay = own(context.createDelay(2)),
            damping = biquad("lowpass", echoDamping),
            feedback = gain(echoFeedback),
            echoed = gain(echoReturn),
            coloured = gain();
          delay.delayTime.value = echoDelay(0.5);
          gate.connect(send);
          send.connect(delay);
          delay.connect(damping);
          damping.connect(feedback);
          feedback.connect(delay);
          delay.connect(echoed);
          gate.connect(coloured);
          echoed.connect(coloured);
          const cue = gain(0),
            level = gain(),
            cross = gain(fade);
          coloured.connect(cue);
          cue.connect(pfl);
          coloured.connect(level);
          const read = stereoTap(level);
          level.connect(cross);
          cross.connect(master);
          return {
            trim,
            cue,
            level,
            cross,
            read,
            eqDry,
            eqWet,
            eq: { low, mid, high },
            eqDb: { low: 0, mid: 0, high: 0 },
            dry,
            lowWet,
            highWet,
            lowpass,
            highpass,
            beats,
            gate,
            depth,
            send,
            delay,
            colour: "Filter" as Colour,
            knob: 0,
            echoTime: undefined as number | undefined,
          };
        };
        return {
          master,
          readMaster,
          pfl,
          monitorMaster,
          headphones,
          cueOutput,
          A: channel(1),
          B: channel(0),
        };
      },
      catch: (error) => new TrackFailure({ message: String(error) }),
    });
    const destination = context.destination;
    let restore: { channels: number; interpretation: ChannelInterpretation } | undefined;
    function disableHeadphones() {
      if (!restore) return;
      // Remove the private output before the browser can down-mix a stereo route.
      graph.cueOutput.disconnect();
      const previous = restore;
      restore = undefined;
      try {
        destination.channelCount = Math.min(previous.channels, destination.maxChannelCount);
        destination.channelInterpretation = previous.interpretation;
      } catch {
        // The old destination can already be gone. The private bus is disconnected.
      }
    }
    const devices = globalThis.navigator?.mediaDevices;
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        context.addEventListener("sinkchange", disableHeadphones);
        devices?.addEventListener("devicechange", disableHeadphones);
      }),
      () =>
        Effect.sync(() => {
          context.removeEventListener("sinkchange", disableHeadphones);
          devices?.removeEventListener("devicechange", disableHeadphones);
          disableHeadphones();
        }),
    );
    function headphonesEnabled() {
      if (
        destination.channelCount !== 4 ||
        destination.maxChannelCount < 4 ||
        destination.channelInterpretation !== "discrete"
      )
        disableHeadphones();
      return restore !== undefined;
    }
    const history = crossfaderHistory();
    // The knob's filter and its colour's effect, from where the knob is and the colour.
    function applyKnob(deck: Deck) {
      const ch = graph[deck],
        { filter: setting, echo, gate } = colourSetting(ch.colour, ch.knob);
      if (setting.type !== "bypass") ramp(ch[setting.type].frequency, setting.frequency);
      ramp(ch.dry.gain, setting.type === "bypass" ? 1 : 0);
      ramp(ch.lowWet.gain, setting.type === "lowpass" ? 1 : 0);
      ramp(ch.highWet.gain, setting.type === "highpass" ? 1 : 0);
      ramp(ch.send.gain, echo);
      ramp(ch.gate.gain, 1 - gate);
      ramp(ch.depth.gain, gate);
    }
    return {
      inputs: { A: graph.A.trim, B: graph.B.trim },
      /** Where each deck sends how far into its beat its needle is, for the gate. */
      beats: { A: graph.A.beats, B: graph.B.beats },
      crossfaderAtOutput: () => history.at(Newtype.value(outputTime(context))),
      setCrossfader(value: number) {
        if (!Number.isFinite(value)) return;
        const [a, b] = gains(value);
        history.record(context.currentTime, value);
        ramp(graph.A.cross.gain, a);
        ramp(graph.B.cross.gain, b);
      },
      setLevel(deck: Deck, value: number) {
        if (Number.isFinite(value)) ramp(graph[deck].level.gain, levelGain(value));
      },
      setTrim(deck: Deck, db: number) {
        if (Number.isFinite(db)) ramp(graph[deck].trim.gain, 10 ** (decibels(db) / 20));
      },
      setEq(deck: Deck, band: Band, db: number) {
        if (!Number.isFinite(db)) return;
        const ch = graph[deck];
        ch.eqDb[band] = decibels(db);
        const wet = Object.values(ch.eqDb).some((value) => value !== 0);
        ramp(ch.eq[band].gain, ch.eqDb[band]);
        ramp(ch.eqDry.gain, wet ? 0 : 1);
        ramp(ch.eqWet.gain, wet ? 1 : 0);
      },
      setFilter(deck: Deck, value: number) {
        if (!Number.isFinite(value)) return;
        graph[deck].knob = value;
        applyKnob(deck);
      },
      /** What the deck's filter knob adds as it turns: nothing more, an echo or a gate. */
      setColour(deck: Deck, colour: Colour) {
        graph[deck].colour = colour;
        applyKnob(deck);
      },
      /**
       * The length of the deck's beat as it plays now, in seconds, which times its echo. The
       * first is taken at once; a later one glides there, so a ringing tail bends, not clicks.
       */
      setBeat(deck: Deck, seconds: number) {
        if (!(seconds > 0 && Number.isFinite(seconds))) return;
        const ch = graph[deck],
          time = echoDelay(seconds),
          param = ch.delay.delayTime;
        if (ch.echoTime === undefined) param.value = time;
        else if (Math.abs(time / ch.echoTime - 1) < retimeAbove) return;
        else {
          hold(param, context.currentTime);
          param.setTargetAtTime(time, context.currentTime, glideSeconds);
        }
        ch.echoTime = time;
      },
      setMaster(value: number) {
        if (Number.isFinite(value)) ramp(graph.master.gain, levelGain(value));
      },
      setCue(deck: Deck, selected: boolean) {
        ramp(graph[deck].cue.gain, selected ? 1 : 0);
      },
      setCueMix(value: number) {
        if (!Number.isFinite(value)) return;
        const [pfl, master] = gains(value);
        ramp(graph.pfl.gain, pfl);
        ramp(graph.monitorMaster.gain, master);
      },
      setCueLevel(value: number) {
        if (Number.isFinite(value)) ramp(graph.headphones.gain, levelGain(value));
      },
      enableHeadphones() {
        if (headphonesEnabled()) return true;
        if (destination.maxChannelCount < 4) return false;
        restore = {
          channels: destination.channelCount,
          interpretation: destination.channelInterpretation,
        };
        try {
          destination.channelInterpretation = "discrete";
          destination.channelCount = 4;
          if (!headphonesEnabled()) return false;
          graph.cueOutput.connect(destination);
          return true;
        } catch {
          disableHeadphones();
          return false;
        }
      },
      disableHeadphones,
      headphonesEnabled,
      readDeck: (deck: Deck, pcm: Float32Array) => Newtype.value(graph[deck].read(pcm)),
      readMaster: (pcm: Float32Array) => Newtype.value(graph.readMaster(pcm)),
    };
  });

export type DjMixer = Effect.Success<ReturnType<typeof openDjMixer>>;
