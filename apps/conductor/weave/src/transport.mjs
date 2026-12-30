// The source clock and monitor are independent. Changing a monitor mix
// only touches four gain ramps and never reschedules the source.
export function createTransport(
  analysis,
  weave,
  notifyEnded,
  makeContext = () => new AudioContext({ latencyHint: 'interactive' })
) {
  let context,
    splitter,
    gates,
    active = null,
    full = null,
    selected = 'stereo',
    generation = 0;
  function route(mode, rampMs = 0) {
    const weights = analysis.matrix(mode);
    selected = mode;
    if (!context) return;
    const now = context.currentTime;
    gates.forEach((g, i) => {
      const p = g.gain;
      // Anchor the new ramp in the current render quantum, even on
      // engines that retain a previous automation point after cancellation.
      const level = p.value;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now);
      else p.cancelScheduledValues(now);
      p.setValueAtTime(level, now);
      if (rampMs > 0) p.linearRampToValueAtTime(weights[i], now + rampMs / 1000);
      else p.setValueAtTime(weights[i], now);
    });
  }
  function init() {
    if (!context) {
      context = makeContext();
      splitter = context.createChannelSplitter(2);
      const merge = context.createChannelMerger(2);
      gates = Array.from({ length: 4 }, (_, i) => {
        const gain = context.createGain();
        splitter.connect(gain, i % 2);
        gain.connect(merge, 0, i >> 1);
        return gain;
      });
      merge.connect(context.destination);
      route(selected);
    }
    if (context.state === 'suspended' || context.state === 'interrupted') return context.resume();
    return Promise.resolve();
  }
  function stop() {
    generation++;
    const old = active;
    active = null;
    if (!old) return;
    const now = context.currentTime;
    old.volume.gain.cancelScheduledValues(now);
    old.volume.gain.setTargetAtTime(0, now, 0.0018);
    old.node.stop(now + 0.012);
  }
  function makeBuffer(track, at, n, fadeMs) {
    const buf = context.createBuffer(2, n, track.rate);
    for (let i = 0; i < 2; i++) {
      const channel = buf.getChannelData(i);
      channel.set((i ? track.right : track.left).subarray(at, at + n));
      if (fadeMs) weave.fade(channel, Math.round((track.rate * fadeMs) / 1000));
    }
    return buf;
  }
  function start(track, passage, plan, offset = 0) {
    if (!context) throw Error('Audio is not ready');
    const clip = !!passage;
    let buf;
    if (!clip && full?.track === track) buf = full.buf;
    else if (!clip && track.buffer && track.channels === 2) {
      buf = track.buffer;
    } else {
      buf = makeBuffer(
        track,
        clip ? passage.at : 0,
        clip ? passage.length : track.frames,
        clip ? plan.fade : 0
      );
      if (!clip) full = { track, buf };
    }
    const begin = Math.max(0, Math.min(buf.length - 1, Math.round(offset)));
    const node = context.createBufferSource(),
      volume = context.createGain();
    node.buffer = buf;
    node.loop = clip && plan.loop;
    node.connect(volume).connect(splitter);
    stop();
    const id = ++generation;
    const t = context.currentTime;
    const startRamp = Math.min(0.005, buf.duration * 0.2);
    if (!clip || begin) {
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(1, t + startRamp);
    }
    const voice = { node, volume, t, begin, clip, rate: track.rate, n: buf.length, id };
    node.onended = () => {
      volume.disconnect();
      node.disconnect();
      if (active === voice) {
        active = null;
        notifyEnded(voice.clip);
      }
    };
    node.start(t, begin / track.rate);
    active = voice;
    return id;
  }
  function frame() {
    if (!active) return 0;
    const f = active.begin + Math.floor(Math.max(0, context.currentTime - active.t) * active.rate);
    return active.node.loop ? f % active.n : Math.min(active.n - 1, f);
  }
  return {
    route,
    init,
    start,
    stop,
    frame,
    reset() {
      stop();
      full = null;
    },
    get playing() {
      return !!active;
    },
    get serial() {
      return active?.id ?? 0;
    },
    get monitor() {
      return selected;
    },
    get outputRate() {
      return context?.sampleRate || null;
    },
  };
}
