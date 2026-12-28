// One visual view of the studio's project. The source models use physical
// file spans. The 3D viewport always receives the linked, checked draft.
export function createSceneEditor({
  code,
  edit,
  createSceneClock,
  createMotionEditor,
  createMotionSource,
  readEnsemble,
  createBlendSource,
  stage,
  profile,
  createSceneEntities,
  createSceneCues,
  createPatchPorts,
  arrangeSections,
  preview,
}) {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const button = (text, fn, cls = '', title = text) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.onclick = fn;
    return b;
  };
  const press = (n, yes) => n.setAttribute('aria-pressed', String(!!yes));
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const fmt = (n) => String(+Number(n).toFixed(3));
  const colour = {
    ice: '#80e4f0',
    rose: '#ff649b',
    cream: '#ffefd4',
    orange: '#ff8849',
    gold: '#ffd078',
    lime: '#a2ed7b',
  };
  const glyphs = {
    play: 'M7 5l12 7-12 7Z',
    pause: 'M8 5v14m8-14v14',
    rewind: 'M5 5v14M19 5 8 12l11 7Z',
    actor: 'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10M8 5l9 5',
    repeat: 'M6 4h14v14M3 8h13v13H3Z',
    group: 'M2 5h8l2 3h10v12H2Z',
    shape: 'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10',
    sphere: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
    petal: 'M4 20Q0 3 20 3 23 23 4 20L16 8',
    let: 'M3 10h13M4 20c10 0 2-17 13-16m-4 10 7 7m0-7-7 7',
    morph: 'M2 12 9 5l7 7-7 7ZM9 12l7-7 6 7-6 7Z',
    hold: 'M8 5v14m8-14v14',
    explode: 'M12 2v5m0 10v5M2 12h5m10 0h5M5 5l4 4m6 6 4 4M5 19l4-4m6-6 4-4',
    reassemble: 'M2 6l6 6-6 6m20-12-6 6 6 6M12 4v16',
  };
  function icon(kind) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const p = document.createElementNS(s.namespaceURI, 'path');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.classList.add('scIcon');
    p.setAttribute('d', glyphs[kind] || glyphs.shape);
    s.append(p);
    return s;
  }
  const clock = createSceneClock(arrangeSections);
  const panel = $('sceneWorkspace'),
    inspector = $('sceneInspector'),
    hint = $('sceneHint'),
    arena = $('scenePreview');
  const timeline = $('sceneTimeline'),
    seek = $('sceneSeek'),
    block = $('sceneBlocked');
  const back = [],
    forward = [];
  const initial = () => ({
    section: 'breakdown',
    index: 0,
    actor: '',
    part: -1,
    beat: 3.88,
    mode: 'sequence',
    tab: 'cue',
  });
  let s = initial(),
    state,
    files,
    entities,
    cues,
    names,
    view,
    schedule,
    solo,
    workspace;
  let bpm = 120,
    trace = clock.example,
    opened = false,
    playing = false,
    raf = 0,
    last = 0,
    revision = 0;
  const section = () => cues.sections[s.section];
  const cue = () => section()?.cues[s.index];
  const actor = () => entities.actors.find((a) => a.name === s.actor);
  const part = () => actor()?.definition?.parts[s.part];
  function message(text = '', error = false) {
    hint.replaceChildren(text);
    hint.classList.toggle('scError', error);
  }
  let ensemble, surface;
  const selectedPlan = () => state.result.voices?.find(p => p.voice.name === s.voice) ?? state.result;
  const selectedTrack = () => ensemble?.voices.find(t => t.name === s.voice);
  const entryFile = () => state.base.options.filename;

  function switchVoice(name, open = false) {
    stop();
    s.voice = name ?? null;
    s.mode = 'motion';
    s.tab = open ? 'position' : 'motion';
    s.focusKey = false;
    const timeline = state.base.engine.motionTimeline(selectedPlan());
    const live = timeline.entries.filter(e => e.lane === 'shape' && e.status === 'key' && e.time <= s.second);
    s.key = live.sort((a,b) => b.time-a.time)[0]?.index ?? 0;
    motion.setUp(false, surface);
    render();
  }

  function voiceBar() {
    if (!ensemble?.primary) return;
    const bar = el('div', 'scRow voiceBar');
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','Ensemble voices');
    for (const t of [null,...ensemble.voices]) {
      const label = t?.name ?? 'lead';
      const chip = button(cap(label), () => switchVoice(t?.name), 'voiceTab', 'Edit voice ' + label);
      chip.dataset.voice = label;
      press(chip, (t?.name ?? null) === (s.voice ?? null));
      bar.append(chip);
    }
    const add = button(ensemble.voices.length ? '＋' : '＋ Voice', addVoice, 'scAdd', 'Add voice');
    add.id = 'voiceAdd';
    if (ensemble.voices.length < 3) bar.append(add);
    if (s.voice) {
      const position = button(s.tab === 'position' ? 'Keys' : 'Place', () =>
        select({tab:s.tab === 'position' ? 'motion' : 'position'}), 'scLink', 'Voice position and coupling');
      position.id = 'voicePlace';
      bar.append(position);
    }
    inspector.append(bar);
  }

  function addVoice() {
    let n=1;
    while ([ensemble.primary,...ensemble.voices].some(t => t.name === 'voice' + n)) n++;
    const name = 'voice' + n;
    const slot = ensemble.voices.length;
    const file = entryFile(), src = files[file], end = (ensemble.voices.at(-1) ?? ensemble.primary).end;
    const newline = src.includes('\r\n') ? '\r\n' : '\n';
    const target = s.actor || state.result.motionActors[0];
    const inserted = ['', '',
      '  voice(' + name + ', x: ' + [-0.66,0.66,0][slot] + ', y: ' + [0.2,-0.2,0.64][slot] + ', size: 0.3, coupling: 0) {',
      '    at 0s show(' + target + ')', '  }'].join(newline);
    change(() => ({ [file]:src.slice(0,end) + inserted + src.slice(end) }),
      {voice:name, tab:'position', key:0, focusKey:false});
  }

  function positionPanel() {
    const t = selectedTrack(), file = entryFile(), src = files[file];
    title(cap(t.name), 'Voice placement');
    for (const [k,label,low] of [['x','X',-1],['y','Y',-1],['size','Size',0.1],['coupling','Coupling',-1]]) {
      const control = number(label,t[k],[low,1,0.01], v => change(() => {
        if (v.trim() === '' || !Number.isFinite(+v)) throw Error('Enter a number');
        const range = t.slots[k] ?? {start:t.close,end:t.close};
        const value = (t.slots[k] ? '' : ', coupling: ') + fmt(+v);
        return {[file]:src.slice(0,range.start) + value + src.slice(range.end)};
      }));
      control.id = 'voice-' + k;
    }
    note('Positive coupling pulls the two voices together during a morph or flight. Negative values push them apart. Zero leaves them independent.');
    row(button('Edit keys', () => select({tab:'motion'}), 'scAdd'),
      button('Remove voice', () => change(() => ({[file]:src.slice(0,t.start)+src.slice(t.end)}),
        {voice:null,key:0,tab:'motion'}), 'scDanger'));
  }

  const motion = createMotionEditor({
    createMotionSource,
    createBlendSource,
    get: () => ({ s, state: {...state,result:selectedPlan(),lead:state.result}, files, entities }),
    change,
    select,
    code,
    stop,
    draw,
    render,
    profile,
    stage,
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
  });
  function stop() {
    motion.pause();
    playing = false;
    cancelAnimationFrame(raf);
    $('scenePlay').replaceChildren(icon('play'));
    $('scenePlay').setAttribute('aria-label', 'Play preview');
  }
  function history() {
    $('sceneBack').disabled = !back.length;
    $('sceneForward').disabled = !forward.length;
  }
  function forget() {
    back.length = forward.length = 0;
    history();
  }
  function change(propose, next = {}, retarget = false) {
    stop();
    try {
      const changed = propose(retarget);
      const old = {};
      for (const path of Object.keys(changed)) {
        if (!Object.hasOwn(files, path)) throw Error('Missing source file.');
        if (files[path] !== changed[path]) old[path] = files[path];
      }
      if (!Object.keys(old).length) {
        render();
        return true;
      }
      // Multi-file changes are atomic, including the last reference to an
      // actor and any patch cable that must follow that actor.
      const { options, source } = state.draft.snapshot();
      const plan = state.base.engine.check(changed[options.filename] ?? source, {
        ...options,
        files: { ...options.files, ...changed },
      });
      if (!plan.ok) throw Error(plan.message);
      back.push({
        before: { files: old, selection: { ...s } },
        after: { files: changed, selection: { ...s, ...next } },
      });
      if (back.length > 40) back.shift();
      forward.length = 0;
      Object.assign(s, next);
      edit(changed);
      message('Draft updated  ·  ' + Object.keys(old).join('  +  '));
    } catch (err) {
      // A rejected value must not look like the checked setting.
      if (['actor', 'cue', 'part', 'settings', 'motion', 'motionGrid', 'refrain'].includes(s.tab))
        inspect();
      message(err.message, true);
      if (err.retarget) {
        const id = revision;
        hint.append(
          button(
            'Update both',
            () => {
              if (id === revision) change(propose, next, true);
            },
            'scAdd'
          )
        );
      }
      return false;
    }
    return true;
  }
  function travel(redo) {
    const from = redo ? forward : back,
      to = redo ? back : forward;
    if (!from.length) return;
    const record = from.pop(),
      target = redo ? record.after : record.before;
    stop();
    to.push(record);
    s = { ...target.selection };
    edit(target.files);
  }
  function select(selection) {
    stop();
    Object.assign(s, selection);
    render();
  }
  function chooseActor(name, part = -1) {
    select({
      mode: 'solo',
      actor: name,
      part,
      tab: part < 0 ? 'actor' : 'part',
      beat: s.beat % 8,
    });
  }
  function chooseCue(section, index) {
    const c = cues.sections[section].cues[index];
    select({ mode: 'sequence', section, index, beat: c.beat + c.beats * 0.52, tab: 'cue' });
  }
  function reveal() {
    if (!cues || !state?.result.ok) return code();
    if (s.tab === 'position' && selectedTrack())
      return code(entryFile(), {start:selectedTrack().start, end:selectedTrack().body});
    if (s.tab === 'motionGrid') return motion.revealGrid();
    if (s.tab === 'motion' || s.tab === 'newMotion' || s.tab === 'refrain') return motion.reveal();
    if (s.tab === 'cue' || s.tab === 'addCue') return code(cues.path, cue());
    if (s.tab === 'settings' || s.mode === 'agents')
      return code(cues.path, { start: cues.startOffset, end: cues.endOffset });
    const range = (s.tab === 'part' && part()) || actor()?.definition || actor();
    return range ? code(range.path, range) : code();
  }
  function updateMix(weights, velocity) {
    for (const actor of $('sceneCast').children) {
      const w = weights?.[actor.dataset.actor];
      const meter = actor.querySelector('.scWeight');
      const value = w > 0 ? (w < 0.0005 ? '<0.1' : +(w * 100).toFixed(1)) + '%' : '';
      const rate = velocity?.[actor.dataset.actor] || 0;
      const direction = rate > 0.0005 ? 'up' : rate < -0.0005 ? 'down' : '';
      if (meter.dataset.direction !== direction) meter.dataset.direction = direction;
      if (value === meter.textContent) continue;
      meter.textContent = value;
      actor.style.setProperty('--weight', (w || 0) * 100 + '%');
    }
  }
  function draw() {
    if (!opened || !state.result.ok || !schedule || !block.hidden) return;
    const isSolo = s.mode === 'solo',
      isAgent = s.mode === 'agents';
    const adaptive = s.mode === 'motion';
    const beat = adaptive ? motion.tick() : s.beat;
    const snap = schedule.sample(isSolo || adaptive ? 0 : beat);
    const { block: event, local } = snap;
    const unit = adaptive ? s.second : (beat * 60) / bpm;
    seek.value = String(adaptive ? s.second : beat);
    if (!adaptive) $('sceneTime').textContent = beat.toFixed(2) + ' / ' + fmt(+seek.max);
    const line = $('sceneNeedle');
    if (line) {
      const lane = timeline.querySelector('[data-lane="' + event.section + '"]');
      line.hidden = isSolo;
      if (!isSolo && lane) {
        if (line.parentNode !== lane) lane.append(line);
        line.style.left = (100 * local) / Number(lane.dataset.length) + '%';
      }
    }
    if (isAgent) {
      const summary = $('agentNow');
      if (summary) summary.textContent = event.agent + '  ·  ' + event.event;
      for (const n of inspector.querySelectorAll('[data-at]'))
        press(n, +n.dataset.at === event.at);
    }
    try {
      view ??= preview(arena, draw, (i) => chooseActor(s.actor, i));
      const stats = view.draw({
        plan: adaptive ? selectedPlan() : state.result,
        selected: s.part,
        actor: isSolo ? s.actor : undefined,
        entity: isSolo ? actor() : undefined,
        solo,
        files,
        names,
        beat,
        bpm,
        section: event.section,
        adaptive,
        signals: adaptive ? { ...motion.signals(unit), refrainSignals:motion.signals } : undefined,
        track: isSolo ? undefined : snap.track,
        time: unit,
      });
      $('sceneGlError').hidden = true;
      const statsText = [];
      if (stats.recall) {
        const {from,index,weight,evolution} = stats.recall;
        const phrase = evolution ? 'From beat ' + from + ' · Visit ' + evolution.inputs.visits :
          'Recall ' + (index + 1);
        statsText.push(phrase + ' · ' + Math.round(100 * weight) + '%');
      }
      if (stats.voices) statsText.push(s.voice || 'lead');
      if (stats.count) statsText.push(stats.count + ' × ' + (stats.member || 'members'));
      if (stats.flight) statsText.push(Math.round(stats.flight * 100) + '% flight');
      if (stats.phase) statsText.push(Math.round(stats.phase * 100) + '% morph');
      if (!isSolo) statsText.push(Math.round((stats.abstract || 0) * 100) + '% abstract');
      else statsText.push(actor().type, stats.parts ? stats.parts + ' parts' : 'Solo');
      updateMix(
        stats.flight < 1 ? stats.weights : null,
        stats.momentum ? stats.velocity : null
      );
      if (stats.momentum && stats.velocity && stats.kind === 'morph') {
        // Count only gains. Losses and gains represent the same transfer.
        const gain = Object.values(stats.velocity).reduce((sum, v) => sum + Math.max(0, v), 0);
        statsText.push(stats.momentum + ' · ' + (gain * 100).toFixed(1) + '%/s');
      }
      const contributors = Object.entries(stats.weights ?? {})
        .filter(([name, weight]) => weight > 0 && name !== stats.to)
        .map(([name]) => name);
      $('sceneCaption').textContent = adaptive
        ? stats.kind === 'morph'
          ? stats.weights
            ? contributors.length
              ? contributors.join(' + ') + ' → ' + stats.to
              : stats.to
            : stats.from + ' → ' + stats.to
          : stats.kind === 'explode'
            ? 'Explode · ' + (stats.member ?? stats.from)
            : cap(stats.kind) + ' · ' + (stats.to ?? stats.from)
        : isSolo
          ? s.actor
          : (isAgent ? event.agent + '  /  ' + event.event : cap(event.section)) +
            '   ·   ' +
            cap(stats.kind || 'hold');
      $('sceneStats').textContent = statsText.join('   /   ');
      arena.dataset.pose = JSON.stringify(stats);
    } catch (error) {
      updateMix(null);
      delete arena.dataset.pose;
      $('sceneCaption').textContent = '';
      $('sceneStats').textContent = '';
      $('sceneGlError').hidden = false;
      $('sceneGlError').textContent = error.message;
      stop();
    }
  }
  function animate(now) {
    if (!playing || !opened) return;
    if (last && s.mode === 'motion') motion.advance((now - last) / 1000);
    else if (last) s.beat = (s.beat + ((now - last) * bpm) / 60000) % Number(seek.max);
    last = now;
    draw();
    if (playing) raf = requestAnimationFrame(animate);
  }
  function play() {
    if (!opened || !schedule) return;
    stop();
    playing = true;
    if (s.mode === 'motion') motion.begin();
    last = 0;
    $('scenePlay').replaceChildren(icon('pause'));
    $('scenePlay').setAttribute('aria-label', 'Pause preview');
    raf = requestAnimationFrame(animate);
  }
  $('sceneRewind').replaceChildren(icon('rewind'));
  $('scenePlay').onclick = () => (playing ? stop() : play());
  $('sceneRewind').onclick = () => {
    if (s.mode === 'motion') {
      stop();
      s.second = 0;
    } else s.beat = 0;
    last = 0;
    draw();
  };
  $('sceneCamera').onclick = () => {
    view?.reset();
    draw();
  };
  $('sceneBack').onclick = () => travel(false);
  $('sceneForward').onclick = () => travel(true);
  $('sceneSolo').onclick = () => chooseActor(s.actor, s.part);
  $('sceneSequence').onclick = () => chooseCue(s.section, s.index);
  $('sceneAgents').onclick = () => select({ mode: 'agents', tab: 'agents', beat: 0 });
  $('sceneSettings').onclick = () => select({ tab: 'settings', mode: 'sequence', beat: 0 });
  $('sceneRepair').onclick = () => code();
  $('sceneNew').onclick = () => select({ tab: 'new' });
  $('sceneAddPart').onclick = () => select({ tab: 'addPart', mode: 'solo' });
  $('sceneAddCue').onclick = () =>
    s.mode === 'motion'
      ? select({ tab: 'newMotion' })
      : select({ tab: 'addCue', mode: 'sequence' });
  $('sceneBpm').onchange = (e) => {
    const n = Number(e.target.value);
    if (Number.isFinite(n)) bpm = Math.max(30, Math.min(300, Math.round(n)));
    e.target.value = bpm;
    last = 0;
    setClock();
    draw();
  };
  seek.oninput = () => {
    stop();
    if (s.mode === 'motion') s.second = +seek.value;
    else s.beat = +seek.value;
    draw();
  };
  function setClock() {
    schedule = clock.schedule(
      state.result.swarm.timeline,
      bpm,
      s.mode === 'agents' ? trace : s.section
    );
    const duration = motion.sync();
    seek.max = String(
      s.mode === 'motion' ? duration : s.mode === 'solo' ? 8 : schedule.length
    );
    s.beat = Math.max(0, Math.min(s.beat, +seek.max));
    solo = s.mode === 'solo' ? entities.preview(actor()) : undefined;
  }
  function field(title, node, extra) {
    const label = el('label', 'scField');
    label.append(el('span', '', title), node);
    inspector.append(label);
    if (extra) inspector.append(extra);
    return node;
  }
  function input(title, value, change, type = 'text') {
    const n = el('input');
    n.type = type;
    n.value = value;
    n.setAttribute('aria-label', title);
    n.spellcheck = false;
    n.autocomplete = 'off';
    if (change) n.onchange = () => change(n.value);
    n.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        n.blur();
      }
    };
    return n;
  }
  function menu(title, items, value, change) {
    const n = el('select');
    n.setAttribute('aria-label', title);
    for (const v of items) n.add(Array.isArray(v) ? new Option(v[1], v[0]) : new Option(v, v));
    n.value = value;
    if (change) n.onchange = () => change(n.value);
    return n;
  }
  function number(title, value, limits, commit) {
    const n = input(title, value, commit, 'number');
    [n.min, n.max, n.step] = limits;
    const r = input(title + ' slider', '', commit, 'range');
    [r.min, r.max, r.step] = limits;
    r.value = value;
    r.oninput = () => {
      n.value = r.value;
    };
    return field(title, n, r);
  }
  function title(text, overline, showCode = true) {
    const line = el('div', 'scRow scTitle');
    line.append(el('span', 'scOver', overline));
    if (showCode) line.append(button('‹/›', reveal, 'scLink', 'Show selected source'));
    inspector.append(line, el('h3', '', text));
  }
  function note(text) {
    inspector.append(el('p', 'scNote', text));
  }
  function row(...children) {
    const n = el('div', 'scRow scActions');
    n.append(...children);
    inspector.append(n);
    return n;
  }
  function source(range, label = 'Source') {
    if (range)
      inspector.append(
        button(label + '  ↗  ' + range.path, () => code(range.path, range), 'scPath')
      );
  }
  function cast() {
    const roster = $('sceneCast'),
      tree = $('sceneTree');
    const y = roster.scrollTop,
      top = tree.scrollTop;
    roster.replaceChildren();
    tree.replaceChildren();
    for (const a of entities.actors) {
      const b = button('', () => chooseActor(a.name), 'scActor', 'Solo ' + a.name);
      const ink = a.fields.find((f) => f.key === 'ink')?.value;
      b.style.setProperty(
        '--ink',
        colour[ink] || (/^#[0-9a-f]{6}$/i.test(ink) ? ink : '#ffcc7b')
      );
      b.dataset.actor = a.name;
      b.draggable = true;
      b.ondragstart = (e) => {
        e.dataTransfer.setData('application/x-mleko-entity', a.name);
        e.dataTransfer.effectAllowed = 'copy';
      };
      b.append(
        icon('actor'),
        el('b', '', a.name),
        el('span', '', a.type),
        el('small', 'scWeight')
      );
      press(b, a.name === s.actor);
      roster.append(b);
    }
    const a = actor();
    $('sceneAddPart').disabled = !a.definition;
    if (!a.definition)
      tree.append(
        el(
          'p',
          'scNote',
          'Built-in geometry. Select its name to edit the material and motion.'
        )
      );
    for (const [i, p] of (a.definition?.parts || []).entries()) {
      const b = button('', () => chooseActor(s.actor, i), 'scPart', 'Edit ' + p.label);
      b.dataset.part = i;
      b.style.setProperty('--level', Math.min(p.depth, 6));
      b.append(icon(p.kind), el('span', '', p.label));
      press(b, s.tab === 'part' && s.part === i);
      tree.append(b);
    }
    roster.scrollTop = y;
    tree.scrollTop = top;
    for (const box of [roster, tree]) {
      const selected = box.querySelector('[aria-pressed=true]');
      if (!selected) continue;
      const b = box.getBoundingClientRect(),
        r = selected.getBoundingClientRect();
      box.scrollTop += Math.min(0, r.top - b.top) + Math.max(0, r.bottom - b.bottom);
    }
  }

  function material(f, commit) {
    const select = menu(cap(f.key), f.options, f.value, commit);
    field(cap(f.key), select);
    if (f.type !== 'ink' && f.type !== 'color') return;
    const chips = el('div', 'scPalette');
    for (const ink of f.options) {
      if (!colour[ink]) continue;
      const b = button('', () => commit(ink), '', cap(f.key) + ' ' + ink);
      press(b, ink === f.value);
      b.style.setProperty('--swatch', colour[ink]);
      chips.append(b);
    }
    if (f.type === 'color') {
      const custom = input(
        'Custom colour',
        colour[f.value] || (/^#/.test(f.value) ? f.value : '#fff0df'),
        commit,
        'color'
      );
      chips.append(custom);
    }
    inspector.append(chips);
  }
  function geometry(p) {
    const a = actor();
    if (!p) {
      title(a.type, 'Entity  /  ' + a.name);
      source(a, 'Binding');
    } else {
      title(cap(p.label.split(' ')[0]), a.type + '  /  ' + (s.part + 1));
      if (p.kind === 'let') note(p.label);
    }
    if (p && entities.convertible?.includes(p.kind))
      field(
        'Shape',
        menu('Primitive shape', entities.convertible, p.kind, (kind) =>
          change(() => entities.changeShape(p, kind))
        )
      );
    const changeField = (f) => (value) => change(() => entities.set(f, value));
    const list = (p || a).fields;
    for (const f of list.filter((f) => f.options)) material(f, changeField(f));
    for (const f of list.filter((f) => !f.options)) {
      if (f.type === 'count') number('Count', f.value, [1, 64, 1], changeField(f));
      else {
        const name = cap(f.key).replace('.', ' · ');
        const numerical = /^-?\d+(?:\.\d+)?$/.test(f.value);
        const box = input(name, f.value, changeField(f));
        box.title = f.value;
        if (f.missing) box.className = 'scDefault';
        field(name, box);
        if (numerical && ['glow', 'scale', 'radius', 'spin', 'flutter'].includes(f.key)) {
          const slide = input(name + ' slider', '', changeField(f), 'range');
          slide.min = 0;
          slide.max = Math.max(+f.value, f.key === 'glow' ? 1 : 4);
          slide.step = 0.005;
          slide.value = f.value;
          slide.oninput = () => {
            box.value = slide.value;
          };
          inspector.append(slide);
        }
      }
    }
    if (!p) {
      const inCast = names.includes(a.name);
      note(
        inCast
          ? 'In the cast. Drag this entity onto a cue to change its target.'
          : 'Solo preview. Add a morph or explosion to bring this entity into the cast.'
      );
      row(
        button('Add cue', () => select({ tab: 'addCue', mode: 'sequence' }), 'scAdd'),
        button('Duplicate', () => select({ tab: 'duplicate' }), 'scSoft')
      );
      if (a.definition) source(a.definition, 'Definition');
    } else {
      note(
        'Enter a value or expression, such as 0.1 + kick * 0.2. Dimmed values are defaults.'
      );
      source(p);
      row(
        button(
          'Remove ' + p.kind,
          () => change(() => entities.remove(p), { part: -1, tab: 'actor' }),
          'scDanger'
        )
      );
    }
  }
  function newEntity(copy) {
    title(copy ? 'Duplicate ' + actor().name : 'New entity', 'Geometry', false);
    let proposed = copy ? actor().type + 'Copy' : 'Helix';
    while (entities.actors.some((a) => a.name.toLowerCase() === proposed.toLowerCase()))
      proposed += '2';
    const name = field('Name', input('Entity name', proposed));
    let template, ink;
    if (!copy) {
      template = field(
        'Shape',
        menu('Shape template', entities.templates, entities.templates[0])
      );
      ink = field('Ink', menu('Starting ink', entities.paints, 'ice'));
      note(
        'Helix winds two strands around a spine. Orbit wraps a pearl in rings. Seed starts with a single sphere.'
      );
    }
    const submit = () => {
      const value = name.value.trim();
      change(
        () =>
          copy
            ? entities.duplicate(actor(), value)
            : entities.create(value, template.value, ink.value),
        {
          actor: value.slice(0, 1).toLowerCase() + value.slice(1),
          part: -1,
          tab: 'actor',
          mode: 'solo',
          beat: 0,
        }
      );
    };
    row(
      button(copy ? 'Duplicate' : 'Create', submit, 'scAdd'),
      button('Cancel', () => chooseActor(s.actor), 'scSoft')
    );
    name.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    };
  }
  function addPart() {
    const a = actor(),
      def = a.definition;
    if (!def) return geometry();
    title('Add a part', a.type, false);
    const parents = [['-1', a.type + '  /  root']];
    for (const [i, p] of def.parts.entries()) {
      if (['group', 'repeat'].includes(p.kind))
        parents.push([String(i), i + 1 + ' · ' + p.label]);
    }
    const parent = field(
      'Inside',
      menu('Parent group', parents, parents.find(([i]) => +i === s.part)?.[0] ?? '-1')
    );
    const grid = el('div', 'scGrid');
    for (const shape of entities.shapes) {
      const b = button(
        cap(shape),
        () => {
          const node = def.parts[+parent.value];
          const at = node
            ? def.parts.filter((p) => p.start < node.end).length
            : def.parts.length;
          change(() => entities.add(def, shape, node), { part: at, tab: 'part' });
        },
        'scSoft',
        'Add ' + shape
      );
      b.prepend(icon(shape));
      grid.append(b);
    }
    inspector.append(grid);
    note('Adding to a repeat changes every copy. Choose the root to add just one.');
  }
  function abstract(value, commit, label = 'Abstract') {
    const n = input(label, value, commit);
    n.placeholder = 'Inherit';
    field(label, n);
    const slide = input(label + ' slider', '', commit, 'range');
    slide.min = 0;
    slide.max = 1;
    slide.step = 0.005;
    slide.value = Number(value) || 0;
    slide.oninput = () => {
      n.value = slide.value;
    };
    inspector.append(slide);
  }
  function settings() {
    title('Choreography', 'Section settings');
    const set = (key) => (value) => change((allow) => cues.settings({ [key]: value }, allow));
    field('Start', menu('Start entity', cues.actors, cues.start, set('start')));
    number('Sensitivity', cues.sensitivity, [0.6, 1.5, 0.01], set('sensitivity'));
    number('Folds', cues.folds, [2, 12, 1], set('folds'));
    abstract(cues.abstract, set('abstract'));
    note(
      'Sensitivity changes which detected sections fire. Folds control the symmetry of the abstract form.'
    );
    source({ path: cues.path, start: cues.startOffset, end: cues.endOffset });
  }
  const cueNext = (section, index, c, changes) => ({
    mode: 'sequence',
    tab: 'cue',
    section,
    index,
    beat: c.beat + Number(changes.beats ?? c.beats) * 0.52,
  });
  function revise(section, index, changes) {
    const c = cues.sections[section].cues[index];
    const ok = change(
      (allow) => cues.edit(section, index, changes, allow),
      cueNext(section, index, c, changes)
    );
    if (ok === false && changes.target) {
      const sel = $('sceneTarget');
      if (sel) sel.value = cue()?.target;
    }
  }
  function cueDetails() {
    const c = cue(),
      list = section().cues;
    const update = (key) => (value) => revise(s.section, s.index, { [key]: value });
    title(cap(c.kind), s.section + '  /  ' + (s.index + 1) + ' of ' + list.length);
    if (c.target) {
      const t = field(
        c.kind === 'explode' ? 'Member' : 'Target',
        menu(
          'Cue target',
          c.override ? cues.overrideActors : cues.actors,
          c.target,
          update('target')
        )
      );
      t.id = 'sceneTarget';
      if (c.override)
        source({ path: c.targetPath, start: c.targetStart, end: c.targetEnd }, 'Override');
    }
    number('Beats', c.beats, [0.125, Math.max(16, c.beats), 0.125], update('beats')).max =
      '256';
    if (c.kind === 'morph') number('Twist', c.twist, [-2, 2, 0.01], update('twist'));
    if (c.kind === 'explode') {
      number('Members', c.count, [8, 2048, 1], update('count'));
      number('Spread', c.spread, [0.2, 2.5, 0.01], update('spread'));
    }
    abstract(c.abstract, update('abstract'));
    const move = (delta) => {
      const index = s.index + delta;
      const beat = c.beat + delta * list[index].beats + c.beats * 0.52;
      change(() => cues.move(s.section, s.index, index), { index, beat });
    };
    const earlier = button('←', () => move(-1), 'scSoft', 'Move cue earlier');
    const later = button('→', () => move(1), 'scSoft', 'Move cue later');
    earlier.disabled = !s.index;
    later.disabled = s.index === list.length - 1;
    const paired = ['explode', 'reassemble'].includes(c.kind);
    row(
      earlier,
      later,
      button(
        paired ? 'Remove pair' : 'Remove cue',
        () =>
          change((allow) => cues.remove(s.section, s.index, allow), {
            index: Math.max(0, s.index - 1),
            beat: 0,
          }),
        'scDanger'
      )
    );
    source({ ...c, path: cues.path }, 'Cue');
  }
  function addCue() {
    title('Add a cue', 'Choreography', false);
    let where, member, duration, count, spread, returnTo, returnBeats;
    const target = cues.actors.includes(s.actor)
      ? s.actor
      : (cues.actors.find((a) => !names.includes(a)) ?? cues.actors[0]);
    const name = field(
      'Section',
      menu('Cue section', Object.keys(cues.sections), s.section, build)
    );
    const type = field(
      'Action',
      menu(
        'Cue kind',
        [
          ['morph', 'Morph'],
          ['hold', 'Hold'],
          ['explode', 'Explode + return'],
        ],
        'morph',
        build
      )
    );
    const marker = inspector.lastElementChild;
    function build() {
      while (marker.nextSibling) marker.nextSibling.remove();
      const seq = cues.sections[name.value].cues;
      const items = seq.map((c, i) => [String(i), 'Before ' + (i + 1) + ' · ' + c.kind]);
      items.push([String(seq.length), 'At the end']);
      where = field('Position', menu('Insertion point', items, String(seq.length)));
      if (type.value !== 'hold')
        member = field('Entity', menu('Cue entity', cues.actors, target));
      duration = field('Beats', input('New duration', 2, null, 'number'));
      duration.step = 0.125;
      if (type.value === 'explode') {
        count = field('Members', input('New count', 128, null, 'number'));
        spread = field('Spread', input('New spread', 1, null, 'number'));
        spread.step = 0.01;
        returnTo = field('Return to', menu('Return entity', cues.actors, cues.start));
        returnBeats = field('Beats', input('Return duration', 2, null, 'number'));
        returnBeats.step = 0.125;
      }
      row(
        button(
          'Insert',
          () => {
            const section = name.value,
              i = +where.value,
              items = cues.sections[section],
              kind = type.value;
            const params = { beats: duration.value };
            if (kind !== 'hold') params.target = member.value;
            if (kind === 'explode')
              Object.assign(params, {
                count: count.value,
                spread: spread.value,
                returnTo: returnTo.value,
                returnBeats: returnBeats.value,
              });
            change(() => cues.insert(section, i, kind, params), {
              index: i,
              section,
              tab: 'cue',
              beat: (items.cues[i]?.beat ?? items.length) + 0.52 * +params.beats,
            });
          },
          'scAdd',
          'Insert cue'
        ),
        button('Cancel', () => chooseCue(s.section, s.index), 'scSoft')
      );
      if (!cues.actors.includes(s.actor))
        note(
          'New cues use entities from ' +
            cues.path +
            '. Entry actors can be used in the imported override.'
        );
    }
    build();
  }

  function setTrace(events, autoplay = false) {
    if (!opened || !cues || !block.hidden) throw Error('Open a valid Scene first.');
    const checked = clock.trace(events);
    clock.schedule(state.result.swarm.timeline, bpm, checked);
    trace = checked;
    select({ mode: 'agents', tab: 'agents', beat: 0 });
    if (autoplay) play();
    return trace.length;
  }
  const agents = Object.freeze({
    load: setTrace,
    emit({ agent, event }) {
      // A single immediate event uses the current score. Timed runs can
      // retain their previous pose via load() and the shared section clock.
      setTrace([{ at: 0, agent, event }], true);
    },
  });
  function events() {
    title('Agent events', 'Local rehearsal', false);
    note(
      'Play a run or load a local JSON trace. Each event triggers a section of this draft.'
    );
    const name = el('strong', 'scOver');
    name.id = 'agentNow';
    inspector.append(name);
    const list = el('div', 'scEvents');
    for (const item of trace) {
      const b = button(
        '',
        () => {
          stop();
          s.beat = item.at;
          draw();
        },
        'scEvent',
        'Seek to ' + item.agent + ' ' + item.event
      );
      b.dataset.at = item.at;
      b.append(
        el('span', '', fmt(item.at)),
        el('b', '', item.agent),
        el('span', '', item.event)
      );
      list.append(b);
    }
    inspector.append(list);
    const file = el('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    file.id = 'agentFile';
    file.onchange = async () => {
      const f = file.files[0],
        id = revision;
      file.value = '';
      try {
        if (!f) return;
        if (f.size > 131072) throw Error('Use a JSON file up to 128 KiB.');
        const contents = await f.text();
        if (id === revision && opened) setTrace(JSON.parse(contents));
      } catch (e) {
        message(e.message, true);
      }
    };
    inspector.append(file);
    row(
      button('Load trace', () => file.click(), 'scAdd'),
      button('Example', () => setTrace(clock.example), 'scSoft')
    );
    note(
      'Start → buildup   ·   Tool → drop   ·   Finish → breakdown. Select a timeline cue below to edit the response.'
    );
  }
  function inspect() {
    const top = inspector.scrollTop,
      key = s.tab + (s.voice || '') + s.actor + s.part + s.section + s.index + s.key;
    inspector.replaceChildren();
    if (s.mode === 'motion') voiceBar();
    if (s.tab === 'position' && selectedTrack()) positionPanel();
    else if (s.tab === 'motionGrid') motion.gridPanel();
    else if (s.tab === 'motion' || s.tab === 'newMotion' || s.tab === 'refrain') motion.inspect();
    else if (s.tab === 'cue') cueDetails();
    else if (s.tab === 'settings') settings();
    else if (s.tab === 'new' || s.tab === 'duplicate') newEntity(s.tab === 'duplicate');
    else if (s.tab === 'addPart') addPart();
    else if (s.tab === 'addCue') addCue();
    else if (s.tab === 'agents') events();
    else geometry(s.tab === 'part' ? part() : null);
    inspector.scrollTop = inspector.dataset.key === key ? top : 0;
    inspector.dataset.key = key;
  }
  function lanes() {
    const rows = ['buildup', 'drop', 'breakdown'].filter((k) => cues.sections[k]);
    const length = Math.max(
      4,
      Math.ceil(Math.max(...rows.map((k) => cues.sections[k].length)))
    );
    const tick = Math.max(1, Math.ceil(length / 16));
    const offset = timeline.scrollLeft;
    const shortest = Math.min(
      ...rows.flatMap((name) => cues.sections[name].cues.map((c) => c.beats))
    );
    const min = Math.max(520, Math.min(12000, length * Math.max(44, 40 / shortest)));
    timeline.replaceChildren();
    const grid = el('div', 'scChart');
    grid.style.setProperty('--tick', (100 * tick) / length + '%');
    grid.style.minWidth = min + 128 + 'px';
    const ruler = el('div', 'scRuler');
    grid.append(el('span', 'scOver', 'Beats'), ruler);
    for (let i = 0; i < length; i += tick) {
      const label = el('span', '', fmt(i));
      label.style.left = (100 * i) / length + '%';
      ruler.append(label);
    }
    for (const name of rows) {
      const item = cues.sections[name];
      const b = button(cap(name), () => chooseCue(name, 0), 'scLaneTitle', 'Preview ' + name);
      b.append(el('small', '', fmt(item.length)));
      press(b, s.mode === 'sequence' && name === s.section);
      const lane = el('div', 'scLane');
      lane.dataset.lane = name;
      lane.dataset.length = length;
      grid.append(b, lane);
      for (const [i, c] of item.cues.entries()) {
        const label = cap(c.kind) + (c.target ? ' · ' + c.target : '');
        const box = button(
          '',
          () => chooseCue(name, i),
          'scClip',
          cap(name) + ' ' + (i + 1) + ' · ' + label + ' · ' + fmt(c.beats) + ' beats'
        );
        box.dataset.kind = c.kind;
        box.dataset.cue = i;
        box.style.left = (100 * c.beat) / length + '%';
        box.style.width = (100 * c.beats) / length + '%';
        press(box, s.mode === 'sequence' && name === s.section && i === s.index);
        const summary = el('b', '', cap(c.kind));
        if (c.target) summary.append(el('em', '', ' · ' + c.target));
        const amount = el('span', '', fmt(c.beats) + ' b');
        const handle = el('i', 'scHandle');
        handle.title = 'Drag to retime in eighths of a beat';
        box.append(icon(c.kind), summary, amount, handle);
        if (c.target) {
          box.ondragover = (e) => {
            if (e.dataTransfer.types.includes('application/x-mleko-entity')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              box.classList.add('scDrop');
            }
          };
          box.ondragleave = () => box.classList.remove('scDrop');
          box.ondrop = (e) => {
            e.preventDefault();
            box.classList.remove('scDrop');
            const value = e.dataTransfer.getData('application/x-mleko-entity');
            if (value) revise(name, i, { target: value });
          };
        }
        handle.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          stop();
          const scale = length / lane.clientWidth;
          let beats = c.beats;
          handle.setPointerCapture(e.pointerId);
          handle.onpointermove = (event) => {
            beats = Math.max(
              0.125,
              Math.min(
                256,
                Math.round((c.beats + (event.clientX - e.clientX) * scale) * 8) / 8
              )
            );
            amount.textContent = fmt(beats) + ' b';
            box.style.width = (100 * beats) / length + '%';
            message('Release to set ' + c.kind + ' to ' + fmt(beats) + ' beats.');
          };
          handle.onpointerup = () => {
            handle.onpointermove = null;
            if (beats !== c.beats) revise(name, i, { beats });
            else chooseCue(name, i);
          };
          handle.onpointercancel = () => {
            handle.onpointermove = null;
            lanes();
            draw();
          };
        };
        lane.append(box);
      }
    }
    const needle = el('i', 'scNeedle');
    needle.id = 'sceneNeedle';
    grid.append(needle);
    timeline.append(grid);
    timeline.scrollLeft = offset;
    const hit = grid.querySelector('.scClip[aria-pressed=true]');
    if (hit && timeline.scrollWidth > timeline.clientWidth) {
      const a = hit.getBoundingClientRect(),
        b = timeline.getBoundingClientRect();
      if (a.left < b.left || a.left > b.right - 18)
        timeline.scrollLeft += a.left - b.left - 20;
    }
  }
  function render() {
    revision++;
    s.section = cues.sections[s.section] ? s.section : Object.keys(cues.sections)[0];
    if (!cue()) s.index = Math.max(0, section().cues.length - 1);
    if (!actor())
      s.actor =
        entities.actors.find((a) => a.name === cue().target)?.name ?? entities.actors[0].name;
    if (!part()) {
      s.part = -1;
      if (s.tab === 'part') s.tab = 'actor';
    }
    press($('sceneSolo'), s.mode === 'solo');
    press($('sceneSequence'), s.mode === 'sequence');
    press($('sceneAgents'), s.mode === 'agents');
    setClock();
    cast();
    inspect();
    if (s.mode === 'motion') motion.lanes();
    else lanes();
    history();
    message(
      s.mode === 'motion'
        ? s.tab === 'refrain'
          ? 'Compare Original and Return at the same phrase position. Choose a voice to edit its keys.'
          : 'Drag a key to move it, pull the right edge to resize or drop an entity onto Shape. Alt moves freely.'
        : s.mode === 'agents'
          ? 'Local trace  ·  No connection to external services.'
          : s.mode === 'solo'
            ? 'Click a part in the preview to edit it. Drag an entity onto a cue to retarget it.'
            : 'Drag an entity onto a cue to retarget it. Drag the right edge to change its duration.'
    );
    draw();
  }
  function show(next) {
    stop();
    opened = true;
    revision++;
    const fresh = workspace !== next.draft;
    if (fresh) {
      forget();
      workspace = next.draft;
    }
    state = next;
    const { base, result, draft } = state;
    try {
      if (!result?.ok) throw Error(result?.message ?? 'Fix the draft in Code.');
      if (!result.swarm?.timeline?.reactions)
        throw Error('Select a scene with section choreography.');
      // Resolve only the physical scene import chain. The stage and weave
      // may have their own unrelated, unlinked Entity declarations.
      const { source, options } = draft.snapshot();
      const entry = options.filename;
      const paths = [];
      for (let file = entry; file && !paths.includes(file); ) {
        paths.unshift(file);
        file = base.engine
          .imports(draft.read(file), file)
          .find((e) => e.role === 'scene')?.path;
      }
      files = Object.fromEntries(paths.map((path) => [path, draft.read(path)]));
      entities = createSceneEntities(files);
      ensemble = result.motion ? readEnsemble(source) : null;
      if (fresh || !selectedTrack()) {
        s.voice = null;
        if (s.tab === 'position') s.tab = 'motion';
      }
      cues = createSceneCues(files, entry, [result, ...(result.voices ?? [])].flatMap(p=>p.motion ?? []));
      const ports = createPatchPorts(base.engine, source, options, result);
      names = ports.entities.map((a) => a.name);
      surface = ports.surface;
      motion.setUp(fresh, surface);
      if (!entities.actors.length) throw Error('Declare an Entity to start.');
      block.hidden = true;
      render();
    } catch (error) {
      block.hidden = false;
      block.querySelector('p').textContent = error.message;
    }
  }
  function hide() {
    stop();
    opened = false;
    revision++;
  }
  function reset() {
    hide();
    forget();
    motion.reset();
    s = initial();
    workspace = state = files = entities = cues = names = schedule = solo = null;
    trace = clock.example;
    view?.reset();
  }
  panel.addEventListener('keydown', (e) => {
    if (e.target.matches('input,textarea,select')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      travel(e.shiftKey);
    }
  });
  return {
    show,
    hide,
    reset,
    forget,
    reveal,
    agents,
    selectSource(offset) {
      if (state?.result.ok && ensemble?.primary && block.hidden) {
        const pos = n => files[entryFile()].slice(0,n).replace(/\r\n?/g, '\n').length;
        const chosen = [ensemble.primary, ...ensemble.voices].find(t =>
          pos(t.start) <= offset && offset <= pos(t.end));
        if (chosen) {
          const name = chosen === ensemble.primary ? null : chosen.name;
          const header = name && offset < pos(chosen.body);
          if (header || name !== s.voice) switchVoice(name, header);
        }
      }
      motion.selectSource(offset);
    },
    openMotion() {
      if (state?.result.ok && block.hidden && s.mode !== 'motion') motion.choose();
    },
  };
}
