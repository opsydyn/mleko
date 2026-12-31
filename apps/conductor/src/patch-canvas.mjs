// Display the checked draft, not a second saved graph. Positions, selection
// and viewport are session state. Only source edits enter the project ZIP.
export function createPatchCanvas({ model, edit, code, meters }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('modules'),
    area = $('patchCanvas'),
    world = $('patchWorld'),
    nodes = $('patchNodes'),
    cables = $('patchCables'),
    details = $('patchDetails'),
    blocked = $('patchBlocked');
  const el = (tag, style, text) => {
    const node = document.createElement(tag);
    if (style) node.className = style;
    if (text != null) node.textContent = text;
    return node;
  };
  function button(label, title, action, style = '') {
    const b = el('button', style, label);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.onclick = action;
    return b;
  }
  function select(title, items, value, action) {
    const s = el('select');
    s.title = title;
    s.setAttribute('aria-label', title);
    for (const text of items) s.add(new Option(text, text));
    s.value = value;
    s.onchange = () => action(s.value);
    return s;
  }
  const svg = (tag, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) n.setAttribute(key, value);
    return n;
  };
  const icons = {
    genre:
      'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM5 12a7 7 0 0 1 7-7m7 7a7 7 0 0 1-7 7',
    audio: 'M2 10v4m4-8v12m4-15v18m4-13v8m4-11v14m4-9v4',
    field: 'M2 12h3l3-8 4 16 4-13 3 5h3',
    pearls: 'M6 4v16M12 8v8M18 5v14M2 12h20',
    signal: 'M2 16c5 0 5-10 10-10s5 10 10 10',
    cast: 'M12 2 3 8v9l9 5 9-5V8ZM3 8l9 5 9-5m-9 5v9',
    surface: 'M2 6q5-4 10 0t10 0M2 12q5-4 10 0t10 0M2 18q5-4 10 0t10 0',
    scene: 'M12 2 22 12 12 22 2 12ZM12 7l5 5-5 5-5-5Z',
    milk: 'M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13ZM9 15q0 3 3 3',
  };
  function icon(kind) {
    const s = svg('svg', { viewBox: '0 0 24 24', width: 17, height: 17, 'aria-hidden': true });
    s.append(
      svg('path', {
        d: icons[kind],
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.7,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      })
    );
    return s;
  }
  const sources = new Map(),
    sinks = new Map(),
    coords = new Map(),
    cards = new Map(),
    readouts = new Map();
  const back = [],
    forward = [];
  const short = (name) => name.split('.').at(-1);
  const file = (path) =>
    path
      .split('/')
      .pop()
      .replace(/\.mleko$/, '');
  const entityKey = (name) => name.endsWith(':entity');
  const actorSlot = (name) => /\.(morph|scatter)$/.test(name);
  const type = (name) => (graph.actors.includes(name) ? 'Entity' : 'Signal');
  let graph,
    state,
    active,
    armed,
    pointer,
    mix = false,
    view = { x: 0, y: 0, k: 1 },
    fitted = true;
  let bankKey,
    qKey,
    interval,
    candidateTimer,
    workspace,
    opened = false;
  const initial = 'Drag an output to an input, or select two sockets. Diamonds connect entities.';
  function hint(text = initial, error = false) {
    $('patchHint').textContent = text;
    $('patchHint').classList.toggle('fault', error);
  }
  function forget() {
    back.length = forward.length = 0;
    history();
  }
  function history() {
    $('patchBack').disabled = !back.length;
    $('patchForward').disabled = !forward.length;
  }
  function perform(make, focus, message) {
    disarm();
    try {
      const text = make();
      if (text === graph.source) return hint('Already connected.');
      back.push(graph.source);
      if (back.length > 40) back.shift();
      forward.length = 0;
      active = focus;
      edit(text);
      hint(message || 'Draft updated. Apply project to hear and see the change.');
    } catch (error) {
      hint(error.message, true);
    }
  }
  function restore(from, to) {
    if (!from.length || !graph) return;
    to.push(graph.source);
    edit(from.pop());
    hint('Patch restored in the draft.');
  }
  $('patchBack').onclick = () => restore(back, forward);
  $('patchForward').onclick = () => restore(forward, back);
  function setMix(value) {
    mix = value;
    $('patchMix').setAttribute('aria-pressed', String(mix));
    $('patchReplace').setAttribute('aria-pressed', String(!mix));
    hint(
      mix
        ? 'Mix adds a source to the existing expression.'
        : 'Replace changes the whole expression. To keep the math, change one source below.'
    );
  }
  $('patchMix').onclick = () => setMix(true);
  $('patchReplace').onclick = () => setMix(false);

  // The world uses fixed logical coordinates. Measure actual port centres
  // after layout, so moving a node never breaks its cables.
  function transform() {
    area.scrollLeft = area.scrollTop = 0;
    world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.k + ')';
    $('patchFit').textContent = Math.round(100 * view.k) + '%';
  }
  function fit(all = false) {
    if (!opened || !graph || !cards.size || !area.clientWidth) return;
    const rects = [...cards.values()];
    const x = Math.min(...rects.map((c) => c.offsetLeft)),
      y = Math.min(...rects.map((c) => c.offsetTop));
    const w = Math.max(...rects.map((c) => c.offsetLeft + c.offsetWidth)) - x;
    const h = Math.max(...rects.map((c) => c.offsetTop + c.offsetHeight)) - y;
    const k = Math.min(1.42, (area.clientWidth - 38) / w, (area.clientHeight - 34) / h);
    // Keep ports legible on a phone. Scroll by dragging a blank area.
    view.k = all ? Math.max(0.15, k) : Math.max(area.clientWidth < 600 ? 0.76 : 0.6, k);
    view.x = Math.max(18, (area.clientWidth - w * view.k) / 2) - x * view.k;
    view.y = Math.max(16, (area.clientHeight - h * view.k) / 2) - y * view.k;
    fitted = true;
    transform();
  }
  function zoom(factor, x = area.clientWidth / 2, y = area.clientHeight / 2) {
    const k = Math.min(2.2, Math.max(0.32, view.k * factor));
    view.x = x + ((view.x - x) * k) / view.k;
    view.y = y + ((view.y - y) * k) / view.k;
    view.k = k;
    fitted = false;
    transform();
  }
  $('patchAll').onclick = $('patchFit').onclick = () => fit(true);
  for (const control of document.querySelectorAll('[data-jump]')) {
    control.onclick = () => {
      const column = Number(control.dataset.jump);
      const group = [...cards.values()].filter((box) => {
        const kind = box.dataset.node.split(':')[0];
        return (
          (['genre', 'audio', 'field', 'bank'].includes(kind)
            ? 0
            : ['signal', 'cast'].includes(kind)
              ? 1
              : 2) === column
        );
      });
      if (!group.length) return;
      const x = Math.min(...group.map((node) => node.offsetLeft));
      const y = Math.min(...group.map((node) => node.offsetTop));
      const bottom = Math.max(...group.map((node) => node.offsetTop + node.offsetHeight));
      view.k = Math.max(
        0.78,
        Math.min(1.35, (area.clientWidth - 48) / 192, (area.clientHeight - 24) / (bottom - y))
      );
      view.x = area.clientWidth / 2 - (x + 96) * view.k;
      view.y = Math.max(12, (area.clientHeight - (bottom - y) * view.k) / 2) - y * view.k;
      fitted = false;
      transform();
    };
  }
  $('patchPlus').onclick = () => zoom(1.18);
  $('patchMinus').onclick = () => zoom(1 / 1.18);
  $('patchArrange').onclick = () => {
    coords.clear();
    fitted = true;
    draw();
  };
  $('patchExpand').onclick = () => {
    const full = panel.classList.toggle('patchFull');
    $('patchExpand').setAttribute('aria-pressed', String(full));
    $('patchExpand').title = full ? 'Show performance' : 'Expand canvas';
    fit();
  };
  new ResizeObserver(() => {
    if (fitted) fit();
  }).observe(area);
  area.onwheel = (e) => {
    if (!graph) return;
    e.preventDefault();
    const r = area.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey || !e.deltaX)
      zoom(Math.exp(-e.deltaY * 0.0017), e.clientX - r.left, e.clientY - r.top);
    else {
      fitted = false;
      view.x -= e.deltaX;
      view.y -= e.deltaY;
      transform();
    }
  };
  function center(port) {
    const r = port.getBoundingClientRect(),
      o = world.getBoundingClientRect();
    return [(r.left + r.width / 2 - o.left) / view.k, (r.top + r.height / 2 - o.top) / view.k];
  }
  function route(a, b, bridge, laneIndex = 0, lanes = 1) {
    const [x, y] = a,
      [u, v] = b;
    const dx = Math.max(45, Math.abs(u - x) * 0.47);
    // Bypass the signal cards through the open channels between rows.
    if (bridge && u - x > 355) {
      const lane = [95, 201, 308].reduce((best, n) =>
        Math.abs(n - (y + v) / 2) < Math.abs(best - (y + v) / 2) ? n : best
      );
      const h = lane + (laneIndex - (lanes - 1) / 2) * Math.min(4, 12 / lanes);
      return (
        'M' +
        x +
        ',' +
        y +
        ' C' +
        (x + 64) +
        ',' +
        y +
        ' ' +
        (x + 54) +
        ',' +
        h +
        ' ' +
        (x + 111) +
        ',' +
        h +
        ' H' +
        (u - 111) +
        ' C' +
        (u - 54) +
        ',' +
        h +
        ' ' +
        (u - 64) +
        ',' +
        v +
        ' ' +
        u +
        ',' +
        v
      );
    }
    if (u < x && bridge) {
      const h = (y + v) / 2;
      return (
        'M' +
        x +
        ',' +
        y +
        ' C' +
        (x + 55) +
        ',' +
        y +
        ' ' +
        (x + 55) +
        ',' +
        h +
        ' ' +
        x +
        ',' +
        h +
        ' H' +
        u +
        ' C' +
        (u - 55) +
        ',' +
        h +
        ' ' +
        (u - 55) +
        ',' +
        v +
        ' ' +
        u +
        ',' +
        v
      );
    }
    return (
      'M' + x + ',' + y + ' C' + (x + dx) + ',' + y + ' ' + (u - dx) + ',' + v + ' ' + u + ',' + v
    );
  }
  function wire() {
    cables.replaceChildren();
    const positions = new Map();
    function point(port) {
      if (!positions.has(port)) positions.set(port, center(port));
      return positions.get(port);
    }
    const bundles = new Map();
    const routes = [];
    for (const { from, to, ref } of graph.edges) {
      const a = sources.get(from),
        b = sinks.get(to);
      if (!a || !b) continue;
      const start = point(a),
        end = point(b);
      const group =
        end[0] - start[0] > 355
          ? Math.max(0, Math.min(2, Math.round(((start[1] + end[1]) / 2 - 95) / 106)))
          : -1;
      if (!bundles.has(group)) bundles.set(group, []);
      const bundle = bundles.get(group);
      const item = { start, end, from, to, ref, a, bundle };
      bundle.push(item);
      routes.push(item);
    }
    for (const bundle of bundles.values()) bundle.sort((a, b) => a.end[1] - b.end[1]);
    for (const item of routes) {
      const { start, end, from, to, ref, a, bundle } = item;
      const d = route(start, end, true, bundle.indexOf(item), bundle.length);
      const line = svg('path', {
        d,
        'data-from': from,
        'data-to': to,
        stroke: getComputedStyle(a).color,
      });
      if (entityKey(to)) line.setAttribute('stroke-dasharray', '5 4');
      const hit = svg('path', { d, class: 'patchHit' });
      hit.onclick = () => {
        disarm();
        inspect(to.split(':')[0], ref);
      };
      hit.onpointerenter = () => line.classList.add('hot');
      hit.onpointerleave = () => line.classList.remove('hot');
      cables.append(line, hit);
    }
    highlight();
  }
  function highlight() {
    for (const line of cables.querySelectorAll('path[data-from]')) {
      const { from, to } = line.dataset;
      line.classList.toggle(
        'hot',
        armed ? from === armed : to.split(':')[0] === active || from === active
      );
      line.classList.toggle('muted', !!armed && from !== armed);
    }
    for (const [name, port] of sources) port.setAttribute('aria-pressed', String(name === armed));
    for (const [name, port] of sinks) {
      port.closest('.patchRow').classList.toggle('chosen', name.split(':')[0] === active);
      port.classList.toggle('available', !!armed && (type(armed) === 'Entity') === entityKey(name));
    }
  }
  function disarm() {
    armed = null;
    highlight();
  }
  function arm(name) {
    if (armed === name) {
      disarm();
      hint();
      return;
    }
    armed = name;
    highlight();
    hint(
      name +
        '  ·  ' +
        type(name) +
        '  →  ' +
        (type(name) === 'Entity'
          ? 'Select a diamond on morph or scatter.'
          : 'Select a round input to ' + (mix ? 'mix.' : 'replace its expression.'))
    );
  }
  function connect(to) {
    if (!armed) return inspect(to.split(':')[0]);
    const from = armed;
    perform(
      () => graph.connect(from, to, mix),
      to.split(':')[0],
      from + '  →  ' + to.replace(':entity', ' target') + '   ·   Draft updated'
    );
  }
  function socket(out, name, kind = 'Signal') {
    const action = out ? () => arm(name) : () => connect(name);
    const b = button(
      '',
      (out ? 'Output ' : 'Input ') + name + ' · ' + kind,
      action,
      'patchJack ' + (out ? 'jackOut' : 'jackIn')
    );
    if (kind === 'Entity') b.classList.add('diamond');
    b.dataset[out ? 'out' : 'in'] = name;
    (out ? sources : sinks).set(name, b);
    b.classList.toggle(
      'wired',
      graph.edges.some((e) => (out ? e.from : e.to) === name)
    );
    return b;
  }
  function card(key, kind, title, sub, x, y, role) {
    const box = el('div', 'patchNode ' + kind);
    box.dataset.node = key;
    const pos = coords.get(key) ?? { x, y };
    box.style.left = pos.x + 'px';
    box.style.top = pos.y + 'px';
    const head = el('div', 'nodeHead');
    head.append(icon(kind), el('strong', '', title));
    const imported = graph.ports.imports.find((i) => i.role === role);
    if (imported) {
      const b = button(
        file(imported.path) + ' ⌄',
        'Swap ' + role + ' · ' + imported.path,
        () => instruments(imported),
        'instrumentChip'
      );
      b.dataset.instrument = role;
      head.append(b);
    } else head.append(el('small', '', sub));
    box.append(head);
    nodes.append(box);
    cards.set(key, box);
    return box;
  }
  function meter(row, key) {
    const value = el('span', 'patchMeter');
    value.append(el('i'));
    row.append(value);
    readouts.set(key, value);
  }
  function sample() {
    const frame = state.draft.changed().length ? null : meters();
    for (const [key, bar] of readouts) {
      let n = frame?.[key] ?? frame?.milk?.[key];
      if (key.includes('.genre.')) {
        const dominant = frame?.genre === short(key);
        n = frame?.weights?.[short(key)] ?? (frame?.genre ? Number(dominant) : undefined);
        bar.parentElement.classList.toggle('activeGate', dominant);
        bar.parentElement.dataset.percent = Number.isFinite(n) ? Math.round(n * 100) + '%' : '–';
      } else if (key.includes('.audio.')) n = frame?.audio?.[short(key)];
      const amount = Number.isFinite(n) ? Math.min(1, Math.abs(n)) : 0;
      bar.firstChild.style.transform = 'scaleX(' + amount + ')';
      bar.title = Number.isFinite(n)
        ? 'Applied value ' + n.toFixed(3)
        : 'Meter available on the applied Stage';
    }
  }
  function inputRow(box, name, label, actor) {
    const row = el('div', 'patchRow inputRow');
    const text = button(label, 'Select ' + name, () => arm(name), 'jackLabel');
    row.append(text);
    if (actor) row.append(el('small', '', actor));
    else if (name.includes('.genre.') || name.includes('.audio.')) meter(row, name);
    else if (
      ['sideEnergy', 'midEnergy', 'level', 'correlation', 'pulse'].includes(short(name)) &&
      !name.includes('[')
    )
      meter(row, short(name));
    row.append(socket(true, name, actor ? 'Entity' : 'Signal'));
    box.append(row);
    return row;
  }
  function destRow(box, name) {
    const row = el('div', 'patchRow destRow');
    row.append(
      socket(false, name),
      button(
        short(name),
        'Inspect ' + name,
        () => (armed ? connect(name) : inspect(name)),
        'jackLabel'
      )
    );
    if (graph.rows.has(name)) meter(row, short(name));
    else row.append(el('small', '', 'open'));
    box.append(row);
    if (actorSlot(name) && graph.rows.has(name)) {
      const target = el('div', 'patchRow actorRow');
      target.append(
        socket(false, name + ':entity', 'Entity'),
        button(
          graph.rows.get(name).actor,
          'Retarget ' + name,
          () => (armed ? connect(name + ':entity') : inspect(name)),
          'jackLabel'
        ),
        el('small', '', 'Entity')
      );
      box.append(target);
    }
    return row;
  }
  function extra(box, names, selected, used, label, onchoose, render) {
    for (const name of names.filter((n) => used.has(n))) render(name);
    const free = names.filter((n) => !used.has(n));
    if (!free.length) return;
    const name = free.includes(selected) ? selected : free[0];
    const row = render(name);
    const dropdown = select(label, free, name, (value) => {
      onchoose(value);
      draw();
    });
    for (const opt of dropdown.options)
      opt.textContent = opt.value.includes('[')
        ? 'Key ' + opt.value.match(/\d+/)[0] + ' · pulse'
        : opt.value.split('.').at(-1);
    row.querySelector('.jackLabel').replaceWith(dropdown);
  }
  function draw() {
    if (!graph) return;
    cards.clear();
    sources.clear();
    sinks.clear();
    readouts.clear();
    nodes.replaceChildren();
    const { inputs, outputs, entities } = graph.ports;
    const genres = inputs.filter((n) => n.includes('.genre.'));
    const audio = inputs.filter((n) => n.includes('.audio.'));
    const stereo = inputs.filter((n) => /\.(sideEnergy|midEnergy|level|correlation)$/.test(n));
    const pearls = inputs.filter(
      (n) => !stereo.includes(n) && !genres.includes(n) && !audio.includes(n)
    );
    const surface = outputs.filter((n) => /\.(bend|twist|ripple|opacity)$/.test(n));
    const scene = outputs.filter((n) => actorSlot(n) || short(n) === 'abstract');
    const milk = outputs.filter((n) => /\.q\d+$/.test(n));
    const compactInputs = !!(genres.length || audio.length);
    nodes.classList.toggle('compactInputs', compactInputs);
    let top = 0;
    if (genres.length) {
      const c = card('genre', 'genre', 'Genre', 'Track', 0, top);
      for (const n of genres) inputRow(c, n, short(n));
      top += c.offsetHeight + 14;
    }
    if (audio.length) {
      const c = card('audio', 'audio', 'Audio', 'Track', 0, top);
      for (const n of audio) inputRow(c, n, short(n));
      top += c.offsetHeight + 14;
    }
    if (stereo.length) {
      const c = card('field', 'field', 'StereoField', 'Field', 0, top, 'weave');
      for (const n of stereo) inputRow(c, n, short(n));
      top += compactInputs ? c.offsetHeight + 14 : 205;
    }
    if (pearls.length) {
      const c = card('bank', 'pearls', 'Passages', 'Bank', 0, top, 'weave');
      for (const n of pearls.filter((n) => !n.includes('['))) inputRow(c, n, short(n));
      extra(
        c,
        pearls.filter((n) => n.includes('[')),
        bankKey,
        new Set(graph.edges.map((e) => e.from)),
        'Individual pearl',
        (v) => (bankKey = v),
        (n) => inputRow(c, n, 'Key ' + n.match(/\d+/)[0] + ' · pulse')
      );
    }
    graph.doc.signals.forEach((s, i) => {
      const c = card('signal:' + s.name, 'signal', s.name, 'Signal', 312, i * 106);
      const row = el('div', 'patchRow formulaRow');
      // Retain audio.pulse and audio.width to distinguish passage pulses and named signals.
      const compact = s.expression
        .replace(/\b[A-Za-z_]\w*\.(audio\.)?/g, '$1')
        .replace(/\s+/g, ' ');
      row.append(
        socket(false, s.name),
        button(
          compact,
          'Inspect ' + s.name,
          () => (armed ? connect(s.name) : inspect(s.name)),
          'jackLabel'
        ),
        socket(true, s.name)
      );
      c.append(row);
    });
    if (entities.length) {
      const c = card(
        'cast',
        'cast',
        'Cast',
        'Entity',
        312,
        Math.max(3, graph.signals.length) * 106 + 27
      );
      for (const item of entities) inputRow(c, item.name, item.name, item.type);
    }
    if (surface.length) {
      const c = card('surface', 'surface', 'Surface', 'Stage', 624, 0, 'stage');
      for (const n of surface) destRow(c, n);
    }
    if (scene.length) {
      const c = card('scene', 'scene', 'Actors', 'Scene', 624, 199, 'scene');
      for (const n of scene) destRow(c, n);
    }
    if (milk.length) {
      const c = card('milk', 'milk', 'Milk', 'Preset', 624, 425, 'scene');
      extra(
        c,
        milk,
        qKey,
        new Set(graph.rows.keys()),
        'Free Milk register',
        (v) => (qKey = v),
        (n) => destRow(c, n)
      );
    }
    if (fitted) fit();
    wire();
    sample();
  }
  function title(text) {
    clearTimeout(candidateTimer);
    details.replaceChildren();
    const line = el('div', 'patchLine');
    line.append(el('strong', '', text));
    details.append(line);
    return line;
  }
  function inspectorButton(label, title, action) {
    return button(label, title, action, 'inspectorAction');
  }
  function step(label, value, change) {
    const n = el('input', 'patchNumber');
    n.type = 'number';
    n.min = 0;
    n.max = 32;
    n.step = 0.01;
    n.value = value;
    n.setAttribute('aria-label', label);
    n.title = label;
    n.onchange = () => change(n.value);
    n.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        n.blur();
      }
    };
    return n;
  }
  function inspect(name, focus) {
    if (!graph) return;
    active = name;
    const row = graph.rows.get(name);
    highlight();
    const declaration = graph.signals.includes(name);
    const line = title(
      (declaration ? 'let ' : 'bind ') + name + (row?.actor ? '(' + row.actor + ')' : '')
    );
    const formula = el('input', 'patchFormula');
    formula.id = 'patchExpression';
    formula.placeholder = 'Select an output or enter a Signal expression';
    formula.setAttribute('aria-label', 'Signal expression');
    formula.spellcheck = false;
    const original = row?.expression ?? '';
    formula.value = original.replace(/[\r\n]/g, ' ');
    formula.readOnly = /[\r\n]/.test(original);
    const save = () => perform(() => graph.write(name, formula.value), name);
    formula.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        save();
      }
    };
    const apply = inspectorButton('Set', 'Set expression', save);
    apply.id = 'patchSet';
    apply.disabled = formula.readOnly;
    if (formula.readOnly) formula.title = 'Edit the multiline expression in Code.';
    line.append(el('span', 'patchArrow', declaration ? '=' : '←'), formula, apply);
    const parts = el('div', 'patchLine patchParts');
    if (row) {
      if (row.actor) {
        const actors = select('Target entity', graph.actors, row.actor, (v) =>
          perform(() => graph.connect(v, name + ':entity'), name)
        );
        actors.className = 'entityChoice';
        parts.append(actors);
      }
      const fields = [...row.refs, ...row.numbers].sort((a, b) => a.start - b.start);
      for (const [i, t] of fields.entries()) {
        const change = (v) => perform(() => graph.change(name, t, v), name);
        const control = t.name
          ? select('Replace source ' + (i + 1), graph.inputs(name), t.name, change)
          : step('Coefficient ' + (i + 1), t.value, change);
        if (t === focus) control.classList.add('pinpoint');
        parts.append(control);
      }
    } else {
      const connection = select(
        'Connect source',
        ['Connect…', ...graph.inputs(name)],
        'Connect…',
        (v) => perform(() => graph.connect(v, name), name)
      );
      connection.options[0].disabled = true;
      parts.append(connection);
    }
    parts.append(el('span', 'patchSpace'));
    if (row) {
      const cut = inspectorButton(
        declaration ? 'Remove' : 'Disconnect',
        declaration ? 'Remove signal' : 'Disconnect binding',
        () =>
          perform(
            () => graph.remove(name),
            declaration ? null : name,
            'Removed ' + name + ' from the draft.'
          )
      );
      cut.id = 'patchDisconnect';
      parts.append(cut);
      parts.append(
        inspectorButton('Code', 'Show declaration in code', () => code(graph.options.filename, row))
      );
    }
    details.append(parts);
  }
  function instruments(slot) {
    disarm();
    const line = title(slot.role + ' · ' + slot.path);
    const choices = select('Swap ' + slot.role, ['Checking…'], 'Checking…', (path) => {
      perform(
        () => state.draft.proposedSwap(slot.path, path, slot.role),
        active,
        'Replaced the ' + slot.role + ' import. Local overrides are retained.'
      );
    });
    choices.id = 'patchSwap';
    choices.disabled = true;
    line.append(
      choices,
      inspectorButton('Code', 'Show imported instrument', () => code(slot.path))
    );
    const note = el(
      'div',
      'patchLine patchNote',
      'Checking each candidate with the current bindings and cast…'
    );
    details.append(note);
    const iterator = state.draft.candidates(slot.path, slot.role);
    const paths = [];
    function next() {
      const item = iterator.next();
      if (!item.done) {
        if (item.value.ok) paths.push(item.value.path);
        candidateTimer = setTimeout(next, 0);
        return;
      }
      choices.disabled = !paths.length;
      choices.replaceChildren(
        new Option(paths.length ? 'Choose instrument' : 'No alternatives', ''),
        ...paths.map((p) => new Option(p, p))
      );
      choices.options[0].disabled = true;
      note.textContent = paths.length
        ? 'Choose a compatible score to change the import and keep its overrides.'
        : 'No other available score provides the required ' + slot.role + ' and bindings.';
    }
    next();
  }
  $('patchNew').onclick = () => {
    if (!graph) return;
    const start = armed && type(armed) === 'Signal' ? armed : graph.ports.inputs[0];
    disarm();
    const line = title('New Signal');
    const name = el('input', 'patchName');
    name.id = 'patchName';
    name.placeholder = 'Name';
    name.setAttribute('aria-label', 'Signal name');
    const text = el('input', 'patchFormula');
    text.id = 'patchInitial';
    text.setAttribute('aria-label', 'New signal expression');
    text.value = start;
    text.spellcheck = false;
    const add = () => {
      const next = name.value.trim();
      fitted = true;
      perform(
        () => graph.add(next, text.value),
        next,
        'Added ' + next + '. Connect its output to a destination.'
      );
    };
    line.append(
      name,
      el('span', 'patchArrow', '='),
      text,
      inspectorButton('Create', 'Create signal', add)
    );
    const parts = el('div', 'patchLine patchParts');
    const from = select('Start from', graph.numeric, start, (v) => (text.value = v));
    parts.append(from);
    if (graph.ports.genreChoices.length) {
      let suggestion = '';
      const label = (key) => key[0].toUpperCase() + key.slice(1);
      const genre = select('Use genre', graph.ports.genreChoices, '', (value) => {
        from.value = '';
        text.value = value;
        if (name.value && name.value !== suggestion) return;
        const base = 'is' + label(short(value));
        suggestion = base;
        for (let i = 2; graph.signals.includes(suggestion); i++) suggestion = base + i;
        name.value = suggestion;
      });
      genre.id = 'patchGenre';
      for (const option of genre.options) option.textContent = label(short(option.value));
      for (const [menu, placeholder] of [
        [from, 'Start from…'],
        [genre, 'Use genre…'],
      ]) {
        const prompt = new Option(placeholder, '');
        prompt.disabled = true;
        menu.prepend(prompt);
      }
      genre.value = '';
      from.addEventListener('change', () => {
        genre.value = '';
        if (name.value === suggestion) name.value = '';
      });
      parts.append(genre);
    }
    parts.append(
      el('span', 'patchNote', 'Use any earlier signal.'),
      el('span', 'patchSpace'),
      inspectorButton('Cancel', 'Cancel new signal', () => inspect(active))
    );
    details.append(parts);
    line.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        add();
      }
    };
    name.focus();
  };

  function move(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    const p = pointer,
      dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) < 4) return;
    if (!p.moved) area.setPointerCapture(p.id);
    p.moved = true;
    if (p.from) {
      if (!p.preview) {
        armed = p.from;
        highlight();
        p.preview = svg('path', {
          class: 'preview',
          stroke: getComputedStyle(sources.get(p.from)).color,
        });
        cables.append(p.preview);
      }
      const r = world.getBoundingClientRect();
      p.preview.setAttribute(
        'd',
        route(p.origin, [(e.clientX - r.left) / view.k, (e.clientY - r.top) / view.k], false)
      );
      const match = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-in]');
      if (match !== p.over) {
        p.over?.classList.remove('over');
        p.over = match;
        p.over?.classList.add('over');
      }
    } else if (p.box) {
      fitted = false;
      const pos = { x: p.left + dx / view.k, y: p.top + dy / view.k };
      coords.set(p.box.dataset.node, pos);
      p.box.style.left = pos.x + 'px';
      p.box.style.top = pos.y + 'px';
      wire();
    } else {
      fitted = false;
      view.x = p.left + dx;
      view.y = p.top + dy;
      transform();
    }
  }
  function cancel() {
    if (!pointer) return;
    pointer.over?.classList.remove('over');
    pointer.preview?.remove();
    if (area.hasPointerCapture(pointer.id)) area.releasePointerCapture(pointer.id);
    pointer = null;
  }
  area.onpointerdown = (e) => {
    if (!graph || pointer || e.button !== 0) return;
    const out = e.target.closest('[data-out]');
    if (!out && e.target.closest('button,select,.patchHit')) return;
    const box = e.target.closest('.nodeHead')?.parentElement;
    if (!box && !out && e.target.closest('.patchNode')) return;
    pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      from: out?.dataset.out,
      box,
      origin: out ? center(out) : null,
      left: box ? box.offsetLeft : view.x,
      top: box ? box.offsetTop : view.y,
    };
  };
  area.onpointermove = move;
  area.onpointerup = (e) => {
    if (pointer?.id !== e.pointerId) return;
    const { from, moved, box } = pointer;
    cancel();
    if (from && moved) {
      const port = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-in]');
      if (port) connect(port.dataset.in);
      else {
        disarm();
        hint('Drop on an input socket to connect.');
      }
    } else if (!from && !box && !moved) {
      disarm();
      hint();
    }
  };
  area.onpointercancel = area.onlostpointercapture = cancel;
  // A transformed node can be off-screen when navigating by keyboard.
  // Pan the world deliberately, keeping the browser's own scroller at zero.
  area.onfocusin = (e) => {
    if (!e.target.matches(':focus-visible') || e.target === area) return;
    area.scrollLeft = area.scrollTop = 0;
    const r = e.target.getBoundingClientRect(),
      v = area.getBoundingClientRect();
    const dx = Math.max(0, v.left + 10 - r.left) + Math.min(0, v.right - 10 - r.right);
    const dy = Math.max(0, v.top + 10 - r.top) + Math.min(0, v.bottom - 10 - r.bottom);
    if (dx || dy) {
      view.x += dx;
      view.y += dy;
      fitted = false;
      transform();
    }
  };
  area.onkeydown = (e) => {
    if (e.target !== area) return;
    const shifts = {
      ArrowRight: [-45, 0],
      ArrowLeft: [45, 0],
      ArrowUp: [0, 45],
      ArrowDown: [0, -45],
    };
    if (shifts[e.key]) {
      e.preventDefault();
      fitted = false;
      view.x += shifts[e.key][0];
      view.y += shifts[e.key][1];
      transform();
    }
  };
  panel.addEventListener('keydown', (e) => {
    if (!opened) return;
    if (e.key === 'Escape' && (pointer || armed)) {
      e.preventDefault();
      cancel();
      disarm();
      hint();
    }
    if (
      (e.metaKey || e.ctrlKey) &&
      e.key.toLowerCase() === 'z' &&
      !e.target.matches('input,textarea')
    ) {
      e.preventDefault();
      (e.shiftKey ? $('patchForward') : $('patchBack')).click();
    }
  });

  function hide() {
    opened = false;
    cancel();
    armed = null;
    clearTimeout(candidateTimer);
    clearInterval(interval);
  }
  function reset() {
    hide();
    forget();
    coords.clear();
    active = bankKey = qKey = workspace = state = graph = null;
    fitted = true;
  }
  function show(next) {
    const changed = workspace !== next.draft;
    hide();
    opened = true;
    if (changed) {
      forget();
      workspace = next.draft;
    }
    state = next;
    try {
      graph = model(state);
      blocked.hidden = true;
      area.inert = false;
      $('patchWorkspace').classList.remove('blocked');
      if (
        !graph.rows.has(active) &&
        (!graph.ports.outputs.includes(active) || /\.q\d+$/.test(active))
      )
        active =
          graph.ports.outputs.find((n) => short(n) === 'scatter') ??
          graph.doc.bindings[0]?.name ??
          graph.ports.outputs[0];
      draw();
      inspect(active);
      history();
      hint();
      interval = setInterval(sample, 100);
    } catch (error) {
      graph = null;
      area.inert = true;
      nodes.replaceChildren();
      cables.replaceChildren();
      details.replaceChildren();
      blocked.hidden = false;
      blocked.querySelector('span').textContent = error.message;
      $('patchWorkspace').classList.add('blocked');
      hint('Your draft is preserved. Correct the source to resume patching.', true);
    }
  }
  $('patchRepair').onclick = () => code();
  return {
    show,
    hide,
    reset,
    forget,
    reveal: () => code(graph?.options.filename, graph?.rows.get(active)),
  };
}
