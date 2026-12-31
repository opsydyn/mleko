// No recording, source path, grid or score is part of a portable take.
// Keep this factory closed for the offline player and the Node test suite.
export function createTakeModel() {
  const maxEvents = 256, maxBeat = 256, maxBytes = 65536;
  function check(condition) {
    if (!condition) throw Error('Expected a valid Mleko take, up to 256 taps and 256 beats.');
  }
  function exact(obj, names) {
    return obj && typeof obj === 'object' && !Array.isArray(obj) &&
      Object.keys(obj).length === names.length && names.every(k => Object.hasOwn(obj, k));
  }
  function tap(beat, key, pressure) {
    check(Number.isFinite(beat) && beat >= 0 && beat <= maxBeat &&
      Number.isInteger(key) && key >= 1 && key <= 9 &&
      Number.isFinite(pressure) && pressure >= 0.01 && pressure <= 1);
    return Object.freeze({ beat: +beat.toFixed(5), key, pressure: +pressure.toFixed(3) });
  }
  function validated(events) {
    check(Array.isArray(events) && events.length > 0 && events.length <= maxEvents);
    let last = 0;
    return events.map(event => {
      check(exact(event, ['beat', 'key', 'pressure']) && event.beat >= last);
      last = event.beat;
      return tap(event.beat, event.key, event.pressure);
    });
  }
  function read(text) {
    check(typeof text === 'string' && text.length <= maxBytes);
    let doc;
    try { doc = JSON.parse(text); } catch { check(false); }
    check(exact(doc, ['format', 'version', 'events']) &&
          doc.format === 'mleko.take' && doc.version === 1);
    return validated(doc.events);
  }
  function write(events) {
    return JSON.stringify({ format: 'mleko.take', version: 1, events: validated(events) }, null, 2) + '\n';
  }
  // Both directions use Blood's piecewise tempo map. Extend it periodically
  // so recording and playback can pass the end of the source any number of times.
  function clock(grid, length) {
    const first = grid.beatAt(0), span = grid.beatAt(length) - first;
    check(Number.isFinite(span) && span > 0 && length > 0);
    return {
      beatAt(seconds) {
        const lap = Math.floor(seconds / length);
        return grid.beatAt(seconds - lap * length) + lap * span;
      },
      secondsAt(position) {
        const lap = Math.floor((position - first) / span);
        return grid.secondsAt(position - lap * span) + lap * length;
      }
    };
  }
  function plan(events, timeline, startTime) {
    const first = Math.ceil(timeline.beatAt(startTime));
    return validated(events).map(e => ({ ...e, at: timeline.secondsAt(first + e.beat) }));
  }
  // A local placement is never part of a portable take. A recording starts
  // at a song time, while a manually attached take starts on a chosen phrase.
  // Keep the tap offsets in beats and resolve seconds at the return, so both
  // tempo changes and a wrapping transport preserve timing.
  function recalls(events, matches, grid, length, placement, gain, varyTap) {
    const empty = { count: 0, returns: 0, window: () => [] };
    if (!events.length || !matches.length || !placement || !gain) return empty;
    check(Number.isFinite(gain) && gain > 0 && gain <= 1 && Number.isFinite(length) && length > 0);
    const taps = validated(events);
    const first = grid.beatAt(0), period = grid.beatAt(length) - first;
    const manual = Number.isFinite(placement.from);
    check(period > 0 && (manual || (Number.isFinite(placement.time) && placement.time >= 0)));
    const zero = manual ? placement.from - taps[0].beat : grid.beatAt(placement.time % length);
    const timed = taps.map(tap => {
      const beat = zero + tap.beat;
      const position = manual ? beat : beat - Math.floor((beat - first) / period) * period;
      return { key: tap.key, pressure: tap.pressure * gain, beat: +position.toFixed(5) };
    }).sort((a,b) => a.beat - b.beat);
    // Each event belongs to a half-open source interval. A tap exactly on a
    // boundary sounds once. Duplicate identical hits collapse to the last one.
    const groups = new Map(), phrases = [];
    let count = 0, muted = 0;
    for (const match of matches) {
      const { from, beats, evolution } = match;
      if (manual && from !== placement.from) continue;
      if (from > timed.at(-1).beat || from + beats <= timed[0].beat) continue;
      const key = from + '/' + beats;
      if (!groups.has(key)) {
        const offsets = new Map();
        for (const tap of timed) {
          if (tap.beat < from) continue;
          if (tap.beat >= from + beats) break;
          const delta = +(tap.beat - from).toFixed(5);
          offsets.set(delta + '/' + tap.key, { ...tap, delta });
        }
        groups.set(key, [...offsets.values()]);
      }
      const offsets = groups.get(key);
      if (offsets.length) {
        // Blood scales every tap on this return by 1 + pressure. A silent
        // variation should not retrigger a voice or advance the hit count.
        if (evolution?.outputs.pressure === -1) {
          muted += offsets.length;
          continue;
        }
        count += offsets.length;
        phrases.push({ match, offsets });
      }
    }
    if (!phrases.length) return muted ? { ...empty, muted } : empty;
    // Keep at most one return in memory. Apply each variation directly to
    // the source, never to an earlier variation. The monotone swing keeps
    // beat order and the half-open phrase boundaries intact.
    let cached, varied;
    function tapsFor(phrase) {
      const { match, offsets } = phrase;
      if (!match.evolution && !match.alignment) return offsets;
      if (cached === phrase) return varied;
      varied = offsets.map(({ key, delta, pressure }) => {
        const tap = varyTap({ key, delta, pressure }, match);
        if (!match.evolution) return tap;
        const variation = { visit: match.evolution.inputs.visits, original: key,
          swing: tap.delta - delta };
        return { ...tap, variation };
      });
      cached = phrase;
      return varied;
    }
    // Scan only the disjoint return intervals intersecting this audio tick.
    // Avoid allocating one event for every tap × occurrence up front.
    function window(begin, stop) {
      if (!(Number.isFinite(begin) && Number.isFinite(stop) && stop > begin)) return [];
      const due = [];
      for (let lap = Math.floor(begin / length); lap * length < stop; lap++) {
        const origin = lap * length;
        let lo = 0, hi = phrases.length;
        while (lo < hi) {
          const m = (lo + hi) >>> 1;
          if (phrases[m].match.end + origin <= begin) lo = m + 1;
          else hi = m;
        }
        for (let i = lo; i < phrases.length && phrases[i].match.start + origin < stop; i++) {
          const { match } = phrases[i];
          for (const { key, pressure, delta, variation, alignedTime } of tapsFor(phrases[i])) {
            if (pressure <= 0) continue;
            const beat = alignedTime == null ? match.at + delta : grid.beatAt(alignedTime);
            const at = (alignedTime ?? grid.secondsAt(beat)) + origin;
            if (at >= stop) break;
            if (at >= begin) {
              const hit = { key, pressure, beat, at };
              if (variation) hit.variation = variation;
              due.push(hit);
            }
          }
        }
      }
      return due;
    }
    return { count, returns: phrases.length, window };
  }
  return { maxEvents, maxBeat, maxBytes, tap, read, write, clock, plan, recalls };
}

