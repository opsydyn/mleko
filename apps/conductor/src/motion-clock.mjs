// The style and scene editors use the same checked score and the same grid.
// A draft's immutable program never occupies the running score's render slots.
export function createMotionClock(wasm, reserve, refreshViews, styleClock) {
  const sources = new WeakMap(),
    cache = new WeakMap();
  const program = reserve(Float64Array, 641),
    times = reserve(Float64Array, 192);
  const frame = reserve(Float64Array, 14);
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
        if (!kind || (kind !== 'abstract' && !actors[actor]))
          throw Error('Invalid motion target');
        return Object.freeze({
          unit: units[type],
          ...(type < 7 ? { time: pos } : { occurrence: pos || 'last', offset: bias }),
          kind,
          ...(kind === 'abstract' ? { to: value } : { target: actors[actor] }),
          ...(kind === 'show' ? {} : { over, durationUnit: units[length] }),
          ...(kind === 'morph' ? { twist: value } : {}),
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
    const output = { data, resolved, timeline };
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
    const n = wasm.mleko_motion_at(
      program.ptr,
      data.length,
      times.ptr,
      resolved.length,
      beat,
      sequence.start,
      initial,
      frame.ptr,
      frame.size
    );
    if (n !== frame.size) throw Error('Invalid adaptive scene pose');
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
      Object.assign(base, {
        index: id,
        next,
        source: forms[id],
        target: forms[next],
        phase,
        flight,
      });
      Object.assign(cue, {
        kind: row.kind,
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
