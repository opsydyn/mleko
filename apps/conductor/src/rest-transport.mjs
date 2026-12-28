// Closed factory for the offline player. No clip data is copied out of the
// decoded recording, and no answer is selected by the detector itself.
export function createRestTransport(context, { onHit, onEnded } = {}) {
  const master = context.createGain(), guard = context.createDynamicsCompressor();
  let volume = 0.65, muted = false;
  master.gain.value = volume;
  guard.threshold.value = -2;
  guard.knee.value = 1;
  guard.ratio.value = 15;
  guard.attack.value = 0.002;
  guard.release.value = 0.08;
  master.connect(guard).connect(context.destination);

  let buffer, grid, config, track, held = 0, origin = 0;
  let playTicket = 0, tapTicket = 0;
  const maxArmed = 32;
  const selections = new Set(), voices = new Set();
  const duration = () => buffer?.duration ?? 0;
  const position = () => track
    ? Math.min(track.end, Math.max(held, context.currentTime - origin)) : held;

  function start(when, offset, length, level, gap, kind) {
    const node = context.createBufferSource(), envelope = context.createGain();
    const voice = { node, envelope, when, gap, kind };
    node.buffer = buffer;
    const gain = envelope.gain;
    gain.setValueAtTime(0, when);
    gain.linearRampToValueAtTime(level, when + Math.min(0.002, length / 5));
    gain.setValueAtTime(level, when + length - Math.min(0.015, length / 3));
    gain.linearRampToValueAtTime(0, when + length);
    node.connect(envelope).connect(master);
    node.onended = () => {
      node.disconnect();
      envelope.disconnect();
      voices.delete(voice);
      clearTimeout(voice.timer);
      if (track === voice) {
        held = track.end;
        track = null;
        silence();
        onEnded?.();
      }
    };
    node.start(when, offset, length);
    return voice;
  }

  function stop(voice) {
    clearTimeout(voice.timer);
    voices.delete(voice);
    const now = context.currentTime;
    if (voice.when >= now) {
      voice.node.stop(now);
      voice.node.disconnect();
      voice.envelope.disconnect();
      return;
    }
    // Active sounds get a short click-free release. Muting future slots
    // cancels their nodes entirely, including during the transport pre-roll.
    const gain = voice.envelope.gain;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0, now, 0.003);
    voice.node.stop(now + 0.015);
  }

  function silence() {
    tapTicket++;
    for (const voice of voices) stop(voice);
  }

  function clear() {
    silence();
    selections.clear();
  }

  function usable(gap) {
    return buffer && gap && gap.sourceTime >= 0 && gap.sourceTime < gap.time &&
      gap.time < duration() && Number.isFinite(gap.time) && Number.isFinite(gap.sourceTime);
  }

  // The clip length follows beats at the remembered hit. The start is the
  // detector's precise onset rather than a quantized beat approximation.
  function sound(gap, kind) {
    if (muted || !usable(gap) || !config.gain) return false;
    const auto = kind === 'armed';
    const at = auto ? origin + gap.time : context.currentTime + 0.004;
    if (auto && (!track || gap.time < held || at < context.currentTime)) return false;
    if (auto && track.soloTime != null && gap.time !== track.soloTime) return false;
    const offset = gap.sourceTime;
    const end = grid.secondsAt(grid.beatAt(offset) + config.length);
    const length = Math.min(end - offset, gap.time - offset,
      auto ? track.end - gap.time : Infinity);
    if (!(length > 0)) return false;
    if (!auto) {
      const manual = [...voices].filter(v => v.kind !== 'armed');
      if (manual.length >= 8) stop(manual[0]);
    }
    const voice = start(at, offset, length, config.gain, gap, kind);
    voices.add(voice);
    if (kind === 'tap') onHit?.(gap, kind, position());
    // Only the visual feedback waits on a timer. Web Audio already has the
    // sample, at its exact timestamp even during a long rendering frame.
    if (auto && onHit) {
      const notify = () => {
        if (!voices.has(voice)) return;
        const wait = at - context.currentTime;
        if (wait > 0) voice.timer = setTimeout(notify, Math.max(4, wait * 1000));
        else onHit(gap, kind, gap.time);
      };
      notify();
    }
    return true;
  }

  async function manual(gap, kind) {
    if (muted || !usable(gap) || !config.gain) return false;
    const ticket = tapTicket;
    if (context.state !== 'running') await context.resume();
    return ticket === tapTicket && sound(gap, kind);
  }

  function arm(gap, enabled = true) {
    if (enabled && selections.size < maxArmed && usable(gap) && !selections.has(gap)) {
      selections.add(gap);
      if (track) sound(gap, 'armed');
    } else if (!enabled && selections.delete(gap)) {
      for (const v of voices) if (v.kind === 'armed' && v.gap === gap) stop(v);
    }
    return selections.has(gap);
  }

  function begin(end = duration(), soloTime = null) {
    const when = context.currentTime + 0.024;
    origin = when - held;
    track = start(when, held, end - held, 1);
    track.end = end;
    track.soloTime = soloTime;
    for (const gap of selections) sound(gap, 'armed');
  }

  async function play() {
    if (!buffer) return false;
    if (track) return true;
    const ticket = ++playTicket;
    if (context.state !== 'running') await context.resume();
    if (ticket !== playTicket) return false;
    if (held >= duration()) held = 0;
    begin();
    return true;
  }

  // Preview always stops on the audio clock. Only the selected answer is
  // allowed through so another armed cue cannot mask the comparison.
  async function preview(gap, from, until) {
    if (!usable(gap) || !(from >= 0 && from < gap.time && until > gap.time)) return false;
    pause();
    const ticket = ++playTicket;
    if (context.state !== 'running') await context.resume();
    if (ticket !== playTicket) return false;
    held = from;
    begin(Math.min(until, duration()), gap.time);
    return true;
  }

  function pause() {
    playTicket++;
    silence();
    held = position();
    if (track) stop(track);
    track = null;
  }

  function seek(seconds) {
    if (!buffer || !Number.isFinite(seconds)) return;
    const resume = !!track;
    pause();
    held = Math.min(duration(), Math.max(0, seconds));
    if (resume && held < duration()) begin();
  }

  function reset() {
    pause();
    selections.clear();
    held = 0;
    buffer = grid = config = null;
  }

  function configure(timeline, settings) {
    if (typeof timeline?.beatAt !== 'function' || typeof timeline?.secondsAt !== 'function' ||
        !Number.isFinite(settings?.length) || settings.length < 0.125 || settings.length > 2 ||
        !Number.isFinite(settings?.gain) || settings.gain < 0 || settings.gain > 1)
      throw RangeError('Invalid Rest answer settings');
    clear();
    grid = timeline;
    config = { length: settings.length, gain: settings.gain };
  }

  function load(audio, timeline, settings) {
    if (!Number.isFinite(audio?.duration) || audio.duration <= 0)
      throw RangeError('Expected a decoded recording');
    configure(timeline, settings);
    pause();
    held = 0;
    buffer = audio;
  }

  return {
    load, configure, reset, play, preview, pause, seek, arm, clear, maxArmed,
    get previewing() { return track?.soloTime != null; },
    armed: gap => selections.has(gap),
    audition: gap => manual(gap, 'audition'),
    tap: gap => manual(gap, 'tap'),
    get playing() { return !!track; },
    get ended() { return !!buffer && !track && held >= duration(); },
    get count() { return selections.size; },
    get time() { return position(); },
    get duration() { return duration(); },
    get volume() { return volume; },
    set volume(value) {
      if (!Number.isFinite(value)) return;
      volume = Math.max(0, Math.min(1, value));
      master.gain.setTargetAtTime(volume, context.currentTime, 0.008);
    },
    get muted() { return muted; },
    set muted(value) {
      if (muted === !!value) return;
      muted = !!value;
      if (muted) silence();
      else if (track) for (const gap of selections) sound(gap, 'armed');
    },
  };
}
