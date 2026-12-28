// Passage positions and measurements always refer to the unmodified decode.
export function createBank(analysis, discovery) {
  function measure(song, start, length) {
    return analysis.measure(song.left, song.right, start, length);
  }
  function prepare(song, plan, prior = []) {
    const length = Math.min(
      Math.round(song.rate * plan.length),
      Math.max(1, Math.floor(song.frames / 2))
    );
    const starts = analysis.starts(song.frames, song.rate, length / song.rate);
    const suggestions = discovery
      ? discovery.choose(song, plan, length, starts)
      : starts.map((at) => ({ at, kind: 'even' }));
    return suggestions.map((suggestion, i) => {
      const start = Math.min(plan.positions[i] ?? suggestion.at, song.frames - length);
      const old = prior[i];
      const f = old?.at === start && old.length === length ? old : measure(song, start, length);
      const reason = plan.positions[i] === null ? suggestion : { kind: 'manual', at: start };
      if (
        f === old &&
        f.reason?.kind === reason.kind &&
        (f.suggestion === suggestion ||
          (suggestion.kind === 'even' &&
            f.suggestion.kind === 'even' &&
            f.suggestion.at === suggestion.at))
      )
        return f;
      return { ...f, reason, suggestion };
    });
  }
  // The key order is stable across manual placements, even out of time
  // order. Discovery events may be inside the audible passage. Manual and
  // fallback passages use their actual (possibly clamped) starting sample.
  function signals({ left, right, frames, rate, discovery: scan }, items = []) {
    const points = items.map(({ at, length, reason }, index) =>
      Object.freeze({
        key: index + 1,
        time: (reason.event ?? at) / rate,
        start: at / rate,
        length: length / rate,
        kind: reason.kind,
      })
    );
    // Missing analysis (including digital silence) has no style evidence.
    // Use the exact same timeline on a rescore, seek or repeated loop.
    const duration = frames / rate;
    const neutral = {
      other: 1,
      trance: 0,
      techno: 0,
      metal: 0,
      pulse: 0,
      bass: 0,
      width: 0,
      brightness: 0,
    };
    const styles =
      scan?.styles ??
      Object.freeze([
        Object.freeze({ time: 0, ...neutral }),
        Object.freeze({ time: duration, ...neutral }),
      ]);
    let styleTime = -1,
      style;
    function styleAt(seconds) {
      if (!Number.isFinite(seconds)) throw RangeError('Expected a finite playhead in seconds');
      const time = Math.max(0, Math.min(duration, seconds));
      if (time === styleTime) return style;
      // Discovery samples integer seconds, with a possibly shorter final
      // interval. Smoothstep gives both sides of each key a zero slope and
      // keeps the four weights in the same convex mixture.
      const index = Math.min(styles.length - 2, Math.floor(time));
      const a = styles[index],
        b = styles[index + 1];
      const u = (time - a.time) / (b.time - a.time);
      const t = u * u * (3 - 2 * u);
      const mix = (key) => (1 - t) * a[key] + t * b[key];
      styleTime = time;
      style = Object.freeze({
        other: mix('other'),
        trance: mix('trance'),
        techno: mix('techno'),
        metal: mix('metal'),
        pulse: mix('pulse'),
        bass: mix('bass'),
        width: mix('width'),
        brightness: mix('brightness'),
      });
      return style;
    }
    // Measure the same 80 ms window on a seek and during playback. Move
    // the whole window inside the file at each edge, shortening only when
    // the entire track is shorter. A stationary playhead costs no WASM work.
    const length = Math.min(frames, Math.round(rate * 0.08));
    const half = Math.floor(length / 2);
    let prior = -1,
      sample;
    return Object.freeze({
      points: Object.freeze(points),
      styles,
      styleAt,
      sample(seconds) {
        if (!Number.isFinite(seconds))
          throw RangeError('Expected a finite playhead in seconds');
        const at = Math.max(0, Math.min(frames - length, Math.round(seconds * rate) - half));
        if (at !== prior) {
          sample = Object.freeze(analysis.controls(left, right, at, length));
          prior = at;
        }
        return sample;
      },
    });
  }
  // Update just the numeric token of a placed pearl. Ignore comments
  // without changing their offsets in the original UTF-16 source.
  function place(source, plan, index, value) {
    const { placementStart: begin, placementEnd: end } = plan;
    const block = source.slice(begin, end);
    if (plan.positions[index] === null || plan.inheritedPins?.includes(index + 1)) {
      return (
        source.slice(0, begin) +
        'place(' +
        plan.memory +
        ', key: ' +
        (index + 1) +
        ', at: ' +
        value +
        'samples)\n  ' +
        source.slice(begin)
      );
    }
    const clean = block.replace(/#[^\r\n]*/g, (s) => ' '.repeat(s.length));
    for (const match of clean.matchAll(/\bkey\s*:\s*(\d+)\s*,\s*at\s*:\s*(\d+)/g)) {
      if (Number(match[1]) === index + 1) {
        const at = begin + match.index + match[0].length - match[2].length;
        return source.slice(0, at) + value + source.slice(at + match[2].length);
      }
    }
    throw Error('Could not locate the placement in this score.');
  }
  function unplace(source, plan, index) {
    if (plan.inheritedPins?.includes(index + 1))
      throw Error(
        'This pin belongs to the imported score. Move it here or unpin it in the source file.'
      );
    const { placementStart: start, placementEnd: end } = plan;
    const block = source.slice(start, end);
    const clean = block.replace(/#[^\r\n]*/g, (s) => ' '.repeat(s.length));
    for (const m of clean.matchAll(
      /\bplace\s*\(\s*\w+\s*,\s*key\s*:\s*(\d+)\s*,\s*at\s*:\s*\d+\s*samples\s*\)/g
    )) {
      if (Number(m[1]) === index + 1) {
        const at = start + m.index,
          after = at + m[0].length;
        const comments = source.slice(at, after).match(/#[^\r\n]*/g);
        const tail = source.slice(after);
        return (
          source.slice(0, at) +
          (comments ? comments.join('\n  ') + '\n  ' : '') +
          tail.replace(/^[ \t]*\r?\n[ \t]*/, '')
        );
      }
    }
    throw Error('Could not locate the placement in this score.');
  }
  function configure(source, plan, weights) {
    const { discoveryStart: start, discoveryEnd: end } = plan;
    if (!plan.discovery || plan.inheritedDiscovery) {
      const directive =
        'discover(' +
        plan.memory +
        ', beats: ' +
        weights.beats +
        ', transients: ' +
        weights.transients +
        ', width: ' +
        weights.width +
        ')';
      return source.slice(0, start) + directive + '\n  ' + source.slice(start);
    }
    const clean = source.slice(start, end).replace(/#[^\r\n]*/g, (s) => ' '.repeat(s.length));
    for (const m of Array.from(
      clean.matchAll(/\b(beats|transients|width)\s*:\s*(\d+(?:\.\d+)?)/g)
    ).reverse()) {
      const at = start + m.index + m[0].length - m[2].length;
      source = source.slice(0, at) + weights[m[1]] + source.slice(at + m[2].length);
    }
    return source;
  }
  function waveform(song) {
    const { left, right, frames } = song;
    const bins = Math.min(1536, frames),
      peaks = new Float32Array(bins);
    for (let i = 0, j = 0; i < bins; i++) {
      const end = Math.floor(((i + 1) * frames) / bins);
      let high = 0;
      for (; j < end; j++) high = Math.max(high, Math.abs(left[j]), Math.abs(right[j]));
      peaks[i] = high;
    }
    return peaks;
  }
  function csv(song) {
    const fields = [
      'pearl',
      'sample_rate_hz',
      'start_frame',
      'frames',
      'correlation',
      'side_percent',
      'mono_change_db',
      'sample_peak_dbfs',
    ];
    for (const c of ['left', 'right', 'mid', 'side'])
      fields.push(c + '_rms_dbfs', c + '_peak_dbfs');
    fields.push(
      'kind',
      'event_frame',
      'bpm',
      'side_before_pct',
      'side_after_pct',
      'width_span_frames'
    );
    const rows = song.items.map((f, k) => {
      const row = [k + 1, song.rate, f.at, f.length, f.corr, 100 * f.ratio, f.fold, f.peak];
      f.power.forEach((v, i) => row.push(10 * Math.log10(v), 20 * Math.log10(f.peaks[i])));
      const r = f.reason;
      row.push(
        r.kind,
        r.event ?? '',
        r.bpm ?? '',
        r.span ? r.before * 100 : '',
        r.span ? r.after * 100 : '',
        r.span ?? ''
      );
      return row.map((x) => (Number.isNaN(x) ? '' : x)).join(',');
    });
    return [fields.join(','), ...rows].join('\r\n') + '\r\n';
  }
  // IEEE float stereo with a fact chunk. No gain, fade or monitor conversion.
  function wav(song, passage) {
    const frames = passage.length,
      size = frames * 8;
    const out = new ArrayBuffer(size + 58),
      v = new DataView(out);
    let at = 0;
    function id(s) {
      for (const c of s) v.setUint8(at++, c.charCodeAt(0));
    }
    function short(x) {
      v.setUint16(at, x, true);
      at += 2;
    }
    function long(x) {
      v.setUint32(at, x, true);
      at += 4;
    }
    id('RIFF');
    long(50 + size);
    id('WAVEfmt ');
    long(18);
    short(3);
    short(2);
    long(song.rate);
    long(song.rate * 8);
    short(8);
    short(32);
    short(0);
    id('fact');
    long(4);
    long(frames);
    id('data');
    long(size);
    for (let i = passage.at; i < passage.at + frames; i++) {
      v.setFloat32(at, song.left[i], true);
      v.setFloat32(at + 4, song.right[i], true);
      at += 8;
    }
    return out;
  }
  return { measure, prepare, signals, place, unplace, configure, waveform, csv, wav };
}
