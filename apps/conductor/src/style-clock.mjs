// Resolve once per checked score and recording, outside the render loop.
// The compiler's order stays intact for source editing. Only the private
// evaluator copy is sorted by the seconds returned by Blood.
export function createStyleClock(wasm, reserve, refreshViews, sections) {
  const keys = [
    's',
    null,
    null,
    null,
    'beat',
    'bar',
    'phrase',
    'buildup',
    'drop',
    'breakdown',
  ];
  const kinds = ['at', 'buildup', 'drop', 'breakdown'];
  const curves = ['linear', 'smooth', 'hold'];
  const rows = new WeakMap();
  const scratch = reserve(Float64Array, 604),
    output = reserve(Float64Array, 67);
  let region = reserve(Float64Array, 256),
    installed;
  let cache = new WeakMap(),
    map;
  function reset(next) {
    map = next;
    cache = new WeakMap();
    installed = null;
  }
  function compile(record, wire) {
    const n = wire[720];
    if (wire[1324]) {
      const [beats, bars, origin, tempo] = wire.subarray(1324);
      record.grid = Object.freeze({
        beats,
        bars,
        origin: origin < 0 ? 'auto' : origin,
        ...(tempo ? { tempo } : {}),
      });
    }
    if (!n) return;
    if (!Number.isInteger(n) || n < 1 || n > 67) throw Error('Unsupported style program');
    const program = wire.slice(720, 721 + 9 * n);
    rows.set(record, program);
    record.styles = Object.freeze(
      Array.from({ length: n }, (_, i) => {
        const [k, value, trance, techno, metal, neutral, amount, a, b] = program.subarray(
          1 + 9 * i
        );
        const mix = { trance, techno, metal, neutral, amount };
        if (k >= 1 && k <= 3)
          return Object.freeze({ ...mix, kind: kinds[k], attack: a, release: b });
        const anchor =
          k >= 7
            ? { unit: keys[k], occurrence: value || 'last', offset: b }
            : { time: value, ...(k ? { unit: keys[k] } : {}) };
        return Object.freeze({ ...mix, kind: 'at', ...anchor, curve: curves[a] });
      })
    );
  }
  function install(clock) {
    refreshViews();
    if (clock === installed) return;
    if (clock.length > region.size)
      region = reserve(Float64Array, 2 ** Math.ceil(Math.log2(clock.length)));
    region.view.set(clock);
    installed = clock;
  }
  function build(score) {
    const events = sections(score);
    const grid = score.grid ?? { beats: 4, bars: 8, origin: 'auto' };
    const origin = grid.origin === 'auto' ? (map?.grid?.origin ?? 0) : grid.origin;
    const bpm = grid.tempo || map?.grid?.bpm || map?.tempo || events[0]?.bpm || 120;
    // Keep detected section boundaries even when the tempo is pinned.
    // The scan's stable tempo changes take priority over isolated BPM readings.
    const marks = new Map();
    if (!grid.tempo)
      for (const e of map?.grid?.changes ?? []) marks.set(e.time, { tempo: e.bpm, kind: 0 });
    for (const e of events)
      marks.set(e.time, {
        tempo: marks.get(e.time)?.tempo ?? (!map?.grid && !grid.tempo ? e.bpm : null),
        kind: kinds.indexOf(e.kind),
      });
    const clock = new Float64Array(4 + 3 * marks.size);
    clock.set([origin, grid.beats, grid.bars, bpm]);
    let cursor = 4,
      tempo = bpm;
    for (const [time, m] of [...marks].sort((a, b) => a[0] - b[0])) {
      tempo = m.tempo ?? tempo;
      clock.set([time, tempo, m.kind], cursor);
      cursor += 3;
    }
    function position(value, mode) {
      install(clock);
      const result = wasm.mleko_grid_position(region.ptr, clock.length, value, mode);
      if (!Number.isFinite(result) || result < -1e25)
        throw RangeError('Invalid musical position');
      return result;
    }
    const beatAt = (seconds) => position(seconds, 0);
    const secondsAt = (beats) => position(beats, 1);
    function tempoAt(seconds) {
      let lo = 0,
        hi = marks.size;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (clock[4 + mid * 3] <= seconds) lo = mid + 1;
        else hi = mid;
      }
      return lo ? clock[5 + (lo - 1) * 3] : bpm;
    }
    const source = rows.get(score);
    const adaptive = !!score.motion || !!score.grid || score.styles?.some((r) => r.unit);
    const entries = [];
    let program = source;
    if (source) {
      if (adaptive) {
        install(clock);
        scratch.view.set(source);
        const n = wasm.mleko_style_resolve(
          scratch.ptr,
          source.length,
          region.ptr,
          clock.length,
          output.ptr,
          output.size
        );
        if (n !== source[0]) throw Error('Invalid adaptive style program or recording clock');
      }
      const reasons = ['missing', 'early', 'late', 'reaction'];
      const ordered = [],
        reactions = [];
      for (const [index, row] of score.styles.entries()) {
        const second = adaptive ? output.view[index] : row.kind === 'at' ? row.time : -4;
        const entry = {
          index,
          time: second >= 0 ? second : null,
          status: second >= 0 ? 'key' : reasons[-second - 1],
        };
        entries.push(entry);
        if (second >= 0) ordered.push(entry);
        if (entry.status === 'reaction') reactions.push(entry);
      }
      if (adaptive) {
        ordered.sort((a, b) => a.time - b.time || a.index - b.index);
        // Equivalent bar, beat or section coordinates can coincide only on
        // some recordings. Last source row wins and both remain editable.
        const live = [];
        for (const entry of ordered) {
          const prior = live.at(-1);
          if (prior && entry.time - prior.time < 1e-8) {
            const loser = prior.index > entry.index ? entry : live.pop();
            loser.status = 'shadowed';
            if (loser === entry) continue;
          }
          live.push(entry);
        }
        live.push(...reactions);
        program = live.length ? new Float64Array(1 + 9 * live.length) : null;
        if (program) {
          program[0] = live.length;
          live.forEach((entry, i) => {
            const dst = 1 + 9 * i,
              src = 1 + 9 * entry.index;
            program.set(source.subarray(src, src + 9), dst);
            if (entry.status === 'key') {
              program[dst] = 0;
              program[dst + 1] = entry.time;
              program[dst + 8] = 0;
            }
          });
        }
      }
    }
    const timeline = Object.freeze({
      entries: Object.freeze(entries.map(Object.freeze)),
      beats: grid.beats,
      bars: grid.bars,
      origin,
      bpm,
      confidence: map?.grid?.confidence ?? 0,
      adaptive: !!adaptive,
      beatAt,
      secondsAt,
      tempoAt,
    });
    return {
      program,
      timeline,
      bindClock() {
        install(clock);
        return [region.ptr, clock.length];
      },
    };
  }
  function resolve(score) {
    if (!cache.has(score)) cache.set(score, build(score));
    return cache.get(score);
  }
  return { compile, reset, resolve };
}
