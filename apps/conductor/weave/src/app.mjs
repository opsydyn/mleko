export async function playTaffeta({
  engine,
  original,
  example,
  createAnalysis,
  createFeatures,
  createDiscovery,
  createWeave,
  createBank,
  createTransport,
  createSurface,
  decodeAudio,
}) {
  const $ = (id) => document.getElementById(id);
  const main = document.querySelector('main');
  const compact = matchMedia('(max-width:670px)');
  const modes = [...document.querySelectorAll('[data-mode]')],
    pins = [];
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const host = window.parent.mleko;
  const { wasm } = engine;
  const analysis = createAnalysis(wasm),
    weave = createWeave(wasm);
  const discovery = createDiscovery(wasm, createFeatures(wasm));
  const bank = createBank(analysis, discovery),
    tx = createTransport(analysis, weave, ended);
  const clamp = (n, max) => Math.max(0, Math.min(max, n));
  const fmt = (t) => {
    const ms = Math.round(t * 1000);
    return (
      String(Math.floor(ms / 60000)).padStart(2, '0') +
      ':' +
      ((ms % 60000) / 1000).toFixed(3).padStart(6, '0')
    );
  };
  const signed = (n, d = 2) =>
    Number.isFinite(n)
      ? n > 0
        ? '+' + n.toFixed(d)
        : n.toFixed(d).replace('-', '−')
      : n === -Infinity
        ? '−∞'
        : '—';
  const keyName = (i) => 'Pearl 0' + (i + 1);
  const channels = (t) =>
    t.channels === 2 ? 'Stereo' : t.channels === 1 ? 'Mono' : t.channels + ' ch → 2';
  function requireWeave(result) {
    if (!result.ok) throw Error(result.message);
    if (!result.weave) throw Error('Expected a score with a Weave instrument.');
    return result.weave;
  }
  // The host may be performing a stage score while this view loads its example.
  let source = original,
    plan = requireWeave(engine.check(original)),
    song,
    current = 3,
    mode = plan.mode,
    track = false,
    cursor = 0,
    live,
    loadId = 0,
    scoreId = 0,
    suspended = false,
    timer;
  let sampleTick = 0,
    playId = 0;
  const held = new Map();
  const monitor = () => [...held.values()].at(-1) || mode;
  const selected = () => song.items[current];
  const passage = () => (track ? live : selected());
  const frame = () => (tx.playing ? tx.frame() : cursor);
  const position = () => frame() + (track ? 0 : selected().at);
  function notify(s, persist = false) {
    clearTimeout(timer);
    $('status').textContent = s;
    if (s && !persist) timer = setTimeout(() => ($('status').textContent = ''), 4700);
  }
  function updateReadings(x) {
    $('corr').textContent = signed(x.corr, 3);
    $('side').textContent = Number.isFinite(x.ratio) ? (100 * x.ratio).toFixed(2) : '—';
    $('fold').textContent = signed(x.fold);
    $('peak').textContent = signed(x.peak);
    $('peak').parentElement.classList.toggle('over', x.peak > 0);
    const amounts = [(x.corr + 1) / 2, x.ratio, Math.abs(x.fold) / 6, (x.peak + 60) / 60];
    document
      .querySelectorAll('.line i')
      .forEach(
        (el, i) =>
          (el.style.width = 100 * (Number.isNaN(amounts[i]) ? 0 : clamp(amounts[i], 1)) + '%')
      );
    const seconds = x.length / song.rate;
    const duration = seconds < 0.01 ? x.length + ' frames' : seconds.toFixed(2) + ' s';
    $('badge').textContent = (track ? 'Track' : keyName(current)) + '  /  ' + duration + ' ↗';
  }
  function clock(pos) {
    $('when').textContent = fmt(pos / song.rate);
    $('timeline').setAttribute('aria-valuenow', track ? pos : selected().at);
    $('timeline').setAttribute('aria-valuetext', fmt((track ? pos : selected().at) / song.rate));
  }
  function scan(pos) {
    const n = Math.min(song.frames, Math.round(song.rate * 0.4));
    live = bank.measure(song, clamp(pos - Math.floor(n / 2), song.frames - n), n);
  }
  function tick(t) {
    const f = frame(),
      pos = track ? f : f + selected().at;
    if (track && tx.playing && t - sampleTick >= 135) {
      sampleTick = t;
      scan(pos);
      updateReadings(live);
      surface.update(live, plan, monitor(), true);
    }
    if (tx.playing) clock(pos);
    const phase = track ? (pos / song.rate / 4) % 1 : f / selected().length;
    return {
      song,
      plan,
      current,
      passage: passage(),
      mode: monitor(),
      playing: tx.playing,
      track,
      position: pos,
      phase,
    };
  }
  function listen() {
    const value = monitor();
    if (tx.monitor !== value) tx.route(value, plan.ramp);
    $('hint').innerHTML = held.size
      ? 'Release to return'
      : matchMedia('(pointer:coarse)').matches
        ? 'Tap to compare'
        : 'Hold <kbd>M</kbd> for mono · <kbd>S</kbd> for Side';
    modes.forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === value));
    surface.update(passage(), plan, value);
  }
  function playback() {
    const state = tx.playing ? 'Pause' : 'Play';
    $('play').setAttribute('aria-label', state);
    $('play').title = state + ' · Space';
    $('play').innerHTML =
      '<svg viewBox="0 0 24 24"><path d="' +
      (tx.playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M6 3l15 9L6 21z') +
      '"/></svg>';
    clock(position());
    finderStatus();
    surface.refresh();
  }
  function helpLine() {
    $('sub').textContent = compact.matches
      ? track
        ? 'Tap the waveform to seek.'
        : 'Tap a pearl to play. Hold for ' + (plan.hold === 'side' ? 'Side' : plan.hold) + '.'
      : track
        ? 'Press Shift + 1–9 to place a pearl.'
        : 'Drop audio or play a pearl with 1–9.';
  }
  compact.addEventListener('change', helpLine);
  const profiles = {
    Balanced: [1, 1, 1],
    Beats: [1, 0, 0],
    Transients: [0, 1, 0],
    Width: [0, 0, 1],
    Even: [0, 0, 0],
  };
  const labels = {
    beat: 'Beat',
    transient: 'Transient',
    widen: 'Widens',
    narrow: 'Narrows',
    manual: 'Pinned',
    even: 'Even',
    fallback: 'Fill',
  };
  function profile() {
    if (!discovery.active(plan.discovery)) return 'Even';
    const { beats, transients, width } = plan.discovery;
    return (
      Object.keys(profiles).find((k) => profiles[k].join() === [beats, transients, width].join()) ||
      'Custom'
    );
  }
  function evidence(r, f) {
    if (r.bpm) return r.bpm.toFixed(1) + ' BPM';
    if (r.span) return (100 * r.before).toFixed(1) + ' → ' + (100 * r.after).toFixed(1) + '% Side';
    if (r.kind === 'transient') return 'Sharp attack';
    if (r.kind === 'manual') return 'Frame ' + f.at;
    return r.kind === 'even' ? 'Even spacing' : 'Extra passage';
  }
  function explanation(f) {
    const r = f.reason;
    const time = fmt((r.event ?? f.at) / song.rate);
    if (r.bpm)
      return (
        'Beat at ' + time + ' · ' + evidence(r, f) + ' estimated from repeated attacks nearby.'
      );
    if (r.span)
      return (
        (r.kind === 'widen' ? 'Widens' : 'Narrows') +
        ' at ' +
        time +
        ' · ' +
        evidence(r, f) +
        ' over ' +
        Math.round((r.span * 1000) / song.rate) +
        ' ms on each side.'
      );
    if (r.kind === 'transient')
      return 'Transient at ' + time + ' · Rapid rise above the previous 50 ms.';
    if (r.kind === 'manual')
      return 'Pinned to frame ' + f.at + '. Unpin in Discover to restore the suggestion.';
    return r.kind === 'even'
      ? 'Even spacing is selected.'
      : 'No separate event selected here. An extra passage fills this key.';
  }
  function identify() {
    $('focusName').textContent = profile();
    $('reason').hidden = track;
    const r = selected().reason;
    $('reason').dataset.kind = r.kind;
    $('reason').textContent =
      labels[r.kind] + (r.bpm || r.span ? ' · ' + evidence(r, selected()) : '');
    $('reason').title = explanation(selected());
    pins.forEach((b, i) => {
      const f = song.items[i];
      b.dataset.kind = f.reason.kind;
      b.title = keyName(i) + ' · ' + explanation(f);
      b.setAttribute('aria-label', b.title);
    });
  }
  function finderStatus() {
    if (!$('finder').open) return;
    $('results')
      .querySelectorAll('.audition')
      .forEach((b, i) => {
        const on = tx.playing && !track && i === current;
        b.setAttribute('aria-pressed', on);
        b.closest('.result').classList.toggle('selected', !track && i === current);
        b.querySelector('.glyph').classList.toggle('pause', on);
      });
  }
  function commitEdits(updated) {
    // Validate and prepare before committing. Keep the whole hybrid score intact.
    const next = requireWeave(host.check(updated));
    const items = bank.prepare(song, next, song.items);
    const compiled = host.revision(updated);
    plan = requireWeave(compiled);
    ++scoreId;
    source = updated;
    song.items = items;
  }
  function commitSettings(updated) {
    commitEdits(updated);
    changeScope(false, 0, false);
    showPicks();
  }
  function pinToggle(i) {
    try {
      const updated =
        plan.positions[i] === null
          ? bank.place(source, plan, i, song.items[i].at)
          : bank.unplace(source, plan, i);
      commitSettings(updated);
      $('results').children[i].querySelector('.lock').focus({ preventScroll: true });
    } catch (error) {
      $('feedback').textContent = error.message;
    }
  }
  function showPicks() {
    const focus = profile();
    $('fileSummary').textContent =
      song.name + ' · ' + focus + ' · ' + (song.frames / song.rate).toFixed(2) + ' s';
    for (const b of $('profiles').children) b.setAttribute('aria-pressed', b.textContent === focus);
    const count = (k) => song.items.filter((x) => x.reason.kind === k).length;
    const pinned = count('manual'),
      fills = count('fallback');
    $('feedback').textContent =
      (fills ? fills + ' of 9 filled without a distinct event. ' : '') +
      (pinned
        ? pinned + ' pinned. Unpin to restore suggestions.'
        : 'Pin a passage to keep it on this key when you change focus.');
    $('results').replaceChildren();
    song.items.forEach((f, i) => {
      const r = f.reason;
      const row = document.createElement('div');
      row.className = 'result';
      row.dataset.kind = r.kind;
      const b = document.createElement('button');
      b.className = 'audition';
      b.title = explanation(f);
      b.setAttribute('aria-label', 'Audition ' + keyName(i) + '. ' + b.title);
      for (const [name, text] of [
        ['index', i + 1],
        ['label', labels[r.kind]],
        ['time', fmt((r.event ?? f.at) / song.rate)],
        ['why', evidence(r, f)],
        ['glyph', ''],
      ]) {
        const span = document.createElement('span');
        span.className = name;
        span.textContent = text;
        b.append(span);
      }
      b.onclick = () => {
        if (!track && current === i && tx.playing) pause(true);
        else pick(i);
      };
      const pin = document.createElement('button');
      pin.className = 'lock';
      pin.textContent = r.kind === 'manual' ? 'Unpin' : 'Pin';
      pin.setAttribute('aria-label', pin.textContent + ' ' + keyName(i));
      pin.onclick = () => pinToggle(i);
      row.append(b, pin);
      $('results').append(row);
    });
    finderStatus();
  }
  for (const [name, [beats, transients, width]] of Object.entries(profiles)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      if (name === profile()) return;
      try {
        commitSettings(bank.configure(source, plan, { beats, transients, width }));
      } catch (e) {
        $('feedback').textContent = e.message;
      }
    };
    $('profiles').append(b);
  }
  $('discover').onclick = () => {
    if (!song) return;
    releaseAll();
    notify('');
    $('finder').showModal();
    showPicks();
    $('profiles').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
  };
  $('report').onclick = () => download(bank.csv(song), 'text/csv', song.name + ' - Pearls.csv');
  $('storeScore').onclick = () =>
    download(
      source,
      'text/plain',
      host.imports.length ? host.filename.split('/').pop() : plan.title + '.mleko'
    );
  $('finder').onkeydown = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      pick(Number(e.key) - 1);
    }
  };
  function sync() {
    $('title').textContent = plan.title;
    $('title').title = plan.title;
    document.title = 'Mleko · ' + plan.title + ' · Weave';
    helpLine();
    if (!song) return;
    if (track) scan(position());
    $('guide').textContent = track
      ? 'Click the waveform to seek'
      : 'Click the waveform to move this pearl';
    $('pearl').setAttribute('aria-pressed', !track);
    $('track').setAttribute('aria-pressed', track);
    $('timeline').setAttribute('aria-valuemax', song.frames - (track ? 1 : selected().length));
    $('timeline').setAttribute(
      'aria-label',
      track ? 'Seek in the recording' : 'Set start sample for ' + keyName(current)
    );
    $('name').textContent = song.name;
    $('name').title = song.name;
    $('detail').textContent = channels(song) + ' · ' + song.rate / 1000 + ' kHz';
    $('detail').title = song.method;
    $('howlong').textContent = 'of ' + fmt(song.frames / song.rate);
    pins.forEach((b, i) => {
      b.setAttribute('aria-pressed', !track && i === current);
    });
    identify();
    updateReadings(passage());
    listen();
    playback();
  }
  function ended() {
    cursor = 0;
    sync();
  }
  function pause(rewind = false) {
    ++playId;
    cursor = rewind ? 0 : frame();
    tx.stop();
    sync();
  }
  async function start() {
    const id = ++playId;
    try {
      await tx.init();
      if (id !== playId) return;
      tx.start(song, track ? null : selected(), plan, cursor);
      playback();
    } catch (e) {
      if (id === playId) {
        tx.stop();
        playback();
        notify('Cannot start audio. ' + e.message);
      }
    }
  }
  function toggle() {
    if (tx.playing) pause();
    else start();
  }
  function changeScope(next, offset = 0, resume = tx.playing) {
    ++playId;
    tx.stop();
    track = next;
    cursor = offset;
    sync();
    if (resume) start();
  }
  function pick(i) {
    current = i;
    changeScope(false, 0, true);
  }
  function place(i, at, resume = tx.playing, keepTrack = false) {
    const startAt = clamp(Math.round(at), song.frames - selected().length);
    try {
      commitEdits(bank.place(source, plan, i, startAt));
      current = i;
      if (keepTrack && track) {
        sync();
        notify(keyName(i) + ' · ' + fmt(startAt / song.rate));
      } else changeScope(false, 0, resume);
      return true;
    } catch (e) {
      notify(e.message);
      return false;
    }
  }
  function seek(at) {
    if (track) changeScope(true, clamp(Math.round(at), song.frames - 1));
    else place(current, at);
  }
  function closeDialogs() {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  }
  function activate(code, compiled) {
    const next = requireWeave(compiled);
    const items = song && bank.prepare(song, next, song.items);
    // Supersede background installation. The parent may immediately call
    // loadAudio with the same pending File, which should reuse its scan.
    if (suspended) ++loadId;
    ++scoreId;
    suspended = false;
    refreshAvailability();
    closeDialogs();
    releaseAll();
    plan = next;
    mode = next.mode;
    source = code;
    if (song) song.items = items;
    changeScope(false, 0, false);
    if (song) notify(next.title + ' applied' + clampNotice());
  }
  function suspend() {
    suspended = true;
    ++loadId;
    pending = null;
    ++scoreId;
    pause(true);
    releaseAll();
    closeDialogs();
    document.body.classList.remove('drag');
    main.inert = true;
    notify('');
  }
  function clampNotice() {
    return song.items.some((f, i) => plan.positions[i] != null && f.at !== plan.positions[i])
      ? ' · Positions past the last full window were moved to its start.'
      : '';
  }
  function diagnostic(message, error = false) {
    $('diagnostic').classList.toggle('bad', error);
    $('diagnostic').textContent = message;
  }
  function validate(select = false, commit = false) {
    const code = $('code');
    const result = commit ? host.apply(code.value) : host.check(code.value);
    if (!result.ok) {
      diagnostic(
        result.rootOffset != null
          ? result.message
          : 'Line ' + result.line + ', column ' + result.column + ' · ' + result.message,
        true
      );
      if (select) {
        code.focus();
        const at = result.rootOffset ?? result.offset;
        code.setSelectionRange(at, at + 1);
      }
    } else if (result.weave) {
      const next = result.weave;
      diagnostic(
        (result.kind === 'hybrid' ? 'Stage + Weave · ' : 'Weave · ') +
          next.threads +
          ' threads · ' +
          next.material +
          ' · 9 × ' +
          next.length +
          ' s · ' +
          (next.loop ? 'loop' : 'one shot') +
          (discovery.active(next.discovery) ? ' · Discover' : ' · Even spacing')
      );
    } else diagnostic('Stage · ' + result.title);
    return result;
  }
  function showScore(code) {
    releaseAll();
    notify('');
    $('code').value = code;
    validate();
    if (!$('editor').open) $('editor').showModal();
  }
  async function readScore(file, draft) {
    if (suspended) return;
    const id = ++scoreId;
    try {
      if (file.size > 512 * 1024 + 3) throw Error('Score exceeds 512 KiB.');
      const code = await file.text();
      if (id !== scoreId) return;
      if (draft || !host.open(code).ok) {
        if (song) pause();
        showScore(code);
      }
    } catch (e) {
      if (id !== scoreId) return;
      if (draft) diagnostic(e.message, true);
      else notify(e.message);
    }
  }
  // Both views share one completed decode and one in-flight request. If
  // another score requests the same file, only recompute its nine picks.
  let pending;
  async function readRecording(job) {
    const { file } = job;
    try {
      const input = file ? await file.arrayBuffer() : bytes(example);
      if (pending !== job) return null;
      const data = await decodeAudio(input);
      if (pending !== job) return null;
      const name = file ? file.name.replace(/\.[^.]*$/, '') || file.name : 'Night Current';
      const found = await discovery.scan(data, (x) => {
        if (pending !== job) throw Error('Superseded by another recording');
        job.progress?.(x);
      });
      if (pending !== job) return null;
      return { ...data, file, name, discovery: found, wave: bank.waveform(data) };
    } catch (error) {
      if (pending !== job) return null;
      throw error;
    } finally {
      if (pending === job) pending = null;
    }
  }
  function recording(file, progress) {
    if (song && song.file === file) {
      pending = null;
      return song;
    }
    if (pending && pending.file === file) {
      pending.progress = progress;
      return pending.promise;
    }
    const job = { file, progress };
    pending = job;
    job.promise = readRecording(job);
    return job.promise;
  }
  function install(next, nextPlan) {
    next.items = bank.prepare(next, nextPlan, next.items);
    ++playId;
    tx.reset();
    releaseAll();
    cursor = 0;
    track = false;
    current = next.file ? 0 : 3;
    song = next;
  }
  // While Stage owns the transport, background analysis must never play,
  // focus, unsuspend Weave or report a new foreground recording to the host.
  function cancelSignals() {
    if (suspended) {
      ++loadId;
      pending = null;
    }
  }
  async function prepareSignals(file, nextPlan) {
    if (!suspended) {
      if (!song || song.file !== file) return null;
      return bank.signals(song, nextPlan ? bank.prepare(song, nextPlan, song.items) : []);
    }
    const id = ++loadId;
    let next;
    try {
      next = await recording(file);
    } catch (error) {
      if (id !== loadId) return null;
      throw error;
    }
    if (!next || id !== loadId || !suspended) return null;
    // Field-only scores have no pearl bank. Keep the hidden view's own
    // passage data valid, but never invent event markers for Stage.
    if (song !== next) install(next, nextPlan ?? plan);
    else if (nextPlan) song.items = bank.prepare(song, nextPlan, song.items);
    return bank.signals(song, nextPlan ? song.items : []);
  }
  function refreshAvailability() {
    document.querySelectorAll('main section, main footer').forEach((el) => (el.inert = !song));
    $('edit').disabled = !song;
    main.inert = false;
  }
  async function loadAudio(file) {
    if (suspended) return;
    const id = ++loadId;
    notify('Reading audio…', true);
    try {
      const next = await recording(file, (x) =>
        notify('Finding beats, attacks and width changes · ' + Math.round(x * 100) + '%', true)
      );
      if (!next || id !== loadId) return;
      install(next, plan);
      closeDialogs();
      host.recording('weave', file);
      mode = plan.mode;
      sync();
      const message = clampNotice();
      notify(message ? next.name + message : '');
      return true;
    } catch (e) {
      if (id !== loadId) return;
      if (!song) {
        $('name').textContent = 'Open audio';
        $('detail').textContent = 'Choose a local file';
      }
      notify('Cannot read this recording. ' + e.message, !song);
    } finally {
      if (id === loadId) refreshAvailability();
    }
  }
  function download(data, type, name) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-');
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
  }
  function inspect() {
    releaseAll();
    notify('');
    if (tx.playing) pause();
    const f = passage();
    $('inspectTitle').textContent = track ? 'Track window' : keyName(current);
    $('source').textContent = song.name + ' · ' + song.method + ' · ' + song.rate + ' Hz';
    $('explanation').hidden = track;
    $('explanation').textContent = track ? '' : explanation(f);
    $('sample').max = song.frames - f.length;
    $('sample').value = f.at;
    $('sample').parentElement.hidden = track;
    $('range').textContent =
      fmt(f.at / song.rate) +
      ' – ' +
      fmt((f.at + f.length) / song.rate) +
      ' · ' +
      f.length.toLocaleString('en-US') +
      ' frames';
    $('levels').replaceChildren();
    ['Left', 'Right', 'Mid', 'Side'].forEach((channel, k) => {
      const tr = $('levels').insertRow();
      [
        channel,
        signed(10 * Math.log10(f.power[k]), 3),
        signed(20 * Math.log10(f.peaks[k]), 3),
      ].forEach((s) => (tr.insertCell().textContent = s));
    });
    $('statistics').textContent =
      'L/R ' +
      signed(f.corr, 5) +
      ' · Side ' +
      (Number.isFinite(f.ratio) ? (100 * f.ratio).toFixed(3) + '%' : '—') +
      ' · Mono ' +
      signed(f.fold, 3) +
      ' dB';
    $('method').textContent =
      'Source measurements and the 32-bit float stereo WAV use the decoded samples before fades and monitoring.' +
      (tx.outputRate ? ' Playback output runs at ' + tx.outputRate + ' Hz.' : '');
    if (!$('inspector').open) $('inspector').showModal();
  }
  const holds = new Map();
  function arm(key) {
    disarm(key);
    holds.set(
      key,
      setTimeout(() => {
        held.set(key, plan.hold);
        listen();
      }, 260)
    );
  }
  function disarm(key) {
    clearTimeout(holds.get(key));
    holds.delete(key);
    if (held.delete(key) && song) listen();
  }
  function releaseAll() {
    holds.forEach((id) => clearTimeout(id));
    holds.clear();
    const n = held.size;
    held.clear();
    if (n && song) listen();
  }
  for (let i = 0; i < 9; i++) {
    const b = document.createElement('button');
    b.className = 'pin';
    b.innerHTML = '<span>' + (i + 1) + '</span>';
    b.onpointerdown = (e) => {
      if (e.button !== 0 || !song) return;
      b.setPointerCapture(e.pointerId);
      pick(i);
      arm('pointer' + e.pointerId);
    };
    b.onpointerup = (e) => {
      disarm('pointer' + e.pointerId);
      // Some mobile browsers grant audio activation only on touch release.
      if (e.pointerType === 'touch' && !tx.playing)
        tx.init().catch(() => notify('Press play to enable sound.'));
    };
    b.onpointercancel = b.onlostpointercapture = (e) => disarm('pointer' + e.pointerId);
    b.oncontextmenu = (e) => e.preventDefault();
    b.onclick = (e) => {
      if (e.detail === 0 && song) pick(i);
    };
    pins.push(b);
    $('pins').append(b);
  }
  const surface = createSurface(weave, pins, tick);
  modes.forEach(
    (b) =>
      (b.onclick = () => {
        mode = b.dataset.mode;
        if (song) listen();
      })
  );
  $('play').onclick = () => {
    if (song) toggle();
  };
  $('track').onclick = () => {
    if (song && !track) changeScope(true);
  };
  $('pearl').onclick = () => {
    if (song && track) changeScope(false);
  };
  $('timeline').onclick = (e) => {
    if (!song) return;
    const box = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - box.left) / box.width) * song.frames);
  };
  $('timeline').onkeydown = (e) => {
    if (!song) return;
    const step = track
      ? Math.round(song.rate * (e.shiftKey ? 1 : 0.1))
      : e.shiftKey
        ? Math.round(song.rate * 0.01)
        : 1;
    const base = track ? position() : selected().at;
    const at = { Home: 0, End: song.frames, ArrowLeft: base - step, ArrowRight: base + step }[
      e.key
    ];
    if (typeof at === 'number') {
      e.preventDefault();
      seek(at);
    }
  };
  $('badge').onclick = $('meters').onclick = () => {
    if (song) inspect();
  };
  $('meters').onkeydown = (e) => {
    if (song && (e.key === 'Enter' || (e.key === ' ' && tabFocus))) {
      e.preventDefault();
      inspect();
    }
  };
  $('move').onclick = () => {
    if ($('sample').reportValidity() && place(current, $('sample').valueAsNumber, false)) inspect();
  };
  $('sample').onkeydown = (e) => {
    if (e.key === 'Enter') $('move').click();
  };
  $('wave').onclick = () =>
    download(
      bank.wav(song, passage()),
      'audio/wav',
      song.name + ' - ' + (track ? 'Window' : keyName(current)) + '.wav'
    );
  $('csv').onclick = () => download(bank.csv(song), 'text/csv', song.name + ' - Pearls.csv');
  $('help').onclick = () => {
    releaseAll();
    $('settings').textContent =
      'This score uses ' +
      plan.threads +
      ' threads, ' +
      plan.fade +
      ' ms edge fades and ' +
      plan.ramp +
      ' ms monitor ramps. Track measurements use a centred 400 ms window. Short recordings use shorter passages.';
    $('explain').showModal();
  };
  $('demo').onclick = () => {
    $('explain').close();
    loadAudio(null);
  };
  $('edit').onclick = () => {
    releaseAll();
    if (song) pause();
    showScore(source);
  };
  $('code').oninput = () => validate();
  $('reset').onclick = () => showScore(original);
  $('apply').onclick = () => {
    validate(true, true);
  };
  $('save').onclick = () => {
    const next = validate(true);
    if (next.ok)
      download(
        $('code').value,
        'text/plain',
        next.imports?.length ? host.filename.split('/').pop() : next.title + '.mleko'
      );
  };
  $('code').onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      $('apply').click();
    }
  };
  document
    .querySelectorAll('[data-close]')
    .forEach((b) => (b.onclick = () => b.closest('dialog').close()));
  function browse(button, input, handler) {
    $(button).onclick = () => $(input).click();
    $(input).onchange = (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (file) handler(file);
    };
  }
  browse('openScore', 'scoreFile', (f) => readScore(f, true));
  browse('choose', 'file', loadAudio);
  let tabFocus = false;
  document.addEventListener('pointerdown', () => {
    tabFocus = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') tabFocus = true;
    if (
      e.defaultPrevented ||
      suspended ||
      !song ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      document.querySelector('dialog[open]')
    )
      return;
    const k = e.key.toLowerCase(),
      digit = e.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1] || (/^[1-9]$/.test(k) ? k : null);
    if (!digit && !['m', 's', ' ', 'escape'].includes(k)) return;
    if (digit) tabFocus = false;
    if (k === ' ' && e.target.matches('button') && tabFocus) return;
    e.preventDefault();
    if (e.repeat) return;
    if (digit) {
      if (e.shiftKey) place(Number(digit) - 1, position(), tx.playing, true);
      else {
        pick(Number(digit) - 1);
        arm(e.code || k);
      }
    } else if (k === 'm' || k === 's') {
      held.set(e.code || k, k === 'm' ? 'mono' : 'side');
      listen();
    } else if (k === ' ') toggle();
    else {
      releaseAll();
      pause(true);
    }
  });
  document.addEventListener('keyup', (e) => disarm(e.code || e.key.toLowerCase()));
  window.addEventListener('blur', releaseAll);
  document.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    document.body.classList.add('drag');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) document.body.classList.remove('drag');
  });
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    document.body.classList.remove('drag');
    const files = [...e.dataTransfer.files];
    const score = files.find((f) => /\.mleko$/i.test(f.name));
    const audio = files.find((f) => !/\.mleko$/i.test(f.name));
    if ($('editor').open && score) {
      await readScore(score, true);
      return;
    }
    closeDialogs();
    const ticket = ++scoreId;
    if (audio) {
      if (!(await loadAudio(audio))) return;
    }
    if (score && ticket === scoreId) await readScore(score, false);
  });
  await loadAudio(null);
  return { activate, suspend, loadAudio, prepareSignals, cancelSignals };
}
