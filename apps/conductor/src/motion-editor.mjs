import { createRefrainSource } from './refrain-source.mjs';

// The recording view is another projection of the Scene draft. The two
// lanes deliberately keep their source indices even when their order changes.
export function createMotionEditor({
  createMotionSource,
  createBlendSource,
  get,
  change,
  select,
  code,
  stop,
  draw,
  stage,
  render,
  profile,
  inspector,
  timeline,
  el,
  button,
  field,
  menu,
  input,
  title,
  note,
  row,
  message,
  cap,
  fmt,
  press,
}) {
  const $ = (id) => document.getElementById(id);
  const verbs = ['show', 'morph', 'explode', 'reassemble', 'abstract'];
  const metrics = ['beat', 'bar', 'phrase'];
  const sections = ['buildup', 'drop', 'breakdown'];
  const choices = (values) => values.map((v) => [v, v === 's' ? 'Seconds' : cap(v)]);
  const round = (x) => +x.toFixed(7);
  const limit = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pct = (n) => (n * 100).toFixed(5) + '%';
  const colors = {
    show: '#89e8da',
    morph: '#a891ff',
    explode: '#ff799d',
    reassemble: '#feca7b',
    abstract: '#73dfeb',
  };
  const timeLabel = (t) => {
    const cs = Math.round(t * 100);
    return Math.floor(cs / 6000) + '∶' + (cs % 6000 / 100).toFixed(2).padStart(5, '0');
  };
  const section = (r) => sections.includes(r.unit);
  const label = (r) =>
    section(r)
      ? cap(r.unit) +
        ' ' +
        (r.occurrence === 'last' ? 'last' : '#' + r.occurrence) +
        (r.offset ? ' ' + (r.offset > 0 ? '+' : '−') + Math.abs(r.offset) + 'b' : '')
      : fmt(r.time) + ' ' + r.unit;
  const name = (r) => (r.kind === 'abstract' ? Math.round(r.to * 100) + '%' : r.target);
  const actor = (i) => get().entities.actors[i]?.name;
  let doc,
    refrain,
    matches = [],
    pairs = new Map(),
    source,
    entry,
    grid,
    events,
    keys,
    length,
    needle,
    scale = 1,
    ownsPlayback = false;
  const ratio = (unit) =>
    unit === 'phrase' ? grid.beats * grid.bars : unit === 'bar' ? grid.beats : 1;
  function setUp(fresh, surface) {
    const { state, s, files } = get();
    entry = state.base.options.filename;
    source = files[entry];
    doc = createMotionSource(source, surface, s.voice);
    refrain = createRefrainSource(source);
    if (fresh || !s.rfTab || (s.rfTab !== 'settings' && !refrain[s.rfTab])) {
      s.rfTab = refrain.follow ? 'follow' : refrain.evolve ? 'evolve' : 'settings';
      s.evTarget = Object.keys(refrain.rules)[0] ?? 'turn';
    }
    if (!refrain.span && s.tab === 'refrain') s.tab = 'motion';
    if (doc.rows.length !== (state.result.motion?.length ?? 0))
      throw Error('Edit motion in the project entry.');
    if (fresh) {
      scale = 1;
      s.key = 0;
      s.second = 0;
      if (doc.rows.length) {
        s.mode = s.tab = 'motion';
        s.key = Math.max(
          0,
          doc.rows.findIndex((r) => r.unit === 'phrase' && r.kind === 'morph')
        );
        s.focusKey = true;
      }
      if (refrain.span) focusFirstReturn(s);
    }
    sync();
  }
  function sync() {
    const { state, s } = get();
    const engine = state.base.engine;
    const motion = engine.motionTimeline(state.result);
    grid = motion ?? engine.styleTimeline(state.result);
    events = engine.styleSections(state.result);
    keys = motion?.entries ?? [];
    length = Math.max(0.1, engine.recordingDuration);
    matches = refrain.span ? engine.refrains(state.lead ?? state.result) : [];
    pairs = new Map();
    for (const m of matches) if (!pairs.has(m.from)) pairs.set(m.from, pairs.size + 1);
    s.match = limit(s.match ?? 0, 0, Math.max(0, matches.length - 1));
    s.key = limit(s.key ?? 0, 0, Math.max(0, keys.length - 1));
    const key = keys[s.key];
    if (s.focusKey && key?.time != null) {
      // Preview inside the transition while the inspector shows its exact onset.
      const offset = key.duration * (doc.rows[s.key].kind === 'explode' ? 0.35 : 0.5);
      const next = keys
        .filter((k) => k.status === 'key' && k.lane === key.lane && k.time > key.time)
        .reduce((n, k) => Math.min(n, k.time), length);
      s.second = offset
        ? Math.min(grid.secondsAt(key.beat + offset), (key.time + next) / 2)
        : key.time;
    }
    s.focusKey = false;
    if (s.focusRefrain) {
      // Re-scanning can reorder the list. Inspect the nearest return to
      // the selected time when tuning Follow instead of jumping to index 0.
      if (s.rememberReturn != null && matches.length) {
        const distance = m => Math.abs(m.start - s.rememberReturn);
        s.match = matches.reduce((best, m, i) => distance(m) < distance(matches[best]) ? i : best, 0);
      }
      delete s.rememberReturn;
      s.second = matches.length ? poseTime(matches[s.match]) : 0;
      s.focusRefrain = false;
    }
    s.second = limit(s.second ?? 0, 0, length);
    if (s.mode === 'motion' && s.tab === 'motion' && doc.rows[s.key]?.target) {
      s.actor = doc.rows[s.key].target;
      s.part = -1;
    }
    const active = s.mode === 'motion';
    $('sceneWorkspace').classList.toggle('scMotion', active);
    press($('sceneMotion'), active);
    $('moTools').hidden = !active;
    $('moSync').disabled = !stage();
    $('moAudio').hidden = !active || !stage();
    $('moAudio').querySelector('span').textContent = stage()?.recordingTitle || 'Open audio';
    $('sceneTransport').querySelector('.scTempo').hidden = active;
    $('sceneSettings').hidden = active;
    $('sceneAddCue').textContent = active ? '＋ Key' : '＋ Cue';
    $('sceneSeek').setAttribute('aria-label', active ? 'Recording seconds' : 'Preview beat');
    return length;
  }
  function choose(key = get().s.key) {
    select({ mode: 'motion', tab: 'motion', key, focusKey: true });
  }
  function selectSource(offset) {
    if (!doc) return;
    const pos = (n) => source.slice(0, n).replace(/\r\n?/g, '\n').length;
    const contains = span => span && pos(span.start) <= offset && offset <= pos(span.end);
    if (contains(refrain.span)) {
      const current = Object.keys(refrain.rules).find(name => contains(refrain.rules[name]));
      return showRefrain(get().s.match, false, {
        rfTab: contains(refrain.follow) ? 'follow' : contains(refrain.evolve) ? 'evolve' : 'settings',
        evTarget: current ?? Object.keys(refrain.rules)[0] ?? 'turn',
      });
    }
    const i = doc.rows.findIndex((r) => pos(r.start) <= offset && offset <= pos(r.end));
    if (i >= 0) choose(i);
    else if (
      doc.dynamicsSpan &&
      pos(doc.dynamicsSpan.start) <= offset &&
      offset <= pos(doc.dynamicsSpan.end)
    ) {
      select({ mode: 'motion', tab: 'motion' });
      $('moDynamics')?.focus();
    } else {
      const span = createBlendSource(source).gridSpan;
      if (span && pos(span.start) <= offset && offset <= pos(span.end))
        select({ mode: 'motion', tab: 'motionGrid' });
    }
  }
  function reveal() {
    const { s } = get();
    const range = s.rfTab === 'follow' ? refrain.follow :
      s.rfTab === 'evolve' ? refrain.rules[s.evTarget] ?? refrain.evolve : null;
    code(entry, s.tab === 'refrain' ? range ?? refrain.span : doc.rows[s.key]);
  }
  function commit(edit, key) {
    change(() => ({ [entry]: edit() }), {
      mode: 'motion',
      tab: 'motion',
      key,
      focusKey: true,
    });
  }
  function revise(i, patch) {
    commit(() => doc.update(i, patch), i);
  }
  const action = (kind, r = {}) => ({
    kind,
    ...(kind !== 'abstract'
      ? { target: r.target ?? get().s.actor ?? actor(0) }
      : { to: r.to ?? 0.85 }),
    ...(kind !== 'show' ? { over: r.over ?? 2, durationUnit: r.durationUnit ?? 'beat' } : {}),
    ...(kind === 'explode' ? { count: r.count ?? 96, spread: r.spread ?? 1.12 } : {}),
    ...(kind === 'morph' ? { twist: r.twist ?? 0.35, momentum: r.momentum ?? 'carry' } : {}),
  });
  const snapUnit = () => $('moSnap').value;
  const step = () =>
    snapUnit() === 'free' ? 0 : snapUnit() === 'quarter' ? 0.25 : ratio(snapUnit());
  const snap = (v, size) => round(size ? Math.round(v / size) * size : v);
  const sectionRef = (r) => {
    const matched = events.filter((e) => e.kind === r.unit);
    return matched.at(r.occurrence === 'last' ? -1 : r.occurrence - 1);
  };
  function position(r, time, size = 0) {
    const beat = grid.beatAt(time);
    if (section(r)) {
      const event = sectionRef(r);
      if (!event) throw Error('Select a detected section first.');
      return { offset: limit(snap(beat - grid.beatAt(event.time), size), -1024, 1024) };
    }
    const b = snap(beat, size);
    const value = r.unit === 's' ? (size ? grid.secondsAt(b) : time) : b / ratio(r.unit);
    return { time: round(limit(value, 0, 86400)) };
  }
  function add(kind = 'morph', time = get().s.second, target) {
    const unit = snapUnit() === 'free' ? 's' : snapUnit() === 'quarter' ? 'beat' : snapUnit();
    const r = { unit, ...position({ unit }, time, step()), ...action(kind, { target }) };
    commit(() => doc.insert(r), doc.rows.length);
  }
  function create() {
    title('Add a motion key', timeLabel(get().s.second), false);
    note('Use the playhead to place a key. Then choose its musical anchor.');
    for (const kind of verbs) row(button(cap(kind), () => add(kind), 'scSoft', 'Add ' + kind));
    row(button('Cancel', () => choose(), 'scLink'));
  }
  function revealGrid() {
    code(entry, createBlendSource(source).gridSpan);
  }
  function gridPanel() {
    const styles = createBlendSource(source);
    const original = styles.grid ?? { beats: grid.beats, bars: grid.bars, origin: 'auto' };
    title('Beat grid', 'Shared recording clock', !!styles.grid);
    const update = (patch) =>
      change(() => ({ [entry]: styles.setGrid(patch ? { ...original, ...patch } : null) }), {
        tab: 'motionGrid',
      });
    function setting(key, caption, min, max, clear) {
      const manual = original[key] != null && original[key] !== 'auto';
      const n = input(
        caption,
        manual ? original[key] : '',
        (v) => update({ [key]: v === '' && clear ? clear() : v === '' ? NaN : +v }),
        'number'
      );
      n.id = 'moGrid' + cap(key);
      n.min = min;
      n.max = max;
      n.step = clear ? 'any' : 1;
      if (clear) n.placeholder = 'Auto · ' + fmt(key === 'tempo' ? grid.bpm : grid.origin);
      field(caption, n);
    }
    setting('beats', 'Beats / bar', 1, 16);
    setting('bars', 'Bars / phrase', 1, 64);
    setting('origin', 'Beat zero (s)', 0, 86400, () => 'auto');
    setting('tempo', 'BPM', 20, 400, () => undefined);
    row(
      button(
        'Set here',
        () => update({ origin: round(get().s.second) }),
        'scSoft',
        'Set motion beat zero here'
      ),
      button('Reset grid', () => update(null), 'scSoft', 'Reset motion grid')
    );
    note(
      'Clear BPM or beat zero to follow the recording. The same grid drives Shape, Abstract and style blends.'
    );
    note(
      'Pulse confidence ' +
        Math.round(grid.confidence * 100) +
        '%  ·  ' +
        grid.beats * grid.bars +
        ' beats per phrase.'
    );
    row(button('Back to keys', () => choose(), 'scAdd'));
  }
  function remove(i) {
    if (get().s.voice) return doc.remove(i);
    const styles = createBlendSource(source);
    if (doc.rows.length === 1 && !styles.rows.length && styles.grid)
      return createMotionSource(styles.setGrid(null)).remove(i);
    return doc.remove(i);
  }
  function dynamicsPanel() {
    const active = !!doc.dynamics;
    const panel = el('div', 'moDynamics');
    const head = el('div', 'scRow');
    const update = (patch, focus) => {
      // Keep the playhead fixed while adjusting the shape of the curve.
      change(() => ({ [entry]: doc.setDynamics(patch) }));
      $(focus)?.focus({ preventScroll: true });
    };
    const toggle = button(
      'Dynamics',
      () => update(active ? null : {}, 'moDynamics'),
      'moSwitch',
      'Track dynamics'
    );
    toggle.id = 'moDynamics';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', String(active));
    toggle.title = 'Keep speed and acceleration continuous across morphs on this track.';
    head.append(toggle);
    if (active) {
      const link = button(
        '‹/›',
        () => code(entry, doc.dynamicsSpan),
        'scLink',
        'Show dynamics source'
      );
      link.id = 'moDynamicsSource';
      head.append(el('span', 'moSmooth', 'Continuous'), link);
    }
    panel.append(head);
    if (active) {
      const controls = el('div', 'moResponse');
      for (const [key, help] of [
        ['inertia', 'Coast longer before turning toward the new shape.'],
        ['damping', 'Shorten the coast and soften the rebound.'],
        ['spring', 'Add a spring to the transition.'],
      ]) {
        const label = cap(key);
        const box = el('div');
        box.title = help;
        const n = input(
          label,
          doc.dynamics[key],
          (v) => update({ [key]: v === '' ? NaN : +v }, n.id),
          'number'
        );
        n.id = 'mo' + label;
        const caption = el('label', '', label);
        caption.htmlFor = n.id;
        const slider = input(
          label + ' slider',
          '',
          (v) => update({ [key]: +v }, slider.id),
          'range'
        );
        slider.id = n.id + 'Slider';
        for (const field of [n, slider]) {
          field.min = 0;
          field.max = 1;
          field.step = 0.001;
        }
        slider.value = n.value;
        slider.oninput = () => {
          n.value = slider.value;
        };
        box.append(caption, n, slider);
        controls.append(box);
      }
      panel.append(controls);
    }
    inspector.append(panel);
  }
  function focusFirstReturn(s) {
    Object.assign(s, {
      mode: 'motion',
      tab: 'refrain',
      match: 0,
      focusKey: false,
      focusRefrain: true,
    });
  }
  // Match musical positions even when the tempo changes between occurrences.
  function poseTime(match, original = false) {
    if (original) return grid.secondsAt(match.from + match.beats / 2);
    return match.alignment?.midpoint ?? grid.secondsAt(match.at + (match.returnBeats ?? match.beats) / 2);
  }
  function showRefrain(i = get().s.match, original = false, extra = {}) {
    const match = matches[i];
    select({
      mode: 'motion',
      tab: 'refrain',
      match: i,
      focusKey: false,
      second: match ? poseTime(match, original) : get().s.second,
      ...extra,
    });
  }
  function enableRefrain() {
    const next = {};
    focusFirstReturn(next);
    change(() => {
      // The physical entry may import its Track through another score.
      const { state } = get();
      const snapshot = state.draft.snapshot();
      const linked = state.base.engine.link(snapshot.source, snapshot.options);
      if (!linked.ok) throw Error(linked.message);
      const { track } = createRefrainSource(linked.source);
      return { [entry]: refrain.update({}, track) };
    }, next);
  }
  const confidence = (m) => (m.similarity * 100).toFixed(1) + '%';
  const visit = m => pairs.get(m.from) + ' · Visit ' + m.evolution.inputs.visits;
  const signed = n => (n > 0 ? '+' : '') + n;
  const percentage = n => signed(Math.round(n * 100)) + '%';
  function switchEvolution(enabled) {
    change(() => ({ [entry]: refrain.toggle(enabled) }), {
      rfTab: enabled ? 'evolve' : 'settings', evTarget: 'turn',
    });
    inspector.scrollTop = 0;
  }
  function switchFollow(enabled) {
    const before = matches[get().s.match];
    change(() => ({ [entry]: refrain.setFollow(enabled ? {} : null, !enabled) }), {
      rfTab: enabled ? 'follow' : 'settings',
      focusRefrain: true,
      rememberReturn: before?.start,
    });
    inspector.scrollTop = 0;
  }

  // The editor works in the same units as the score. Display measured
  // transposition in semitones even though the rule input is divided by six.
  function alignmentLabels(match) {
    const a = match.alignment;
    const relative = n => +(100 * n).toFixed(1);
    return [
      ['tempo', 'Tempo', signed(relative(a.tempo)) + '%', 'Change in phrase speed'],
      ['transpose', 'Key', a.tonal ? signed(a.semitones) + ' st' : '—',
        a.tonal ? 'Transpose input = ' + fmt(a.transpose) : 'No reliable pitch estimate'],
      ['arrangement', 'Arrangement', relative(a.arrangement) + '%', 'Difference in arrangement'],
    ];
  }
  function alignmentReadings(match) {
    const band = el('div', 'evDeltas rfReadings');
    band.setAttribute('role', 'group');
    band.setAttribute('aria-label', 'Measured changes from the original');
    for (const [key, label, display, hint] of alignmentLabels(match)) {
      const d = el('div', '', label);
      d.title = hint;
      d.dataset.input = key;
      d.dataset.value = match.alignment[key];
      d.append(el('strong', '', display));
      band.append(d);
    }
    return band;
  }

  // The two rails share an elapsed-seconds scale. One connector per source
  // beat shows the actual timing used to recall the pose and schedule taps.
  function alignmentMap(m) {
    const map = el('div', 'rfMap');
    const original = m.sourceEnd - m.sourceStart, returned = m.end - m.start;
    const scale = 248 / Math.max(original, returned);
    const heading = el('div', 'rfMapHead');
    heading.append(el('span', '', 'Original ' + original.toFixed(2) + ' s'),
      el('span', '', 'Return ' + returned.toFixed(2) + ' s'));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'rfBeatMap';
    svg.setAttribute('viewBox', '0 0 256 46');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', m.beats + ' beats aligned from ' +
      original.toFixed(2) + ' seconds to ' + returned.toFixed(2) + ' seconds');
    const path = (d, stroke, width) => {
      const node = document.createElementNS(svg.namespaceURI, 'path');
      node.setAttribute('d', d);
      node.setAttribute('fill', 'none');
      node.setAttribute('stroke', stroke);
      node.setAttribute('stroke-width', width);
      node.setAttribute('stroke-linecap', 'round');
      svg.append(node);
      return node;
    };
    const mint = 'var(--sea)', rose = 'var(--pink)';
    path('M4 39H252M4 7H252', '#263146', 2);
    path('M4 7h' + scale * original, mint, 1.5);
    path('M4 39h' + scale * returned, rose, 1.5);
    const times = m.alignment.times;
    for (let b = 0; b <= m.beats; b++) {
      const x = 4 + (grid.secondsAt(m.from + b) - m.sourceStart) * scale;
      const y = 4 + (times[b] - m.start) * scale;
      const accent = b % grid.beats === 0 || b === m.beats;
      path('M' + x + ' 9C' + x + ' 25 ' + y + ' 21 ' + y + ' 37',
        accent ? '#a5afc9' : '#53647f', accent ? 1.4 : 1);
      path('M' + x + (accent ? ' 3v8' : ' 5v4'), mint, 1.8);
      path('M' + y + (accent ? ' 35v8' : ' 37v4'), rose, 1.8);
    }
    const cursor = path('M4 2v10', '#fff3db', 3);
    cursor.id = 'rfMapCursor';
    cursor.dataset.scale = scale;
    map.append(heading, svg);
    return map;
  }

  function followPanel(match, lead, link) {
    const panel = el('div', 'rfFollowPanel');
    if (match?.alignment) panel.append(alignmentReadings(match), alignmentMap(match));
    const limits = el('div', 'rfLimits');
    limits.append(el('strong', '', 'Match limits'));
    function update(key, v, id) {
      change(() => ({ [entry]: refrain.setFollow({ [key]: v === '' ? NaN : +v }) }), {
        focusRefrain: true,
        rememberReturn: match?.start,
      });
      $(id)?.focus({ preventScroll: true });
    }
    for (const [key, label, max, step, hint] of [
      ['tempo', 'Tempo', 0.5, 0.01, 'Relative speed tolerance from 0 to 0.5'],
      ['key', 'Key', 6, 1, 'Maximum key shift in whole semitones'],
      ['arrangement', 'Arrangement', 1, 0.01, 'Arrangement tolerance from 0 to 1'],
    ]) {
      const id = 'rf' + cap(key);
      const value = refrain.config.follow[key];
      const line = el('div', 'rfLimit');
      line.title = hint;
      const caption = el('label', '', label);
      caption.htmlFor = id;
      const allowed = n => key === 'key' ? '±' + n + ' st' :
        (key === 'tempo' ? '±' : '') + +(100 * n).toFixed(1) + '%';
      const readout = el('span', '', allowed(value));
      const n = input(hint, value, v => update(key, v, id), 'number');
      const slider = input(hint + ' slider', '', v => update(key, v, slider.id), 'range');
      Object.assign(n, { id, min: 0, max, step });
      Object.assign(slider, { id: id + 'Slider', min: 0, max, step, value });
      slider.oninput = () => {
        n.value = slider.value;
        readout.textContent = allowed(+slider.value);
      };
      line.append(caption, readout, slider, n);
      limits.append(line);
    }
    panel.append(limits);
    inspector.append(panel);
    const count = refrain.links.length;
    const disable = button(count ? 'Remove Follow + ' + count + (count === 1 ? ' input' : ' inputs') : 'Disable',
      () => switchFollow(false), 'scDanger', count
        ? 'Remove Follow and linked terms from evolution rules' : 'Disable Follow');
    disable.id = 'rfDisableFollow';
    row(...(match ? [lead] : []), link, disable);
  }

  function evolutionPanel(match) {
    const { evTarget: target } = get().s;
    const { rules, targets, inputs } = refrain;
    const values = match?.evolution;
    const box = el('div', 'evPanel');
    const deltas = el('div', 'evDeltas');
    const hints = {
      energy: 'Change in energy',
      bass: 'Change in bass',
      brightness: 'Change in brightness',
      contrast: 'Dissimilarity to the original',
    };
    if (values) {
      if (match.alignment) box.append(alignmentReadings(match));
      for (const [k, label] of Object.entries(hints)) {
        const n = values.inputs[k];
        const d = el('div', '', cap(k));
        d.title = label + ' · ' + fmt(n);
        d.dataset.input = k;
        const measure = Math.abs(n) < 0.01 ? +((n * 100).toFixed(1)) : Math.round(n * 100);
        const num = el('strong', '', (k === 'contrast' ? measure : signed(measure)) + '%');
        num.style.color = n < 0 ? '#ff91b3' : 'var(--sea)';
        d.append(num);
        deltas.append(d);
      }
      box.append(deltas);
    }
    const displays = {
      turn: n => signed(Math.round(n * 360)) + '°',
      hue: n => signed(Math.round(n * 360)) + '°',
      shift: n => signed(n),
      swing: n => signed(+n.toFixed(3)) + 'b',
    };
    const effects = {
      turn: 'Rotate the recalled scene', hue: 'Rotate hue',
      spread: 'Change the distance between voices', abstract: 'Change abstraction',
      shift: 'Shift pads', swing: 'Move offbeat taps', pressure: 'Change tap pressure',
    };
    for (const [label, names] of [
      ['Visuals', ['turn', 'hue', 'spread', 'abstract']],
      ['Gestures', ['shift', 'swing', 'pressure']],
    ]) {
      const group = el('div', 'evChoices');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', label);
      const off = label === 'Visuals' ? !refrain.config.mix :
        refrain.config.gestures === 'off' || !refrain.config.gain;
      for (const k of names) {
        const n = values?.outputs[k];
        const summary = !rules[k] ? 'Add' : off ? 'Off' : n == null ? '—' :
          (displays[k] ?? percentage)(n);
        const id = 'ev' + cap(k);
        const tile = button(cap(k), () => {
          select({ evTarget: k });
          $(id)?.focus({ preventScroll: true });
        }, 'evTile', effects[k] + ' · ' + summary);
        tile.id = id;
        tile.dataset.value = n ?? '';
        tile.append(el('strong', '', summary));
        press(tile, k === target);
        group.append(tile);
      }
      box.append(group);
    }
    const rule = rules[target];
    const terms = rule?.terms ?? [];
    const [unit, max] = targets[target];
    const free = inputs.filter(name => !terms.some(t => t.name === name));
    const head = el('div', 'evRuleHead');
    const heading = target === 'turn' ? 'Rotation' : cap(target);
    head.append(el('strong', '', heading + (unit ? ' · ' + unit + 's' : '')));
    const edit = (name, value, next = name, focus = 'evCoeff-') => {
      change(() => ({ [entry]: refrain.setTerm(target, name, value, next) }));
      const node = value === null ? $('evAdd') ?? $('rfEvolve') : $(focus + next);
      node?.focus();
    };
    const add = button('+ Input', () => edit(free[0], unit === 'pad' ? 1 : 0.1),
      'evAdd', 'Add input to ' + target);
    add.id = 'evAdd';
    add.disabled = !free.length;
    head.append(add);
    box.append(head);
    for (const { name, value } of terms) {
      const line = el('div', 'evTerm');
      const signal = menu(cap(target) + ' input ' + name, choices([name, ...free]), name,
        v => edit(name, value, v, 'evInput-'));
      signal.id = 'evInput-' + name;
      if (name === 'transpose') signal.title = 'Signed key change in semitones divided by six';
      const coefficient = input(cap(target) + ' per ' + name, value, v =>
        edit(name, v === '' ? NaN : +v), 'number');
      Object.assign(coefficient, {
        id: 'evCoeff-' + name, min: -max, max, step: 'any',
        title: 'Coefficient from −' + max + ' to ' + max + unit,
      });
      const drop = button('−', () => edit(name, null), 'evRemove',
        'Remove ' + name + ' from ' + target);
      drop.id = 'evRemove-' + name;
      line.append(signal, el('span', '', '×'), coefficient, drop);
      box.append(line);
    }
    inspector.append(box);
  }
  function refrainPanel() {
    const { s } = get();
    const r = refrain.config, match = matches[s.match];
    const total = matches.length + (matches.length === 1 ? ' return' : ' returns');
    if (s.rfTab !== 'settings') {
      const header = el('div', 'evHeader');
      header.append(el('strong', '', 'Refrain'), el('span', '', match?.evolution ?
        'Visit ' + match.evolution.inputs.visits + ' · ' + total : match ? total : 'No returns'));
      inspector.append(header);
    } else {
      title('Refrain', match ? total + ' · ' + confidence(match) + ' match' : 'No returns', false);
    }
    if (match) {
      const picker = menu(
        'Phrase return',
        matches.map((m, i) => [i, (m.evolution ? visit(m) : '#' + (i + 1)) +
          ' · ' + timeLabel(m.start) + ' · ' + confidence(m)]),
        s.match,
        (v) => {
          showRefrain(+v);
          $('rfMatch')?.focus({ preventScroll: true });
        }
      );
      picker.id = 'rfMatch';
      inspector.append(picker);
      const compare = el('div', 'rfCompare');
      for (const original of [true, false]) {
        const label = original ? 'Original' : 'Return';
        const id = 'rf' + label;
        const time = timeLabel(poseTime(match, original));
        const jump = button(label, () => {
          showRefrain(s.match, original);
          $(id)?.focus({ preventScroll: true });
        }, 'rfJump', 'Compare ' + label + ' at ' + time);
        jump.id = id;
        jump.append(el('span', '', time));
        compare.append(jump);
      }
      inspector.append(compare);
    } else {
      note('No phrase matched. Try a shorter span, a lower threshold or another recording.');
    }
    const lead = button('Lead-in', () => seek(grid.secondsAt(match.at - 2)), 'scSoft',
      'Seek two beats before this return');
    lead.id = 'rfLead';
    const link = button('Source', reveal, 'scLink', 'Show Refrain source');
    link.id = 'rfSource';
    const tabs = el('div', 'evTabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Refrain controls');
    for (const [name, label] of [
      ['settings', 'Settings'], ['follow', 'Follow'], ['evolve', 'Evolution'],
    ]) {
      const active = name === 'settings' || !!refrain[name];
      const id = 'rf' + cap(name);
      const enable = name === 'follow' ? () => switchFollow(true) : () => switchEvolution(true);
      const tab = button((active ? '' : '+ ') + label, () => {
        if (active) select({ rfTab: name });
        else enable();
        $(id)?.focus({ preventScroll: true });
      }, active ? '' : 'rfAdd', active ? label : 'Enable ' + label);
      tab.id = active ? id : 'rfEnable' + cap(name);
      press(tab, s.rfTab === name);
      tabs.append(tab);
    }
    inspector.append(tabs);
    if (s.rfTab === 'follow') return followPanel(match, lead, link);
    if (s.rfTab === 'evolve') {
      evolutionPanel(match);
      const disable = button('Disable', () => switchEvolution(false), 'scDanger',
        'Remove evolution from Refrain');
      disable.id = 'rfDisableEvolve';
      return row(...(match ? [lead] : []), link, disable);
    }
    function update(key, value, id) {
      const detect = ['span', 'step', 'threshold'].includes(key);
      change(() => ({ [entry]: refrain.update({ [key]: value }) }), {
        focusRefrain: detect,
        ...(detect ? { match: 0 } : {}),
      });
      $(id)?.focus({ preventScroll: true });
    }
    const controls = el('div', 'moResponse rfControls');
    for (const [key, caption, min, max, inc, help] of [
      ['span', 'Span (b)', 4, 64, 1, 'Length of each phrase in beats'],
      ['step', 'Step (b)', 1, Math.min(16, r.span), 1, 'Beats between candidate phrases'],
      ['threshold', 'Threshold', 0.5, 1, 0.01, 'Minimum similarity for a match'],
      ['mix', 'Visual mix', 0, 1, 0.01, 'Amount of the earlier visual to bring back'],
      ['fade', 'Fade (b)', 0, r.span / 2, 0.25, 'Fade in and out in beats'],
      ['gain', 'Gain', 0, 1, 0.01, 'Strength of recalled gestures'],
    ]) {
      const id = 'rf' + cap(key);
      const box = el('div');
      box.title = help;
      const captionNode = el('label', '', caption);
      captionNode.htmlFor = id;
      const n = input(help, r[key], (v) => update(key, v === '' ? NaN : +v, id), 'number');
      Object.assign(n, { id, min, max, step: inc });
      const slider = input(help + ' slider', '', (v) => update(key, +v, slider.id), 'range');
      Object.assign(slider, { id: id + 'Slider', min, max, step: inc, value: r[key] });
      slider.oninput = () => {
        n.value = slider.value;
      };
      if (key === 'gain' && r.gestures === 'off') n.disabled = slider.disabled = true;
      box.append(captionNode, n, slider);
      controls.append(box);
    }
    inspector.append(controls);
    const mode = menu('Refrain gestures', choices(['recorded', 'off']), r.gestures,
      (v) => update('gestures', v, 'rfGestures'));
    mode.id = 'rfGestures';
    field('Gestures', mode);
    const disable = button('Disable', () => {
      change(() => ({ [entry]: refrain.update(null) }), { tab: 'motion' });
    }, 'scDanger', 'Remove Refrain from the draft');
    disable.id = 'rfDisable';
    row(...(match ? [lead] : []), link, disable);
  }
  function inspect() {
    if (get().s.tab === 'refrain' && refrain.span) return refrainPanel();
    if (get().s.tab === 'newMotion' || !doc.rows.length) return create();
    const { s, entities } = get(),
      i = s.key,
      r = doc.rows[i],
      e = keys[i];
    const edit = (changes) => revise(i, changes);
    const control = (key, caption, n) => {
      n.id = 'mo' + key;
      field(caption, n);
      return n;
    };
    const numeric = (key, caption, min, max, inc = 0.01) => {
      const n = input(
        caption,
        r[key],
        (v) => edit({ [key]: v.trim() === '' ? NaN : +v }),
        'number'
      );
      n.min = min;
      n.max = max;
      n.step = inc;
      return control(cap(key), caption, n);
    };
    const state = {
      missing: 'Section missing',
      early: 'Before track',
      late: 'Beyond 24 h',
      shadowed: 'Overridden',
    };
    title(
      cap(r.kind) + ' · ' + name(r),
      state[e.status] ?? timeLabel(e.time) + '  /  ' + fmt(e.beat) + ' beats'
    );
    if (doc.dynamics || r.kind === 'morph') dynamicsPanel();
    const picker = doc.rows.map((v, k) => [k, k + 1 + ' · ' + label(v) + ' · ' + cap(v.kind)]);
    control(
      'Key',
      'Key',
      menu('Motion key', picker, i, (v) => choose(+v))
    );
    control(
      'Action',
      'Action',
      menu('Action', choices(verbs), r.kind, (v) => edit(action(v, r)))
    );
    if (r.kind !== 'abstract') {
      control(
        'Target',
        r.kind === 'explode' ? 'Member' : 'Entity',
        menu(
          'Motion entity',
          entities.actors.map((a) => a.name),
          r.target,
          (v) => edit({ target: v })
        )
      );
    }
    control(
      'Unit',
      'Anchor',
      menu('Motion anchor', choices(['s', ...metrics, ...sections]), r.unit, (unit) => {
        const at = e.time ?? s.second;
        if (sections.includes(unit))
          edit({ unit, occurrence: r.occurrence ?? 1, offset: r.offset ?? 0 });
        else edit({ unit, ...position({ unit }, at) });
      })
    );
    if (section(r)) {
      const which = r.occurrence === 'last' ? 'last' : r.occurrence === 1 ? 'first' : 'number';
      control(
        'Pick',
        'Occurrence',
        menu(
          'Motion occurrence',
          [
            ['first', 'First'],
            ['number', 'Number'],
            ['last', 'Last'],
          ],
          which,
          (v) => {
            edit({ occurrence: v === 'last' ? 'last' : v === 'first' ? 1 : 2 });
          }
        )
      );
      if (which === 'number') numeric('occurrence', 'Section no.', 1, 1024, 1);
      numeric('offset', '± beats', -1024, 1024, 0.25);
    } else numeric('time', 'At', 0, 86400, 0.25);
    if (r.kind !== 'show') {
      const over = numeric('over', 'Duration', 0.000001, 256, 0.25);
      over.step = 'any';
      control(
        'DurationUnit',
        'Units',
        menu('Duration unit', choices(metrics), r.durationUnit, (unit) => {
          edit({ durationUnit: unit, over: round(e.duration / ratio(unit)) });
        })
      );
    }
    if (r.kind === 'morph') {
      numeric('twist', 'Twist', -2, 2, 0.05);
      control(
        'Momentum',
        'Momentum',
        menu(
          'Morph momentum',
          [
            ['', doc.dynamics ? 'Default · dynamics' : 'Default · ease'],
            ['carry', doc.dynamics ? 'Carry dynamics' : 'Carry velocity'],
            ['reset', 'Reset velocity'],
          ],
          r.momentum ?? '',
          (v) => edit({ momentum: v || undefined })
        )
      );
    }
    if (r.kind === 'explode') {
      numeric('count', 'Members', 8, 2048, 1);
      numeric('spread', 'Spread', 0.2, 2.5, 0.05);
    }
    if (r.kind === 'abstract') {
      const n = numeric('to', 'Abstraction', 0, 1, 0.01);
      const slider = input('Abstraction slider', r.to, (v) => edit({ to: +v }), 'range');
      slider.min = 0;
      slider.max = 1;
      slider.step = 0.01;
      slider.value = r.to;
      slider.oninput = () => {
        n.value = slider.value;
      };
      inspector.append(slider);
    }
    const jump = button('Go to start', () => seek(e.time), 'scSoft', 'Seek to key onset');
    jump.disabled = e.time == null || e.time > length;
    const lead = button(
      'Lead-in',
      () => seek(Math.max(0, grid.secondsAt(e.beat - 2))),
      'scSoft',
      'Seek two beats before this morph'
    );
    lead.disabled = jump.disabled;
    row(
      jump,
      ...(r.kind === 'morph' && (r.momentum || doc.dynamics) ? [lead] : []),
      button(
        'Beat grid',
        () => select({ tab: 'motionGrid' }),
        'scSoft',
        'Edit motion beat grid'
      ),
      button('Source', reveal, 'scLink', 'Show motion source'),
      button(
        'Delete',
        () => commit(() => remove(i), Math.max(0, i - 1)),
        'scDanger',
        'Delete motion key'
      )
    );
    if (e.time == null || e.status !== 'key' || e.time > length)
      note(
        (state[e.status] ?? 'Outside recording') +
          '. This key stays in the score and can move with the next recording.'
      );
    else
      note(
        label(r) +
          '   ·   ' +
          fmt(e.time) +
          ' s' +
          (e.duration ? ' → ' + fmt(e.end) + ' s' : '')
      );
    if (r.kind === 'morph' && e.status === 'key' && e.time <= length) {
      const { state: draft } = get();
      const onset = draft.base.engine.motionAt(e.time, draft.result);
      const incoming =
        onset.weights?.map((w, j) => w > 0 && draft.result.motionActors[j]).filter(Boolean) ??
        [];
      if (incoming.length > 1) {
        const mix = incoming.join(' + ');
        note(
          doc.dynamics
            ? r.momentum === 'reset'
              ? 'Reset bypasses track dynamics for this morph.'
              : 'Carries velocity and acceleration from ' + mix + '.'
            : r.momentum === 'carry'
              ? 'Carries the speed and direction of ' + mix + ' into this morph.'
              : 'Starts from the live blend of ' + mix + '.'
        );
      }
    }
    if (!refrain.span) {
      const enable = button('＋ Refrain', enableRefrain, 'scAdd', 'Recognise recurring phrases');
      enable.id = 'rfEnable';
      inspector.append(enable);
    }
  }
  function seek(t) {
    stop();
    get().s.second = limit(t, 0, length);
    draw();
  }
  function drag(b, track, k) {
    const r = doc.rows[k.index];
    const when = (ev) => {
      const area = track.getBoundingClientRect();
      return limit((ev.clientX - area.left) / area.width, 0, 1) * length;
    };
    let gesture;
    b.onpointerdown = (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      stop();
      gesture = {
        x: ev.clientX,
        start: when(ev),
        resize: ev.target.classList.contains('moEnd'),
      };
      b.setPointerCapture(ev.pointerId);
    };
    b.onpointermove = (ev) => {
      if (!gesture || (Math.abs(gesture.x - ev.clientX) < 3 && !gesture.patch)) return;
      const size = ev.altKey ? 0 : step();
      const t = limit((gesture.resize ? k.end : k.time) + when(ev) - gesture.start, 0, length);
      const delta = snap(grid.beatAt(t) - k.beat, size);
      if (gesture.resize) {
        const over = round(limit(delta / ratio(r.durationUnit), 0.001, 256));
        gesture.patch = { over };
        const end = grid.secondsAt(k.beat + over * ratio(r.durationUnit));
        b.style.width = pct(Math.max(0.001, (end - k.time) / length));
        message('Duration   ·   ' + fmt(over) + ' ' + r.durationUnit);
      } else {
        const patch = position(r, t, size);
        gesture.patch = patch;
        const dest = section(r)
          ? grid.secondsAt(k.beat - r.offset + patch.offset)
          : r.unit === 's'
            ? patch.time
            : grid.secondsAt(patch.time * ratio(r.unit));
        b.style.left = pct(dest / length);
        message(label({ ...r, ...patch }) + '   ·   ' + fmt(dest) + ' s');
      }
    };
    b.onpointercancel = () => {
      gesture = null;
      lanes();
    };
    b.onpointerup = (ev) => {
      if (!gesture) return;
      const patch = gesture.patch;
      gesture = null;
      if (patch) {
        ev.preventDefault();
        revise(k.index, patch);
        if (b.isConnected) lanes();
      }
    };
    b.onkeydown = (ev) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
      ev.preventDefault();
      const diff =
        (ev.key === 'ArrowRight' ? 1 : -1) * (ev.shiftKey ? grid.beats : step() || 0.25);
      revise(k.index, position(r, grid.secondsAt(k.beat + diff)));
      timeline.querySelector('[data-motion="' + k.index + '"]')?.focus();
    };
    if (r.kind !== 'abstract') {
      b.ondragover = (ev) => {
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'copy';
      };
      b.ondrop = (ev) => {
        ev.preventDefault();
        const target = ev.dataTransfer.getData('application/x-mleko-entity');
        if (target) revise(k.index, { target });
      };
    }
  }
  function refrainLane(lane) {
    if (!matches.length) {
      lane.append(button('No returns · edit detection', () => showRefrain(), 'rfEmpty'));
      return;
    }
    const { s } = get();
    const selected = matches[s.match];
    const sources = new Set();
    function region(m, i, original, pair) {
      const start = original ? m.sourceStart : m.start;
      const end = original ? m.sourceEnd : m.end;
      const ratio = (end - start) / length;
      const name = original ? 'Original' : 'Return';
      const varied = !original && m.evolution;
      const label = (varied ? 'Original ' + visit(m) : name + ' ' + pair) +
        ' · ' + timeLabel(start) + ' – ' + timeLabel(end) +
        (original ? '' : ' · ' + confidence(m) + ' match') +
        (!original && m.alignment ? ' · ' + alignmentLabels(m).map(d => d[1] + ' ' + d[2]).join(' · ') : '');
      const chip = button('', () => showRefrain(i, original),
        'rfRegion rf' + name, label);
      if (varied) {
        chip.append(el('span', 'rfPair', pair + ' · '), el('span', 'rfKind', 'Visit '),
          el('span', 'rfPair', m.evolution.inputs.visits));
      } else chip.append(el('span', 'rfKind', name + ' '), el('span', 'rfPair', pair));
      if (!original) chip.append(el('span', 'rfScore', ' · ' + confidence(m)));
      chip.dataset.match = i;
      chip.style.left = pct(start / length);
      chip.style.width = pct(ratio);
      press(chip, s.tab === 'refrain' && s.match === i);
      lane.append(chip);
    }
    // One source may have multiple returns. Keep its chip paired with the
    // selected occurrence instead of stacking several identical buttons.
    matches.forEach((m, i) => {
      const pair = pairs.get(m.from);
      if (!sources.has(m.from)) {
        sources.add(m.from);
        region(m, selected.from === m.from ? s.match : i, true, pair);
      }
      region(m, i, false, pair);
    });
  }
  function lanes() {
    const { s, state } = get();
    const scroll = timeline.scrollLeft;
    const chart = el('div', 'moChart');
    // Keep every duration handle reachable, including two morphs that end
    // together. Group intersecting ranges by musical time, not source order.
    function tiersFor(entries) {
      const tiers = new Map();
      const shapes = entries
        .filter((k) => k.lane === 'shape' && k.time != null && k.time < length)
        .sort((a, b) => a.time - b.time);
      let ends = [];
      for (const k of shapes) {
        if (ends.every((t) => t <= k.time + 1e-8)) ends = [];
        let row = ends.findIndex((t) => t <= k.time + 1e-8);
        if (row === -1) row = ends.length;
        ends[row] = k.end;
        tiers.set(k.index, { row, ends });
      }
      const depth = Math.max(1, ...Array.from(tiers.values(), (t) => t.ends.length));
      return { shapes, tiers, depth };
    }
    // Hold the preview at exactly the same size while inspecting another voice.
    const { shapes, tiers, depth: ownDepth } = tiersFor(keys);
    const depth = state.lead?.voices
      ? Math.max(...[state.lead,...state.lead.voices].map(track =>
          tiersFor(state.base.engine.motionTimeline(track).entries).depth))
      : ownDepth;
    if (depth > 1) chart.style.setProperty('--shapeHeight', depth * 24 + 2 + 'px');
    chart.style.minWidth = 'max(715px, ' + scale * 100 + '%)';
    const ruler = el('div', 'moRuler'),
      lanes = {};
    const idle = keys.filter((k) => k.status !== 'key' || k.time > length);
    const count = button(
      idle.length ? idle.length + ' inactive' : keys.length + ' keys',
      () => choose((idle.find((k) => k.index > s.key) ?? idle[0])?.index ?? s.key),
      'moCount',
      'Review inactive motion keys'
    );
    count.disabled = !idle.length;
    count.id = 'moInactive';
    chart.append(count, ruler);
    const blend = !!refrain.span || !!state.lead?.voices || !!doc.dynamics || doc.rows.some((row) => row.momentum);
    chart.classList.toggle('moCurves', blend);
    chart.classList.toggle('moReturns', !!refrain.span);
    const group = el('div', 'moTrack');
    for (const [lane, caption] of [
      ['shape', 'Shape'],
      ...(blend ? [['blend', 'Blend']] : []),
      ['abstract', 'Abstract'],
      ['sections', 'Sections'],
      ...(refrain.span ? [['refrain', 'Refrain']] : []),
    ]) {
      const l = el('div', 'moLane mo' + cap(lane));
      const tag = lane === 'refrain'
        ? button(caption, () => showRefrain(), 'moLabel moLabelRefrain', 'Edit Refrain')
        : el('div', 'moLabel moLabel' + cap(lane), caption);
      if (lane === 'refrain') {
        tag.id = 'rfOpen';
        press(tag, s.tab === 'refrain');
      }
      chart.append(tag);
      lanes[lane] = l;
      group.append(l);
      l.onclick = (ev) => {
        if (ev.target !== l) return;
        seek(((ev.clientX - l.getBoundingClientRect().left) / l.clientWidth) * length);
      };
      if (lane === 'blend')
        l.title =
          'Entity shares over time. Click to seek. Arrows show rising and falling shares in the cast.';
      if (lane === 'shape' || lane === 'abstract') {
        l.ondblclick = (ev) => {
          if (ev.target === l) add(lane === 'shape' ? 'morph' : 'abstract');
        };
      }
    }
    const w = Math.max(580, timeline.clientWidth * scale - 140);
    if (refrain.span) refrainLane(lanes.refrain);
    const beats = grid.beatAt(length);
    const major = Math.max(1, Math.ceil(((beats / grid.beats) * 55) / w));
    const stride = major > 2 ? grid.beats * major : Math.max(1, Math.ceil((beats * 6) / w));
    for (let i = 0; i < beats; i += stride) {
      const x = grid.secondsAt(i) / length;
      const bar = i / grid.beats;
      const mark = el('i', bar % 1 === 0 ? 'moTick moBar' : 'moTick');
      mark.style.left = pct(x);
      group.append(mark);
      if (bar % major === 0 && x < 0.98) {
        const tick = el('span', '', String(bar + 1));
        tick.style.left = pct(x);
        ruler.append(tick);
      }
    }
    ruler.onclick = (e) =>
      seek(((e.clientX - ruler.getBoundingClientRect().left) / ruler.clientWidth) * length);
    for (const e of events) {
      const chip = button(
        cap(e.kind),
        () => seek(e.time),
        'moSection ' + e.kind,
        cap(e.kind) + ' at ' + timeLabel(e.time)
      );
      chip.style.left = pct(e.time / length);
      chip.style.width = pct((Math.min(e.end, length) - e.time) / length);
      lanes.sections.append(chip);
    }
    // Draw the same fade envelope as Stage, including interrupted fades.
    const curve = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    curve.setAttribute('viewBox', '0 0 360 44');
    curve.setAttribute('preserveAspectRatio', 'none');
    const line = document.createElementNS(curve.namespaceURI, 'polyline');
    const points = [];
    // The blend lane uses the same WASM samples as the abstract lane.
    // Include key boundaries so sub-beat turns remain visible on long tracks.
    const paths = blend ? state.result.motionActors.map(() => []) : [];
    const marks = new Set(Array.from({ length: 361 }, (_, i) => (i * length) / 360));
    if (blend)
      for (const key of shapes) {
        marks.add(key.time);
        if (key.duration && key.end <= length) marks.add(key.end);
      }
    for (const time of [...marks].sort((a, b) => a - b)) {
      const engine = state.base.engine;
      const pose = (engine.voiceAt ?? engine.motionAt)(time, state.result);
      const x = ((360 * time) / length).toFixed(4);
      points.push(x + ',' + (41 - 38 * pose.cue.abstract).toFixed(2));
      if (blend && pose.weights)
        pose.weights.forEach((v, i) => {
          if (pose.flight >= 1 || v <= 0) {
            if (paths[i].length && paths[i].at(-1)) paths[i].push(null);
            return;
          }
          paths[i].push((paths[i].at(-1) ? 'L' : 'M') + x + ' ' + (41 - 38 * v).toFixed(2));
        });
    }
    if (blend) {
      const plot = curve.cloneNode(false);
      plot.setAttribute('aria-label', 'Entity blend weights');
      const cast = new Map(
        Array.from($('sceneCast').children, (a) => [
          a.dataset.actor,
          a.style.getPropertyValue('--ink'),
        ])
      );
      paths.forEach((d, i) => {
        if (!d.length) return;
        const path = document.createElementNS(curve.namespaceURI, 'path');
        const name = state.result.motionActors[i];
        path.dataset.actorCurve = name;
        path.setAttribute('d', d.join(' '));
        path.setAttribute('stroke', cast.get(name) || '#adedff');
        plot.append(path);
      });
      lanes.blend.append(plot);
    }
    line.setAttribute('points', points.join(' '));
    curve.append(line);
    lanes.abstract.append(curve);
    for (const k of keys) {
      if (k.time == null || k.time > length) continue;
      const r = doc.rows[k.index];
      const b = button(
        '',
        () => choose(k.index),
        'moBlock',
        label(r) + ' · ' + cap(r.kind) + ' ' + name(r)
      );
      const tier = tiers.get(k.index);
      if (tier?.ends.length > 1) {
        b.style.top = 'calc(' + pct(tier.row / tier.ends.length) + ' + 2px)';
        b.style.bottom = 'calc(' + pct(1 - (tier.row + 1) / tier.ends.length) + ' + 2px)';
        b.classList.add('moOverlap');
      }
      if (r.kind === 'morph' && doc.dynamics && r.momentum !== 'reset') {
        b.dataset.momentum = 'carry';
        b.dataset.dynamics = 'continuous';
        b.title += ' · Continuous acceleration';
      } else if (r.momentum) {
        b.dataset.momentum = r.momentum;
        b.title += ' · ' + cap(r.momentum) + ' velocity';
      }
      b.dataset.motion = k.index;
      b.dataset.status = k.status;
      b.style.setProperty('--tone', colors[r.kind]);
      b.style.left = pct(k.time / length);
      const end = Math.min(length, k.end);
      b.style.width = pct(Math.max(0, end - k.time) / length);
      const width = ((end - k.time) / length) * w;
      const room =
        keys
          .filter((e) => e.lane === k.lane && e.time > k.time && e.status === 'key')
          .reduce((n, e) => Math.min(n, e.time), length) - k.time;
      const open = tier?.ends.length > 1 ? width : (room / length) * w;
      const caption =
        r.kind === 'abstract'
          ? name(r)
          : width < 58 && open > 90
            ? cap(r.kind)
            : open < 108
              ? r.target
              : cap(r.kind) + ' · ' + r.target;
      const text = el('span', 'moName', caption);
      if (width < 58 && open > 48) {
        text.style.position = 'absolute';
        text.style.left = '100%';
        text.style.width = Math.max(0, open - Math.max(13, width) - 3) + 'px';
        text.style.paddingInline = '5px 0';
      } else if (width < 34) text.hidden = true;
      b.append(el('span', 'moGem'), text);
      if (k.duration > 0) b.append(el('i', 'moEnd'));
      press(b, k.index === s.key && s.tab === 'motion');
      drag(b, lanes[k.lane], k);
      lanes[k.lane].append(b);
    }
    needle = el('i', 'moNeedle');
    group.append(needle);
    chart.append(group);
    timeline.replaceChildren(chart);
    timeline.scrollLeft = scroll;
    const match = matches[s.match];
    const original = match && s.second >= match.sourceStart && s.second < match.sourceEnd;
    const selected = timeline.querySelector('[data-motion][aria-pressed=true]') ??
      timeline.querySelector((original ? '.rfOriginal' : '.rfReturn') + '[aria-pressed=true]');
    if (selected) {
      const area = timeline.getBoundingClientRect(),
        l = selected.getBoundingClientRect().left - area.left;
      if (l > area.width - 22 || l < 0) timeline.scrollLeft += l - area.width / 2;
    }
  }
  function tick() {
    const { s } = get();
    if (needle) needle.style.left = pct(s.second / length);
    const m = matches[s.match];
    if (s.tab === 'refrain' && m && $('rfOriginal')) {
      press($('rfOriginal'), s.second >= m.sourceStart && s.second < m.sourceEnd);
      press($('rfReturn'), s.second >= m.start && s.second < m.end);
      const cursor = $('rfMapCursor');
      if (cursor) {
        const from = s.second >= m.sourceStart && s.second < m.sourceEnd ? m.sourceStart :
          s.second >= m.start && s.second < m.end ? m.start : null;
        cursor.style.display = from === null ? 'none' : '';
        if (from !== null) {
          const x = (s.second - from) * +cursor.dataset.scale;
          cursor.setAttribute('transform', 'translate(' + x + ' ' + (from === m.start ? 32 : 0) + ')');
        }
      }
    }
    const beat = grid.beatAt(s.second);
    $('moPosition').textContent =
      beat < 0
        ? 'PRE-ROLL'
        : 'BAR ' +
          (Math.floor(beat / grid.beats + 1e-8) + 1) +
          '   /   ' +
          fmt(grid.tempoAt(s.second)) +
          ' BPM';
    $('sceneTime').textContent = timeLabel(s.second);
    return Math.max(0, beat);
  }
  function begin() {
    if (!$('moSync').checked || !stage()) return;
    stage().seekSeconds(get().s.second);
    ownsPlayback = !stage().playing;
    if (ownsPlayback) stage().stylePlay();
  }
  function pause() {
    if (ownsPlayback && stage()?.playing) stage().stylePlay();
    ownsPlayback = false;
  }
  function advance(dt) {
    const { s } = get();
    s.second =
      $('moSync').checked && stage()?.playing ? stage().position : (s.second + dt) % length;
  }
  function signals(t) {
    const a = profile.audioAt(t);
    return a ? { kick: a.pulse, bass: a.bass, air: a.brightness } : {};
  }
  let ticket = 0;
  async function load(file) {
    if (!stage() || !file) return;
    stop();
    const id = ++ticket;
    message('Scanning ' + file.name + '…');
    const ok = await stage().loadAudio(file, false);
    if (id !== ticket || !doc || get().s.mode !== 'motion') return;
    if (!ok)
      return message(
        'Cannot decode that recording in this browser. The previous clock is intact.',
        true
      );
    if (refrain.span) focusFirstReturn(get().s);
    else get().s.focusKey = true;
    render();
    message(refrain.span
      ? matches.length + (matches.length === 1 ? ' return in ' : ' returns in ') + file.name
      : 'Motion and styles now follow ' + file.name + '.');
  }
  $('moAudio').onclick = () => $('moFile').click();
  $('moFile').onchange = (e) => {
    load(e.target.files[0]);
    e.target.value = '';
  };
  const workspace = $('sceneWorkspace');
  workspace.addEventListener('dragover', (e) => {
    if (get().s.mode === 'motion' && e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  });
  workspace.addEventListener('drop', (e) => {
    if (get().s.mode === 'motion' && e.dataTransfer.files.length) {
      e.preventDefault();
      load(e.dataTransfer.files[0]);
    }
  });
  function reset() {
    doc = null;
    matches = [];
    refrain = null;
    ticket++;
    pause();
  }
  $('sceneMotion').onclick = () => choose();
  $('moSync').onchange = stop;
  $('moZoomIn').onclick = () => {
    scale = Math.min(32, scale * 2);
    lanes();
    tick();
  };
  $('moZoomOut').onclick = () => {
    scale = Math.max(1, scale / 2);
    lanes();
    tick();
  };
  return {
    setUp,
    sync,
    lanes,
    inspect,
    signals,
    reveal,
    revealGrid,
    gridPanel,
    selectSource,
    choose,
    tick,
    begin,
    pause,
    advance,
    reset,
  };
}