// Stage adapter. Cue against the audio clock independently of the GPU. Use
// the same bounded buffers, envelopes and output bus as a physical key press.
export function createPortableTakes() {
  const model = createTakeModel();
  const opener = document.createElement('button');
  opener.id = 'takeOpen';
  opener.type = 'button';
  opener.setAttribute('aria-controls', 'takeStudio');
  opener.setAttribute('aria-expanded', 'false');
  opener.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/><path d="M8 14h8"/></svg>Takes';
  by('intro').append(opener);
  const panel = document.createElement('section');
  panel.id = 'takeStudio';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Portable takes');
  panel.innerHTML = `
    <div class="tkToolbar">
      <strong>Take</strong>
      <button id="takeRecord" aria-pressed="false"><i></i>Record</button>
      <button id="takeReplay" aria-pressed="false">Replay</button>
      <span id="takeStatus" role="status"></span>
      <button id="takeRead">Open</button>
      <input id="takeFile" type="file" accept=".json,application/json" hidden>
      <button id="takeWrite" title="Save beat offsets, pad numbers and pressure only">Save</button>
      <button id="takeClose" aria-label="Close takes">✕</button>
    </div>
    <div id="takeRefrain" hidden>
      <button id="takeRecall" aria-pressed="false" title="Play recorded taps again when their phrase returns">Recall</button>
      <select id="takeRecallSource" aria-label="Source phrase for gestures"></select>
      <span id="takeRecallStatus" role="status"></span>
    </div>
    <div id="takeRoll">
      <div id="takeLane" role="group" aria-label="Taps in beats"></div>
      <div id="takeCursor" hidden></div>
    </div>
    <div id="takeInspect">
      <select id="takeSelection" aria-label="Selected tap"></select>
      <label>Beat <input id="takeBeat" type="number" step="any" min="0" max="256"></label>
      <label>Key <input id="takeKey" type="number" min="1" max="9" step="1"></label>
      <label>Level <input id="takePressure" type="number" min="1" max="100" step="0.1" title="Pressure as a percentage">%</label>
      <button id="takeDelete">Remove</button>
      <button id="takeUndo">Undo</button>
      <span>Only gestures are saved</span>
    </div>`;
  by('view').after(panel);
  const lane = by('takeLane'), cursor = by('takeCursor'), chooser = by('takeSelection');
  const record = by('takeRecord'), replay = by('takeReplay');
  const beatBox = by('takeBeat'), keyBox = by('takeKey'), forceBox = by('takePressure');
  const status = text => { by('takeStatus').textContent = text; };
  const how = 'Record, then tap keys 1–9. The first tap starts the take.';
  const digits = n => +n.toFixed(3);
  const history = [];
  let events = [], selected = 0, mode = '', working = false, range = 4;
  let clock, first, queue, pulses, skipped, tickId, source, plan, bank;
  const recallBar = by('takeRefrain'), arm = by('takeRecall'), link = by('takeRecallSource');
  const recallStatus = by('takeRecallStatus');
  // History may hold an epoch and a time, never an old AudioBuffer.
  let recording = phrase, epoch = 0, placement = null;
  let enabled = true, lastPatch, lastBank, lastMatches, choices = [];
  let schedule, alarm = null, through = 0, fired = [], hits = 0;
  function cancelRecall() {
    if (alarm === null) return;
    clearInterval(alarm);
    alarm = null;
    fired = [];
    // Only the automatic returns are silenced. Direct performance continues.
    quiet(false);
  }
  function tickRecall() {
    if (!playing || !stageActive || !enabled || phrase !== recording ||
        patch !== lastPatch || pearlMode() !== lastBank || mode === 'replay' || demo)
      return cancelRecall();
    const t = actx.currentTime - origin;
    const until = t + 0.125;
    // Never replay the intervening gestures on a late tick. A single moving
    // frontier prevents duplicates even when a new tap updates the live plan.
    if (until > through) {
      for (const { key, pressure, at, variation } of schedule.window(Math.max(through, t - 0.04), until)) {
        const when = Math.max(origin + at, actx.currentTime + 0.003);
        if (!lastBank && !sampleReady(key - 1)) continue;
        if (lastBank) playPearl(key - 1, when, pressure);
        else pluck(key - 1, when, at % period, true, pressure);
        fired.push({ key, when, variation, pressure });
      }
      through = until;
    }
    while (fired.length && fired[0].when <= actx.currentTime) {
      const { key, when, variation, pressure } = fired.shift();
      if (lastBank) triggerPearl(key, when);
      hits++;
      if (variation) {
        const delta = digits(variation.swing);
        recallStatus.textContent = 'Return ' + variation.visit + ' · Pad ' +
          variation.original + ' → ' + key + ' · ' + Math.round(100 * pressure) + '% · ' +
          (delta > 0 ? '+' : '') + delta + ' beat swing';
        recallStatus.classList.add('tkVaried');
      } else recallStatus.textContent = 'Recalled ' + key + ' · ' + hits + ' played';
      recallStatus.dataset.hits = String(hits);
    }
  }
  function refresh() {
    const changed = phrase !== recording;
    if (changed) {
      recording = phrase;
      epoch++;
      placement = null;
    }
    const bankNow = pearlMode();
    const config = patch?.refrain;
    const matches = config ? engine.refrains() : null;
    const newMap = changed || lastMatches !== matches;
    if (lastPatch !== patch || lastBank !== bankNow || newMap) {
      cancelRecall();
      hits = 0;
      lastPatch = patch;
      lastBank = bankNow;
      lastMatches = matches;
      choices = [...new Map((matches ?? []).map(m => [m.from, m.sourceStart])).entries()]
        .sort((a,b) => a[0] - b[0]);
    }
    recallBar.hidden = !config;
    opener.classList.remove('hasRecall');
    if (!config) return;
    if (placement?.epoch !== epoch) placement = null;
    if (placement?.from != null && !choices.some(([from]) => placement.from === from))
      placement = { ...placement, from: null };
    const asPlayed = placement?.time != null;
    const bound = asPlayed || placement?.from != null;
    const allowed = config.gestures === 'recorded' && config.gain > 0 && !!matches.length;
    const armed = allowed && enabled && (bound || !events.length);
    arm.disabled = !allowed || working || mode === 'replay';
    arm.setAttribute('aria-pressed',String(armed));
    link.disabled = !allowed || working || !!mode || !events.length;
    const label = asPlayed ? 'As played' : 'Link a phrase…';
    if (newMap || link.options[0]?.text !== label) {
      link.replaceChildren(new Option(label,''));
      for (const [from,start] of choices)
        link.add(new Option('From ' + textWhen(start) + ' · beat ' + digits(from), String(from)));
    }
    link.value = placement?.from == null ? '' : String(placement.from);
    schedule = bound && allowed
      ? model.recalls(events, matches, engine.styleTimeline(), period, placement, config.gain, engine.varyTap)
      : null;
    const pending = mode === 'record' && first === null;
    const count = schedule?.count ?? 0;
    const ready = armed && count > 0 && !pending && !working && mode !== 'replay' && !demo;
    recallStatus.dataset.hits = String(hits);
    recallStatus.classList.remove('tkVaried');
    recallStatus.textContent =
      config.gestures !== 'recorded' || !config.gain ? 'Gestures off in score' :
      !matches.length ? 'No returning phrases' :
      !enabled ? 'Recall off' :
      demo ? 'Paused during demo' :
      mode === 'replay' ? 'Paused during manual replay' :
      pending || !events.length ? 'Record during a source phrase' :
      !bound ? 'Choose a source to link this take' :
      !count && schedule?.muted ? 'Silent variations' :
      !count ? 'No taps in a source phrase' :
      count + (count === 1 ? ' tap' : ' taps') + ' · ' + schedule.returns +
        (schedule.returns === 1 ? ' return' : ' returns') + ' · ' +
        (config.evolve ? 'Evolving' : digits(config.gain * 100) + '%');
    opener.classList.toggle('hasRecall', ready);
    if (!ready || !playing || !stageActive) return cancelRecall();
    if (alarm === null) {
      through = Math.max(held, actx.currentTime - origin);
      alarm = setInterval(tickRecall, 20);
      tickRecall();
    }
  }
  arm.onclick = () => {
    if (events.length && placement?.time == null && placement?.from == null && choices.length) {
      placement = {epoch,from:choices[0][0]};
      enabled = true;
    } else enabled = !enabled;
    refresh();
  };
  link.onchange = () => {
    cancelRecall();
    placement = { ...placement, epoch, from: link.value === '' ? null : +link.value };
    enabled = true;
    refresh();
  };
  function save() {
    history.push({ events: events.slice(), selected, placement });
    if (history.length > 32) history.shift();
  }
  function select(index) {
    selected = index;
    const event = events[index];
    chooser.selectedIndex = event ? index : -1;
    beatBox.value = event?.beat ?? '';
    keyBox.value = event?.key ?? '';
    forceBox.value = event ? digits(event.pressure * 100) : '';
    [...lane.children].forEach((el, i) => el.setAttribute('aria-pressed', String(index === i)));
  }
  function render(text) {
    const busy = working || !!mode;
    const empty = !events.length;
    const armed = mode === 'record', running = mode === 'replay';
    record.disabled = working || running;
    replay.disabled = working || armed || empty;
    record.setAttribute('aria-pressed', String(armed));
    replay.setAttribute('aria-pressed', String(running));
    record.lastChild.textContent = armed ? 'Stop' : 'Record';
    record.title = 'Start a new take. Undo restores the previous take.';
    replay.textContent = running ? 'Stop' : 'Replay';
    replay.title = 'Start once on the next beat using the current pad bank';
    by('takeRead').disabled = busy;
    by('takeWrite').disabled = busy || empty;
    by('takeUndo').disabled = busy || !history.length;
    for (const el of [beatBox, keyBox, forceBox, chooser, by('takeDelete')])
      el.disabled = busy || empty;
    lane.replaceChildren();
    chooser.replaceChildren();
    range = Math.max(4, Math.ceil((events.at(-1)?.beat ?? 0) + 0.25));
    lane.style.setProperty('--beats', Math.min(64, range));
    events.forEach((event, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.title = 'Key ' + event.key + ' · beat ' + event.beat + ' · ' + digits(100 * event.pressure) + '%';
      dot.setAttribute('aria-label', dot.title);
      dot.textContent = event.key;
      dot.style.left = 100 * event.beat / range + '%';
      dot.style.top = (9 - event.key) * 3 + 'px';
      dot.style.setProperty('--force', event.pressure);
      dot.disabled = busy;
      dot.onclick = () => select(i);
      lane.append(dot);
      chooser.add(new Option('Tap ' + (i + 1), i));
    });
    select(selected);
    cursor.hidden = true;
    refresh();
    status(text || (empty ? how : events.length + (events.length === 1 ? ' tap' : ' taps') +
      ' · ' + digits(events.at(-1).beat) + ' beats · Replay on the current bank'));
  }
  function stop() {
    if (!mode) return;
    if (mode === 'replay') quiet(false);
    clearInterval(tickId);
    mode = '';
    render();
  }
  function capture(k, pressure = 1) {
    if (mode !== 'record' || !playing) return;
    const elapsed = Math.max(held, actx.currentTime - origin);
    const position = clock.beatAt(elapsed);
    if (first === null) {
      save();
      first = position;
      placement = { epoch, time: elapsed % period };
      events = [];
      hits = 0;
    }
    const offset = Math.max(0, position - first);
    if (offset > model.maxBeat) return stop();
    events.push(model.tap(offset, k + 1, Math.max(0.01, Math.min(1, pressure))));
    selected = events.length - 1;
    if (events.length === model.maxEvents) return stop();
    render('Recording · ' + events.length + ' taps · ' + digits(offset) + ' beats');
  }
  function tick() {
    if (!playing || !stageActive || phrase !== source || patch !== plan || pearlMode() !== bank)
      return stop();
    const t = actx.currentTime - origin;
    if (mode === 'record') {
      if (first !== null && clock.beatAt(t) - first > model.maxBeat) stop();
      return;
    }
    // A long rendering stall must never cause a burst of outdated taps.
    while (queue.length && queue[0].at <= t + 0.105) {
      const { at, key, pressure } = queue.shift(), k = key - 1;
      if (at < t - 0.06 || (!bank && !sampleReady(k))) { skipped++; continue; }
      const when = Math.max(origin + at, actx.currentTime + 0.003);
      if (bank) {
        playPearl(k, when, pressure);
        pulses.push({ key, when });
      } else pluck(k, when, at % period, true, pressure);
    }
    while (pulses.length && pulses[0].when <= actx.currentTime) {
      const { key, when } = pulses.shift();
      triggerPearl(key, when);
    }
    const position = clock.beatAt(t) - first;
    cursor.hidden = still || position < 0;
    cursor.style.left = Math.min(100, 100 * Math.max(0, position) / range) + '%';
    if (!queue.length && !pulses.length && position > events.at(-1).beat + 0.12) {
      clearInterval(tickId);
      mode = '';
      render(skipped ? 'Finished · ' + skipped + ' late or unavailable taps skipped' :
        'Played ' + events.length + (bank ? ' on Pearls' : ' on Dots'));
    }
  }
  async function begin(next) {
    if (working) return;
    if (mode) return stop();
    working = true;
    render('Preparing the transport…');
    try {
      if (demo) {
        demo = false;
        quiet(false);
        updateButtons();
      }
      if (!playing) await toggle();
      if (!playing || !stageActive || !phrase || panel.hidden)
        return render('Start playback before recording or replaying.');
      quiet(false);
      source = phrase;
      plan = patch;
      bank = pearlMode();
      clock = model.clock(engine.styleTimeline(), period);
      first = null;
      skipped = 0;
      if (next === 'replay') {
        queue = model.plan(events, clock, actx.currentTime - origin + 0.12);
        first = clock.beatAt(queue[0].at) - events[0].beat;
        pulses = [];
      }
      mode = next;
      tickId = setInterval(tick, 20);
      tick();
    } finally {
      working = false;
      render(mode === 'record' ? 'Recording · tap 1–9 to start' :
        mode === 'replay' ? 'Replaying on ' + (bank ? 'Pearls' : 'Dots') :
        'Start playback before recording or replaying.');
    }
  }
  opener.onclick = () => {
    panel.hidden = !panel.hidden;
    opener.setAttribute('aria-expanded', String(!panel.hidden));
    by('stage').classList.toggle('editingTake', !panel.hidden);
    if (panel.hidden) {
      stop();
      opener.focus();
    } else render();
  };
  by('takeClose').onclick = () => opener.click();
  record.onclick = () => begin('record');
  replay.onclick = () => begin('replay');
  chooser.onchange = () => select(chooser.selectedIndex);
  function alter() {
    const event = events[selected];
    if (!event || mode || working) return;
    let revised;
    try {
      revised = model.tap(beatBox.valueAsNumber, keyBox.valueAsNumber, forceBox.valueAsNumber / 100);
    } catch {
      return render('Use 0–256 beats, key 1–9 and 1–100% level.');
    }
    save();
    cancelRecall();
    events[selected] = revised;
    events.sort((a, b) => a.beat - b.beat);
    selected = events.indexOf(revised);
    render();
  }
  for (const box of [beatBox, keyBox, forceBox]) box.onchange = alter;
  by('takeDelete').onclick = () => {
    save();
    cancelRecall();
    events.splice(selected, 1);
    selected = Math.max(0, selected - 1);
    render();
  };
  by('takeUndo').onclick = () => {
    cancelRecall();
    hits = 0;
    ({ events, selected, placement } = history.pop());
    render();
  };
  by('takeWrite').onclick = () => downloadScore('Mleko.take.json', model.write(events));
  by('takeRead').onclick = () => by('takeFile').click();
  by('takeFile').onchange = async ev => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file || working || mode) return;
    working = true;
    render('Opening take…');
    let message;
    try {
      if (file.size > model.maxBytes) throw Error('Take exceeds 64 KiB.');
      const loaded = model.read(await file.text());
      save();
      cancelRecall();
      hits = 0;
      placement = null;
      events = loaded;
      selected = 0;
      message = 'Opened ' + events.length + ' taps · Replay on the current bank';
    } catch (e) {
      message = 'Could not open. ' + e.message;
    } finally {
      working = false;
      render(message);
    }
  };
  render();
  function stopTransport() {
    stop();
    cancelRecall();
  }
  return { capture, stop: stopTransport, refresh, transportStart: refresh };
}
