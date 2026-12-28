// Coordinate editing and drawing are both projections of Blood's clock.
// A pointer gesture never converts the authored anchor into absolute seconds.
export function createAnchorEditor({ context, update, commitGrid, select, clock }) {
  const $ = (id) => document.getElementById(id);
  const title = (s) => s[0].toUpperCase() + s.slice(1);
  const snap = $('adSnap'),
    unit = $('adUnit'),
    pick = $('adPick');
  const sections = ['buildup', 'drop', 'breakdown'];
  const round = (x) => +x.toFixed(6);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const digits = (n) => +n.toFixed(3);
  const paused = {
    missing: 'Section missing',
    early: 'Before track start',
    late: 'Beyond 24 hours',
    shadowed: 'Overridden at this time',
  };
  const labels = { beat: 'beats', bar: 'bars', phrase: 'phrases', s: 's' };
  const ratio = (unit, grid) =>
    unit === 'phrase' ? grid.beats * grid.bars : unit === 'bar' ? grid.beats : 1;
  let previousDraft,
    inactive = [];
  function label(r) {
    if (r.kind !== 'at') return 'On ' + r.kind;
    if (!r.unit) return 'Key · ' + clock(r.time, 3);
    if (!r.occurrence) return title(r.unit) + ' ' + r.time;
    const prefix =
      title(r.unit) + ' · ' + (r.occurrence === 'last' ? 'last' : '#' + r.occurrence);
    return (
      prefix + (r.offset ? (r.offset > 0 ? ' +' : ' −') + Math.abs(r.offset) + ' beats' : '')
    );
  }
  function sectionEvent(r) {
    const list = context().sections.filter((e) => e.kind === r.unit);
    return r.occurrence === 'last' ? list.at(-1) : list[r.occurrence - 1];
  }
  function setup() {
    const { grid, doc, draft } = context();
    if (previousDraft !== draft) {
      snap.value = grid.adaptive ? 'beat' : 's';
      previousDraft = draft;
      toggle(false);
    }
    $('adMeter').textContent = grid.beats + ' beats / bar  ·  ' + grid.bars + ' bars / phrase';
    $('adBeats').value = grid.beats;
    $('adBars').value = grid.bars;
    $('adOrigin').value = doc.grid?.origin === 'auto' ? '' : (doc.grid?.origin ?? '');
    $('adBpm').value = doc.grid?.tempo ?? '';
    $('adConfidence').textContent =
      (doc.grid && doc.grid.origin !== 'auto'
        ? 'Manual origin'
        : grid.confidence
          ? 'Estimated pulse · ' + Math.round(grid.confidence * 100) + '% confidence'
          : 'No clear pulse · estimated grid') +
      ' · Beat zero at ' +
      digits(grid.origin) +
      ' s. Clear tempo or beat zero to follow the recording.';
    const empty = !doc.rows.length;
    $('adGrid').disabled = empty;
    if (empty) toggle(false);
    $('adReset').disabled = !doc.grid;
    inactive = grid.entries.filter((e) => paused[e.status]);
    $('adDormant').hidden = !inactive.length;
    $('adDormant').textContent = inactive.length + ' inactive';
    $('adDormant').title = inactive
      .map((e) => label(doc.rows[e.index]) + ' · ' + paused[e.status])
      .join('\n');
  }
  function tick(t) {
    const { grid, doc } = context();
    const label = digits(grid.tempoAt(t)) + ' BPM' + (doc.grid?.tempo ? ' · fixed' : '');
    if ($('adTempo').textContent !== label) $('adTempo').textContent = label;
  }
  function toggle(open) {
    $('adSettings').hidden = !open;
    $('adGrid').setAttribute('aria-expanded', String(open));
  }
  $('adGrid').onclick = () => toggle($('adSettings').hidden);
  $('adDormant').onclick = () =>
    select((inactive.find((e) => e.index > context().index) ?? inactive[0]).index, false);
  $('adReset').onclick = () => commitGrid(null);
  function gridFromControls() {
    const val = (id) => $(id).valueAsNumber;
    return {
      beats: val('adBeats'),
      bars: val('adBars'),
      origin: $('adOrigin').value === '' ? 'auto' : val('adOrigin'),
      ...($('adBpm').value === '' ? {} : { tempo: val('adBpm') }),
    };
  }
  for (const name of ['adBeats', 'adBars', 'adOrigin', 'adBpm']) {
    $(name).onchange = () => commitGrid(gridFromControls());
  }
  $('adHere').onclick = () =>
    commitGrid({ ...gridFromControls(), origin: digits(context().cursor) });

  function inspect() {
    const { grid, index, row: r } = context();
    const entry = grid.entries[index];
    const info = $('adPosition');
    info.textContent = '';
    if (!r || r.kind !== 'at') return;
    info.dataset.state = entry.status;
    const anchored = !!r.occurrence;
    unit.value = r.unit ?? 's';
    $('adSection').hidden = !anchored;
    $('adAbsolute').hidden = anchored;
    if (anchored) {
      pick.value = r.occurrence === 'last' ? 'last' : r.occurrence === 1 ? 'first' : 'number';
      $('adOccurrence').hidden = pick.value !== 'number';
      $('adOccurrence').value = pick.value === 'number' ? r.occurrence : 2;
      $('adOffset').value = r.offset;
    } else $('adSuffix').textContent = labels[unit.value];
    const event = anchored ? sectionEvent(r) : null;
    info.textContent =
      paused[entry.status] ??
      clock(entry.time, 3) + '  ·  ' + digits(grid.beatAt(entry.time)) + ' beats';
    if (event)
      info.textContent += '  ·  ' + Math.round(event.confidence * 100) + '% confidence';
    const reason = {
      missing:
        'This section has not been detected. The key stays in the score and can play on another recording.',
      early:
        'This lead-in begins before the recording. Reduce the negative offset to activate the key.',
      late: 'This key exceeds the 24-hour timeline. Move it earlier to activate it.',
      shadowed:
        'A later statement in the score lands at the same instant. Change the offset or position to separate them.',
    }[entry.status];
    if (reason) $('blHint').textContent = reason;
    else if (anchored)
      $('blHint').textContent =
        'Offset is in beats. Use a negative value to lead the section or a positive one to follow. Dragging keeps the section link.';
    else if (r.unit)
      $('blHint').textContent =
        'Positions count from beat zero. Drag to move in time, hold Alt to ignore snapping. The curve leads to the next key.';
  }
  unit.onchange = () => {
    const { grid, index, cursor, row } = context();
    const next = unit.value;
    if (sections.includes(next))
      return update({ unit: next, occurrence: row.occurrence ?? 1, offset: row.offset ?? 0 });
    const seconds = grid.entries[index].time ?? cursor;
    const time =
      next === 's'
        ? digits(seconds)
        : round(Math.max(0, grid.beatAt(seconds)) / ratio(next, grid));
    update({ unit: next, time });
  };
  pick.onchange = () =>
    update({ occurrence: pick.value === 'last' ? 'last' : pick.value === 'first' ? 1 : 2 });
  $('adOccurrence').onchange = (e) => update({ occurrence: e.target.valueAsNumber });
  $('adOffset').onchange = (e) => update({ offset: e.target.valueAsNumber });

  function step(grid) {
    return snap.value === 's' ? 0 : snap.value === 'quarter' ? 0.25 : ratio(snap.value, grid);
  }
  function place(t, r, free = false) {
    const { grid } = context();
    const beat = grid.beatAt(t);
    const size = free ? 0 : step(grid);
    const quantize = (v) => (size ? Math.round(v / size) * size : v);
    if (r.occurrence) {
      const base = grid.beatAt(sectionEvent(r).time);
      const offset = round(clamp(quantize(beat - base), -1024, 1024));
      return { field: 'offset', value: offset, seconds: grid.secondsAt(base + offset) };
    }
    const b = Math.max(0, quantize(beat));
    if (!r.unit) {
      const seconds = digits(clamp(size ? grid.secondsAt(b) : t, 0, 86400));
      return { field: 'time', value: seconds, seconds };
    }
    const scale = ratio(r.unit, grid);
    const value = round(clamp(b / scale, 0, 86400));
    return { field: 'time', value, seconds: grid.secondsAt(value * scale) };
  }
  function newPosition(time) {
    const unit =
      snap.value === 's' ? undefined : snap.value === 'quarter' ? 'beat' : snap.value;
    const p = place(time, { unit });
    return { anchor: { ...(unit ? { unit } : {}), time: p.value }, seconds: p.seconds };
  }
  function nudge(r, direction, shift) {
    if (!r.unit)
      return { time: digits(clamp(r.time + direction * (shift ? 1 : 0.1), 0, 86400)) };
    const { grid } = context();
    const size = shift ? grid.beats : step(grid) || 0.25;
    if (r.occurrence) return { offset: round(clamp(r.offset + direction * size, -1024, 1024)) };
    return { time: round(clamp(r.time + (direction * size) / ratio(r.unit, grid), 0, 86400)) };
  }
  function pin(b, r, time) {
    if (!r.unit) return;
    const suffix = label(r) + ' · ' + clock(time, 3) + ' · Drag to retime';
    b.title = suffix;
    b.setAttribute('aria-label', suffix);
    b.dataset.anchor = r.occurrence ? 'section' : r.unit;
  }
  // Draw only the number of grid lines this zoom level can distinguish.
  function ruler(g, w, top, bottom, start, span) {
    const { grid } = context();
    if (!grid.adaptive && snap.value === 's') return;
    const from = Math.max(0, grid.beatAt(start)),
      to = grid.beatAt(start + span);
    const bar = grid.beats,
      phrase = bar * grid.bars;
    const size = (to - from) / Math.max(1, w);
    let stride = 1;
    if (size > 0.15) stride = bar;
    if (size * 7 > bar) stride = phrase;
    while (size * 7 > stride) stride *= 2;
    let lastLabel = -60;
    for (let b = Math.ceil(from / stride) * stride; b <= to + 0.00001; b += stride) {
      const x = (w * (grid.secondsAt(b) - start)) / span;
      const main = b % phrase === 0,
        strong = b % bar === 0;
      g.fillStyle = main ? '#fff5daaa' : strong ? '#f0fafc59' : '#f0fafc22';
      g.fillRect(x, top, main ? 1.6 : 1, bottom - top);
      if (main && x - lastLabel > 48 && x < w - 36) {
        const label = 'P' + b / phrase;
        g.fillStyle = '#0b1325cb';
        g.fillRect(x + 3, bottom - 19, 10 + label.length * 6, 16);
        g.fillStyle = '#fff0d9';
        g.textAlign = 'left';
        g.fillText(label, x + 8, bottom - 7);
        lastLabel = x;
      }
    }
  }
  return { label, setup, tick, inspect, place, newPosition, nudge, pin, ruler };
}
