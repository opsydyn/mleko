// The style and scene editors use the same checked score and the same grid.
// A draft's immutable program never occupies the running score's render slots.
export function createMotionClock(wasm, reserve, refreshViews, styleClock) {
  const sources = new WeakMap(),
    cache = new WeakMap();
  const program = reserve(Float64Array, 641),
    times = reserve(Float64Array, 192);
  const frame = reserve(Float64Array, 43);
  let live;
  const actions = ['', 'show', 'morph', 'explode', 'reassemble', 'abstract'];
  const units = ['s', '', '', '', 'beat', 'bar', 'phrase', 'buildup', 'drop', 'breakdown'];
  function compile(record, wire, actors) {
    const n = wire[1328];
    if (!n) return;
    if (!Number.isInteger(n) || n < 1 || n > 64) throw Error('Unsupported motion record');
    const data = wire.slice(1328, 1329 + 10 * n);
    record.motionActors = Object.freeze([...actors]);
    record.motion = Object.freeze(
      Array.from({ length: n }, (_, i) => {
        const [type, pos, bias, action, actor, over, length, value, count, spread] =
          data.subarray(i * 10 + 1, i * 10 + 11);
        const kind = actions[action];
        if (kind === 'morph' && spread && !record.dynamics) {
          const value = spread - 1;
          record.dynamics = Object.freeze({
            inertia: (value % 1001) / 1000,
            damping: (Math.floor(value / 1001) % 1001) / 1000,
            spring: Math.floor(value / 1002001) / 1000,
            acceleration: 'continuous',
          });
        }
        if (!kind || (kind !== 'abstract' && !actors[actor]))
          throw Error('Invalid motion target');
        return Object.freeze({
          unit: units[type],
          ...(type < 7 ? { time: pos } : { occurrence: pos || 'last', offset: bias }),
          kind,
          ...(kind === 'abstract' ? { to: value } : { target: actors[actor] }),
          ...(kind === 'show' ? {} : { over, durationUnit: units[length] }),
          ...(kind === 'morph' ? { twist: value } : {}),
          ...(kind === 'morph' && count ? { momentum: count === 1 ? 'carry' : 'reset' } : {}),
          ...(kind === 'explode' ? { count, spread } : {}),
        });
      })
    );
    sources.set(record, data);
  }

  function resolve(score) {
    const data = sources.get(score);
    if (!data) return null;
    const grid = styleClock.resolve(score);
    if (cache.has(grid)) return cache.get(grid);
    const [ptr, size] = grid.bindClock();
    live = null;
    program.view.set(data);
    const n = wasm.mleko_motion_resolve(
      program.ptr,
      data.length,
      ptr,
      size,
      times.ptr,
      times.size
    );
    if (n !== data[0]) throw Error('Invalid 3D motion clock');
    const resolved = times.view.slice(0, n * 3);
    const entries = score.motion.map((row, index) => {
      const [at, beat, duration] = resolved.subarray(index * 3, index * 3 + 3);
      return {
        index,
        time: at < 0 ? null : at,
        beat: at < 0 ? null : beat,
        duration,
        end: at < 0 ? null : grid.timeline.secondsAt(beat + duration),
        lane: row.kind === 'abstract' ? 'abstract' : 'shape',
        status: at < 0 ? ['missing', 'early', 'late'][-at - 1] : 'key',
      };
    });
    for (const e of entries) {
      if (e.time == null) continue;
      if (
        entries.some(
          (later) =>
            later.index > e.index &&
            later.lane === e.lane &&
            later.time != null &&
            Math.abs(e.time - later.time) < 1e-8
        )
      )
        e.status = 'shadowed';
    }
    const timeline = Object.freeze({
      ...grid.timeline,
      entries: Object.freeze(entries.map(Object.freeze)),
    });
    // Never trace a trail through a deliberate hard cut.
    const cuts = entries
      .filter((e) => e.status === 'key' && score.motion[e.index].kind === 'show')
      .map((e) => e.time);
    const carry = score.motion.some((row) =>
      row.momentum === 'carry' || (score.dynamics && row.kind === 'morph' && row.momentum !== 'reset'));
    const output = { data, resolved, timeline, cuts, carry, bindClock: grid.bindClock };
    cache.set(grid, output);
    return output;
  }
  function apply(score, time, base, initial) {
    const rec = resolve(score);
    const { data, resolved, timeline } = rec;
    const beat = timeline.beatAt(time);
    refreshViews();
    if (live !== rec) {
      program.view.set(data);
      times.view.set(resolved);
      live = rec;
    }
    const sequence = score.swarm.timeline;
    const [clock, width] = rec.bindClock();
    function sample(at) {
      const n = wasm.mleko_motion_at_time(
        program.ptr,
        data.length,
        times.ptr,
        resolved.length,
        clock,
        width,
        at,
        sequence.start,
        initial,
        frame.ptr,
        frame.size
      );
      if (n !== frame.size) throw Error('Invalid adaptive scene pose');
    }
    sample(time);
    const [
      id,
      next,
      phase,
      flight,
      member,
      count,
      spread,
      twist,
      arc,
      shape,
      progress,
      amount,
      veil,
      abstractProgress,
    ] = frame.view;
    const { forms } = score.swarm;
    const cue = base.cue;
    cue.motionIndex = shape;
    cue.abstractIndex = veil;
    cue.abstractProgress = abstractProgress;
    if (veil >= 0) cue.abstract = amount;
    if (shape >= 0) {
      const row = score.motion[shape];
      // Snapshot before reusing the native output slot. The trail is another
      // clock sample, so scrubbing and live playback see the same path.
      const snapshot = () => Array.from(frame.view.subarray(14, 14 + forms.length));
      const weights = snapshot();
      const velocity = Array.from(frame.view.subarray(22, 22 + forms.length));
      const [twistVelocity, arcVelocity, flightVelocity] = frame.view.subarray(30);
      const acceleration = Array.from(frame.view.subarray(33, 33 + forms.length));
      const [twistAcceleration, flightAcceleration] = frame.view.subarray(41);
      let tailWeights = weights;
      if (arc > 0) {
        // A fixed delay keeps the tail moving smoothly through tempo
        // changes. Never cross a hard cut. Legacy scores use one beat.
        let earlier = rec.carry ? time - 0.36 : timeline.secondsAt(beat - 1);
        for (const cut of rec.cuts) if (cut <= time) earlier = Math.max(earlier, cut);
        sample(earlier);
        tailWeights = snapshot();
      }
      Object.assign(base, {
        weights,
        velocity,
        acceleration,
        tailWeights,
        index: id,
        next,
        source: forms[id],
        target: forms[next],
        phase,
        flight,
      });
      Object.assign(cue, {
        kind: row.kind,
        momentum: row.momentum ?? (score.dynamics && row.kind === 'morph' ? 'carry' : undefined),
        twistAcceleration,
        flightAcceleration,
        smoothArc: rec.carry,
        twistVelocity,
        arcVelocity,
        flightVelocity,
        index: shape,
        progress,
        twist,
        arc,
        at: time,
        over: timeline.entries[shape].duration,
        member: member >= 0 ? forms[member] : null,
        count,
        spread,
      });
    }
    return base;
  }
  return { compile, resolve, apply };
}
