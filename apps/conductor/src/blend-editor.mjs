import { createAnchorEditor } from './anchor-editor.mjs';
// The text draft is the only persistent edit model. Use Blood's checked
// program even for the graph during a drag, so it matches playback on seek.
export function createBlendEditor({ code, edit, createBlendSource, profile, stage, audition }) {
  const $ = (id) => document.getElementById(id);
  const root = $('blendWorkspace'),
    plot = $('blPlot'),
    chart = $('blChart');
  const selector = $('blSelect'),
    seek = $('blSeek'),
    pan = $('blPan');
  const palette = {
    trance: '#78dcff',
    techno: '#bcf477',
    metal: '#ff775b',
    neutral: '#e0bd94',
  };
  const names = Object.keys(palette);
  const title = (s) => s[0].toUpperCase() + s.slice(1);
  const weight = (mix, key) => mix[key === 'neutral' ? 'other' : key];
  const clean = (n) => +n.toFixed(3);
  const clock = (s, digits = 1) => {
    const t = Math.round(s * 10 ** digits) / 10 ** digits;
    return (
      Math.floor(t / 60) + ':' + (t % 60).toFixed(digits).padStart(digits ? 3 + digits : 2, '0')
    );
  };
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const buttons = [...root.querySelectorAll('[data-bl-rule]')];
  let state,
    source,
    options,
    doc,
    plan,
    index = 0,
    drag,
    pending,
    preview = false;
  let length = 0,
    span = 1,
    start = 0,
    zoom = 1,
    cursor = 0;
  let frame,
    paintFrame,
    last = -Infinity,
    styles,
    constraints,
    sections;
  const past = [],
    future = [];
  const row = () => doc?.rows[index];
  const engine = () => state.base.engine;
  const timeline = () => engine().styleTimeline(state.result);
  const position = (i) => timeline().entries[i]?.time;
  const anchors = createAnchorEditor({
    context: () => ({
      grid: timeline(),
      sections,
      index,
      doc,
      row: row(),
      draft: state.draft,
      cursor,
    }),
    update,
    select,
    clock,
    commitGrid: (g) => commit(() => doc.setGrid(g)),
  });
  const apply = (t, w) => engine().blendAt(t, w, plan);
  const mixAt = (t) => profile.previewAt(t, apply);
  const tell = (message) => ($('blNote').textContent = message);
  const at = (t) => (t - start) / span;
  const timeAt = (x) => {
    const rect = plot.getBoundingClientRect();
    return clean(start + span * clamp((x - rect.left) / rect.width, 0, 1));
  };
  const auditionDraft = () => {
    $('blendAudition').setAttribute('aria-pressed', String(preview));
    $('blendAudition').textContent = preview ? 'End preview' : 'Preview on stage';
    audition(preview ? plan : null);
  };
  function button(label) {
    const b = document.createElement('button');
    b.title = label;
    b.setAttribute('aria-label', label);
    return b;
  }
  function show(stateNow) {
    if (state && stateNow.draft !== state.draft) {
      forget();
      index = 0;
      start = 0;
      zoom = 1;
    }
    state = stateNow;
    plan = state.result;
    ({ source, options } = state.draft.snapshot());
    try {
      if (!plan?.ok) throw Error(plan?.message ?? 'Waiting for the compiler');
      if (!plan.routes?.genre) throw Error('Bind a Track.genre signal in this score first.');
      doc = createBlendSource(source);
      if (doc.rows.length !== (plan.styles?.length ?? 0))
        throw Error('Edit the styles block in the entry file.');
    } catch (e) {
      hide();
      doc = null;
      $('blendBody').hidden = true;
      $('blendFault').hidden = false;
      $('blendFault').querySelector('p').textContent = e.message;
      return;
    }
    $('blendBody').hidden = false;
    $('blendFault').hidden = true;
    index = clamp(index, 0, Math.max(0, doc.rows.length - 1));
    tell('');
    pending = drag = null;
    $('blendUndo').disabled = !past.length;
    $('blendRedo').disabled = !future.length;
    $('blendAdd').disabled = doc.rows.filter((r) => r.kind === 'at').length >= 64;
    auditionDraft();
    layout();
    inspect();
    if (!frame) frame = requestAnimationFrame(loop);
  }
  function hide() {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(paintFrame);
    frame = paintFrame = 0;
    preview = false;
    drag = pending = null;
    auditionDraft();
  }
  function forget() {
    past.length = future.length = 0;
    hide();
  }
  // A textarea's offsets count CRLF as a single character.
  function selectSource(caret) {
    if (!doc) return;
    const pos = (n) => source.slice(0, n).replace(/\r\n?/g, '\n').length;
    const i = doc.rows.findIndex((r) => pos(r.start) <= caret && caret <= pos(r.end));
    if (i < 0) return;
    const time = position(i);
    if (time != null && (at(time) < 0 || at(time) > 1)) {
      start = time - span / 2;
      layout();
    }
    select(i, false);
  }
  function reveal() {
    if (!doc || !state.result?.ok) return code();
    code(options.filename, row());
  }
  function remember() {
    return { source, index };
  }
  function check(text) {
    const result = engine().check(text, options);
    if (!result.ok) throw Error(result.message + ' · line ' + result.line);
    return result;
  }
  function commit(make, selected = index) {
    cancelAnimationFrame(paintFrame);
    paintFrame = 0;
    pending = null;
    try {
      const text = make();
      if (text !== source) {
        check(text);
        const next =
          typeof selected === 'function' ? selected(createBlendSource(text).rows) : selected;
        past.push(remember());
        if (past.length > 50) past.shift();
        future.length = 0;
        index = next;
        edit(text);
        return;
      }
    } catch (e) {
      tell(e.message);
    }
    restore();
  }
  function history(from, to) {
    if (!from.length) return;
    const target = from.at(-1);
    try {
      check(target.source);
    } catch (e) {
      tell(e.message);
      return;
    }
    to.push(remember());
    from.pop();
    index = target.index;
    edit(target.source);
  }
  function restore() {
    cancelAnimationFrame(paintFrame);
    paintFrame = 0;
    drag = pending = null;
    plan = state.result;
    auditionDraft();
    layout();
    inspect();
  }
  function update(edits) {
    commit(
      () => doc.update(index, edits),
      () => doc.updateIndex(index, edits)
    );
  }
  function change(field, value) {
    update({ [field]: value });
  }
  // Coalesce pointer events. A continuous gesture contributes one undo step.
  function trial(field, value) {
    pending = { field, value };
    if (paintFrame) return;
    paintFrame = requestAnimationFrame(() => {
      paintFrame = 0;
      if (!pending) return;
      try {
        plan = check(doc.update(index, { [pending.field]: pending.value }));
        if (preview) audition(plan, true);
        tell('');
        draw();
        paintCursor();
      } catch (e) {
        tell(e.message);
      }
    });
  }
  function key(e) {
    if (!doc) return;
    if (e.key === 'Escape' && (drag || pending)) {
      e.preventDefault();
      restore();
      return;
    }
    if (e.target.matches('input[type=number],select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) history(future, past);
      else history(past, future);
    }
  }
  function add(t) {
    const { anchor, seconds } = anchors.newPosition(t);
    const duplicate = timeline().entries.find(
      (e) => e.status === 'key' && Math.abs(e.time - seconds) < 1e-7
    );
    if (duplicate) {
      select(duplicate.index);
      tell('A key already exists here. Seek to another time first.');
      return;
    }
    const mix = mixAt(seconds);
    const amounts = Object.fromEntries(names.map((k) => [k, Math.round(100 * weight(mix, k))]));
    const next = { kind: 'at', ...anchor, ...amounts, amount: 1, curve: 'smooth' };
    commit(
      () => doc.add(next),
      () => doc.addIndex(next)
    );
  }
  function rule(kind) {
    const found = doc.rows.findIndex((r) => r.kind === kind);
    if (found >= 0) return select(found);
    const [trance, techno, metal, neutral, attack, release] = {
      buildup: [90, 10, 0, 0, 6, 1],
      drop: [0, 28, 72, 0, 0, 5],
      breakdown: [20, 0, 0, 80, 2, 4],
    }[kind];
    commit(
      () => doc.add({ kind, trance, techno, metal, neutral, attack, release, amount: 0.85 }),
      (rows) => rows.findIndex((r) => r.kind === kind)
    );
  }
  function jump(t) {
    if (!length || !stage()) return;
    cursor = clamp(t, 0, length);
    seek.value = cursor;
    stage().seekSeconds(cursor);
  }
  function select(i, move = true) {
    index = i;
    tell('');
    const r = row();
    if (move) {
      const event = sections.find((e) => e.kind === r.kind);
      const time = r.kind === 'at' ? position(i) : event?.time;
      if (time != null) {
        jump(time);
        if (at(time) < 0 || at(time) > 1) {
          start = time - span / 2;
          layout();
        }
      }
    }
    inspect();
  }
  function inspect() {
    const r = row();
    selector.value = index;
    $('blEdit').hidden = !r;
    $('blEmpty').hidden = !!r;
    for (const pin of $('blPins').children)
      pin.setAttribute('aria-pressed', String(+pin.dataset.index === index));
    for (const b of [...buttons, ...$('blSpans').children]) {
      const kind = b.dataset.blRule || b.dataset.blKind;
      b.setAttribute('aria-pressed', String(kind === r?.kind));
    }
    $('blHint').hidden = !r;
    if (!r) return;
    $('blAt').hidden = r.kind !== 'at';
    $('blOn').hidden = r.kind === 'at';
    for (const field of ['time', 'curve', 'attack', 'release'])
      $('bl' + title(field)).value = r[field] ?? '';
    for (const k of names) {
      $('blValue' + title(k)).value = r[k];
      paintFader(k, r[k]);
    }
    paintFader('amount', r.amount * 100);
    $('blHint').textContent =
      r.kind === 'at'
        ? 'Drag diamonds to retime. Double-click the chart to add a key. The curve leads to the next key.'
        : 'This mix overlays every detected ' +
          r.kind +
          '. Attack fades in from the start. Release fades out before the next section.';
    if (r.kind !== 'at' && !sections.some((e) => e.kind === r.kind)) {
      $('blHint').textContent =
        'No ' +
        r.kind +
        ' detected here. This rule will activate on recordings with a ' +
        r.kind +
        '.';
    }
    anchors.inspect();
  }
  function paintFader(field, value) {
    const input = $('bl' + title(field));
    input.value = value;
    input.style.setProperty('--pct', value + '%');
    if (field === 'amount')
      $('blPower').querySelector('output').textContent = clean(value) + '%';
  }
  function fader(field) {
    const input = $('bl' + title(field));
    const read = () => (field === 'amount' ? +input.value / 100 : +input.value);
    input.oninput = () => {
      if (field !== 'amount') $('blValue' + title(field)).value = input.value;
      paintFader(field, +input.value);
      trial(field, read());
    };
    input.onchange = () => change(field, read());
    input.onpointercancel = restore;
    input.onpointerup = () => {
      // Dragging back to the original value can suppress the change event.
      requestAnimationFrame(() => {
        if (pending?.field === field) change(field, read());
      });
    };
  }
  for (const k of names) {
    const label = document.createElement('label');
    label.style.setProperty('--tint', palette[k]);
    label.htmlFor = 'bl' + title(k);
    const name = document.createElement('span');
    name.textContent = title(k);
    const range = document.createElement('input');
    const number = document.createElement('input');
    range.type = 'range';
    range.min = 0;
    range.max = 100;
    range.step = '0.1';
    range.id = label.htmlFor;
    number.type = 'number';
    number.min = 0;
    number.max = 100;
    number.step = 'any';
    number.id = 'blValue' + title(k);
    number.setAttribute('aria-label', title(k) + ' relative weight');
    number.onchange = () => change(k, number.valueAsNumber);
    label.append(name, range, number);
    $('blWeights').append(label);
    fader(k);
    const nameTag = name.cloneNode(true);
    nameTag.style.setProperty('--tint', palette[k]);
    const b = document.createElement('b');
    b.id = 'blRead' + title(k);
    nameTag.append(b);
    $('blReadout').append(nameTag);
  }
  fader('amount');
  for (const field of ['time', 'attack', 'release']) {
    const el = $('bl' + title(field));
    el.onchange = () => change(field, el.valueAsNumber);
  }
  $('blCurve').onchange = (e) => change('curve', e.target.value);
  selector.onchange = () => select(+selector.value);
  $('blSource').onclick = $('blendRepair').onclick = reveal;
  $('blendUndo').onclick = () => history(past, future);
  $('blendRedo').onclick = () => history(future, past);
  $('blRemove').onclick = () => commit(() => doc.remove(index));
  $('blendAdd').onclick = () => add(cursor);
  $('blendAudition').onclick = () => {
    preview = !preview;
    auditionDraft();
  };
  $('blendPlay').onclick = () => stage()?.stylePlay();
  for (const b of buttons) b.onclick = () => rule(b.dataset.blRule);
  function magnify(ratio) {
    const focus = at(cursor) >= 0 && at(cursor) <= 1 ? cursor : start + span / 2;
    zoom = clamp(zoom * ratio, 1, 128);
    start = focus - span / ratio / 2;
    layout();
    inspect();
  }
  $('blendIn').onclick = () => magnify(2);
  $('blendOut').onclick = () => magnify(0.5);
  pan.oninput = () => {
    start = +pan.value;
    layout();
    inspect();
  };
  $('adSnap').onchange = draw;
  seek.oninput = () => jump(+seek.value);
  seek.ondblclick = (e) => add(timeAt(e.clientX));
  function makePin(r, i, second) {
    const b = button('Key at ' + r.time + ' seconds · drag to retime or use arrow keys');
    b.className = 'blPin';
    b.dataset.index = i;
    b.style.left = at(second) * 100 + '%';
    anchors.pin(b, r, second);
    b.onpointerdown = (e) => {
      if (e.button || drag) return;
      select(i, false);
      drag = { b, id: e.pointerId, x: e.clientX };
      b.setPointerCapture(e.pointerId);
    };
    b.onpointermove = (e) => {
      if (drag?.b !== b || drag.id !== e.pointerId) return;
      if (!drag.moved && Math.abs(e.clientX - drag.x) < 3) return;
      drag.moved = true;
      const pos = anchors.place(timeAt(e.clientX), r, e.altKey);
      drag.pos = pos;
      b.style.left = clamp(at(pos.seconds), 0, 1) * 100 + '%';
      $(pos.field === 'offset' ? 'adOffset' : 'blTime').value = pos.value;
      $('adPosition').textContent =
        pos.seconds < 0 ? 'Before track start' : clock(pos.seconds, 3);
      trial(pos.field, pos.value);
    };
    b.onpointerup = (e) => {
      if (drag?.b !== b || drag.id !== e.pointerId) return;
      const { pos } = drag;
      drag = null;
      if (pos) change(pos.field, pos.value);
      const time = position(index);
      if (time != null) jump(time);
    };
    b.onlostpointercapture = () => {
      if (drag?.b === b) restore();
    };
    b.onclick = (e) => {
      if (!e.detail) select(i);
    };
    b.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      select(i, false);
      update(anchors.nudge(r, e.key === 'ArrowRight' ? 1 : -1, e.shiftKey));
      $('blPins').querySelector('[aria-pressed=true]')?.focus();
    };
    return b;
  }
  function layout() {
    styles = profile.styles;
    length = styles.at(-1)?.time ?? 0;
    const grid = timeline();
    const full = Math.max(length || 30, ...grid.entries.map((e) => e.time || 0));
    selector.replaceChildren(...doc.rows.map((r, i) => new Option(anchors.label(r), i)));
    span = full / zoom;
    start = clamp(start, 0, full - span);
    sections = engine().styleSections(state.result);
    anchors.setup();
    pan.hidden = zoom === 1;
    pan.max = full - span;
    pan.value = start;
    $('blendIn').disabled = zoom === 128;
    $('blendOut').disabled = zoom === 1;
    seek.min = start;
    seek.max = start + span;
    const locked = !profile.follow;
    const off = names.filter((k) => profile.excluded(k));
    $('blWarning').textContent = [
      ...(locked
        ? ['Style locked. Choose Follow audio to see the timeline on stage.']
        : profile.follow < 1
          ? ['Mixer follows ' + Math.round(profile.follow * 100) + '% of the timeline.']
          : []),
      ...(off.length ? ['Excluded styles · ' + off.map(title).join(', ')] : []),
      ...(length && full > length ? ['Shaded keys are beyond this recording.'] : []),
    ].join(' ');
    $('blendDuration').textContent = length ? ' / ' + clock(length) : '';
    $('blPins').replaceChildren();
    for (const entry of grid.entries) {
      const { time, index: i } = entry;
      if (entry.status === 'key' && at(time) >= 0 && at(time) <= 1)
        $('blPins').append(makePin(doc.rows[i], i, time));
    }
    $('blSpans').replaceChildren();
    for (const e of sections) {
      const left = Math.max(0, at(e.time)),
        right = Math.min(1, at(e.end));
      if (right <= left) continue;
      const b = button(
        title(e.kind) +
          ' · ' +
          clock(e.time) +
          ' – ' +
          clock(e.end) +
          ' · ' +
          Math.round(e.bpm) +
          ' BPM · ' +
          Math.round(e.confidence * 100) +
          '% confidence'
      );
      b.dataset.blKind = e.kind;
      b.style.left = left * 100 + '%';
      b.style.width = (right - left) * 100 + '%';
      b.textContent = title(e.kind);
      b.onclick = () => {
        rule(e.kind);
        jump(e.time);
      };
      $('blSpans').append(b);
    }
    for (const b of buttons) {
      const kind = b.dataset.blRule;
      const exists = doc.rows.some((r) => r.kind === kind);
      const count = sections.filter((e) => e.kind === kind).length;
      b.querySelector('small').textContent = exists ? String(count) : '＋';
      b.title = (exists ? 'Edit' : 'Add') + ' reaction · ' + count + ' detected';
    }
    $('blRuleNote').textContent = sections.length
      ? sections.length + ' detected sections'
      : 'No sections detected';
    draw();
    paintCursor();
  }
  function paintCursor() {
    if (!doc) return;
    cursor = profile.position;
    anchors.tick(cursor);
    const left = at(cursor);
    $('blPlayhead').hidden = left < 0 || left > 1;
    $('blPlayhead').style.left = clamp(left, 0, 1) * 100 + '%';
    $('blendTime').textContent = clock(cursor);
    if (!seek.matches(':active')) seek.value = cursor;
    const player = stage();
    $('blendPlay').disabled = seek.disabled = !length || !player;
    $('blendAudition').disabled = !player;
    $('blendPlay').classList.toggle('running', !!player?.playing);
    $('blendPlay').setAttribute(
      'aria-label',
      player?.playing ? 'Pause recording' : 'Play recording'
    );
    const mix = mixAt(cursor);
    const levels = names.map((k) => weight(mix, k) * 100);
    const shown = levels.map(Math.floor);
    const order = [0, 1, 2, 3].sort((a, b) => levels[b] - shown[b] - (levels[a] - shown[a]));
    const more = 100 - shown.reduce((a, b) => a + b, 0);
    for (let i = 0; i < more; i++) shown[order[i]]++;
    names.forEach((k, i) => ($('blRead' + title(k)).textContent = shown[i] + '%'));
  }
  function config() {
    return [
      profile.follow,
      ...Object.values(profile.base),
      profile.tagsEnabled,
      profile.detected,
      ...names.map((k) => profile.excluded(k)),
    ].join('/');
  }
  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (now - last < 65) return;
    last = now;
    if (
      !drag &&
      !pending &&
      (styles !== profile.styles ||
        sections !== engine().styleSections(state.result) ||
        constraints !== config())
    ) {
      layout();
      inspect();
    } else paintCursor();
  }
  function draw() {
    if (!doc) return;
    constraints = config();
    const w = chart.clientWidth,
      h = chart.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    chart.width = Math.round(w * dpr);
    chart.height = Math.round(h * dpr);
    const g = chart.getContext('2d');
    g.scale(dpr, dpr);
    const top = 30,
      bottom = h - 30,
      high = bottom - top;
    const count = Math.min(1500, Math.ceil(w));
    const bands = Array.from({ length: 5 }, () => []);
    for (let x = 0; x <= count; x++) {
      const mix = mixAt(start + (span * x) / count);
      let y = top;
      bands[0].push(y);
      names.forEach((k, i) => {
        y += weight(mix, k) * high;
        bands[i + 1].push(y);
      });
    }
    g.save();
    g.beginPath();
    g.roundRect(0, top, w, high, 5);
    g.clip();
    g.fillStyle = '#0a0f1d';
    g.fillRect(0, top, w, high);
    names.forEach((k, i) => {
      const c = palette[k];
      const grad = g.createLinearGradient(0, top, 0, bottom);
      grad.addColorStop(0, c + 'cb');
      grad.addColorStop(1, c + '7a');
      g.beginPath();
      for (let x = 0; x <= count; x++) g.lineTo((w * x) / count, bands[i][x]);
      for (let x = count; x >= 0; x--) g.lineTo((w * x) / count, bands[i + 1][x]);
      g.fillStyle = grad;
      g.closePath();
      g.fill();
      g.lineWidth = 1.1;
      g.strokeStyle = c;
      g.stroke();
      // Fine contours make narrowing layers legible on a dark stage.
      g.lineWidth = 0.6;
      g.strokeStyle = '#0c152337';
      for (let j = 1; j <= 6; j++) {
        g.beginPath();
        for (let x = 0; x <= count; x++)
          g.lineTo((w * x) / count, bands[i][x] + ((bands[i + 1][x] - bands[i][x]) * j) / 7);
        g.stroke();
      }
    });
    if (length && at(length) < 1) {
      g.fillStyle = '#090d1bc2';
      g.fillRect(Math.max(0, at(length)) * w, top, w, high);
    }
    for (const e of sections) {
      const x = at(e.time) * w;
      if (x < 0 || x > w) continue;
      g.fillStyle = '#fff9';
      g.fillRect(x, top, 1, high);
    }
    g.setLineDash([3, 4]);
    g.strokeStyle = '#0a1422ca';
    g.lineWidth = 1.4;
    for (const r of engine().styleTimeline(plan).entries) {
      if (r.status !== 'key') continue;
      const x = at(r.time) * w;
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, bottom);
      g.stroke();
    }
    g.restore();
    g.font = '11px Consolas, monospace';
    anchors.ruler(g, w, top, bottom, start, span);
    const divisions = Math.max(2, Math.floor(w / 95));
    for (let i = 0; i <= divisions; i++) {
      const x = (w * i) / divisions;
      g.textAlign = i === 0 ? 'left' : i === divisions ? 'right' : 'center';
      g.fillStyle = '#b8c5dc';
      g.fillText(clock(start + (span * i) / divisions, span < 4 ? 2 : 1), x, 12);
      if (timeline().adaptive) continue;
      g.fillStyle = '#ffffff38';
      g.fillRect(x, 19, 1, bottom - 19);
      if (i < divisions)
        for (let j = 1; j < 5; j++) g.fillRect(x + (j * w) / divisions / 5, 24, 1, 5);
    }
  }
  new ResizeObserver(() => {
    if (frame) draw();
  }).observe(plot);
  return { show, hide, forget, reveal, key, selectSource, select };
}
