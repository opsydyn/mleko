// The transport drives the skeleton. Web Audio time drives the afterimages,
// so a pluck can still animate a paused image.
let theatre = null,
  danceOn = false,
  swarmOn = false,
  danceOffset = 0,
  projecting = false;
let lastDance = -1,
  dancePhase = 0,
  pulseSample = 0,
  drift = 0;
function resetDance() {
  resetBrush();
  cueOffset = 0;
  cueBeat = 0;
  lastCue = 0;
  releaseForm = null;
  by('burst').disabled = !!(
    ((milkOn && patch.conduct) || (swarmOn && patch.swarm?.timeline?.reactions)) &&
    !engine.sections.length
  );
  baseBeat = 0;
  baseIndex = 0;
  lastForm = 0;
  lastDance = -1;
  pulseSample = drift = 0;
  theatre?.clear();
}
function danceClock(t, tick) {
  const elapsed = t - lastDance;
  if (!live || lastDance < 0 || elapsed < 0 || elapsed > 1) {
    dancePhase = tick;
    drift = 0;
    pulseSample = 0;
    if (elapsed < 0 || elapsed > 1) theatre.clear();
  } else {
    // Refine the period without multiplying a revised BPM by the entire
    // duration of a song. Ease a small phase error out over the next beat.
    const beats = elapsed / beat;
    const correction = drift * (1 - exp(-3 * beats));
    dancePhase += beats + correction;
    drift -= correction;
  }
  if (live) {
    const s = engine.listening;
    if (s[0] && pulseSample !== s[2] && s[2] > 0) {
      const phaseAtPulse = dancePhase - (t - (s[2] - 1) / data.sr) / beat;
      drift = (round(phaseAtPulse) - phaseAtPulse) * 0.49;
      pulseSample = s[2];
    }
  }
  lastDance = t;
  return dancePhase;
}
let releaseForm = null,
  baseBeat = 0,
  baseIndex = 0,
  lastForm = 0;
let override = null,
  cueOffset = 0,
  cueBeat = 0,
  lastCue = 0;
function setAmount(value) {
  override = value;
  if (milkOn && patch.conduct && !playing) milkStage?.clear();
  by('follow').setAttribute('aria-pressed', String(override === null));
  theatre?.clear();
  invalidate();
}
function nextSection() {
  const at = now();
  const event = engine.sections.find((e) => e.time > at + 0.01) ?? engine.sections[0];
  if (event) seekTo(event.time);
}
function triggerSwarm() {
  const track = patch.swarm.timeline;
  if (track?.reactions) return nextSection();
  if (track) {
    const c = track.cues[(lastCue + 1) % track.cues.length];
    // Keep the beat grid during playback. When paused, preview the cue
    // halfway through so adjacent starts never look like the same picture.
    const extra = still
      ? c.over * 0.999
      : playing
        ? Math.min(c.over * 0.75, cueBeat % 1)
        : c.over * 0.5;
    cueOffset = c.start + extra - cueBeat;
    theatre.clear();
    invalidate();
    return;
  }
  if (releaseForm) return;
  if (still) {
    baseIndex = (lastForm + 1) % patch.swarm.forms.length;
    lastForm = baseIndex;
  } else {
    by('burst').disabled = true;
    releaseForm = {
      index: lastForm,
      start: performance.now() / 1000,
      duration: beat * patch.swarm.scatter,
    };
  }
  invalidate();
}
function updateSwarm(beatIndex, signals) {
  const track = patch.swarm.timeline;
  if (track) {
    const next = still ? 0 : beatIndex;
    if (next < cueBeat - 1) cueOffset = 0;
    cueBeat = next;
    const t = Math.max(0, cueBeat + cueOffset);
    const layout = engine.swarm(t, 0, -1, still ? {} : signals);
    const cue = layout.cue;
    lastCue = cue.index;
    if (override !== null) {
      cue.abstract = override;
      for (const pass of [layout.replay?.memory,layout.replay?.present]) {
        if (pass) pass.cue.abstract = override;
      }
    }
    const percent = String(round(cue.abstract * 100));
    if (by('veil').value !== percent) by('veil').value = percent;
    if (by('percent').textContent !== percent + '%') by('percent').textContent = percent + '%';
    return layout;
  }
  if (releaseForm) {
    const f = (performance.now() / 1000 - releaseForm.start) / releaseForm.duration;
    if (f < 1 && !still) return engine.swarm(0, releaseForm.index, max(0, f));
    baseIndex = (releaseForm.index + 1) % patch.swarm.forms.length;
    baseBeat = beatIndex;
    releaseForm = null;
    by('burst').disabled = false;
  }
  if (beatIndex < baseBeat) baseBeat = 0;
  return engine.swarm(still ? 0 : beatIndex - baseBeat, baseIndex, still ? 0 : -1);
}
function trackLabel(section, index) {
  if (!patch.swarm.timeline?.reactions) return String(index + 1).padStart(2, '0');
  if (still) return 'Still';
  return section?.kind ?? (engine.sections.length ? 'Intro' : 'Steady');
}
function labelForm(layout) {
  if (layout.cue) {
    const { index, kind, member, count } = layout.cue;
    const name = (f) => f.model?.name ?? ['Robot', 'Butterfly', 'Prism'][f.actor];
    const blend =
      layout.weights && kind === 'morph'
        ? patch.swarm.forms
            .filter((f, i) => f !== layout.target && layout.weights[i] > 0)
            .map(name)
        : null;
    const label = blend
      ? (blend.length ? blend.join(' + ') + ' → ' : '') + name(layout.target)
      : kind === 'morph'
        ? layout.source === layout.target || name(layout.source) === name(layout.target)
          ? name(layout.target)
          : name(layout.source) + ' → ' + name(layout.target)
        : kind === 'reassemble'
          ? 'Gather · ' + name(layout.target)
          : member
            ? count + ' × ' + name(member)
            : name(layout.source);
    const section = layout.cue.section;
    const recall = layout.recall;
    const visit = recall?.evolution?.inputs.visits;
    const prefix = recall
      ? (visit ? 'From beat ' + recall.from + ' · Visit ' + visit : 'Recall ' + (recall.index+1)) +
        ' · ' + Math.round(recall.weight*100) + '%'
      : trackLabel(section, index);
    const text = prefix + ' / ' + label;
    by('formation').style.color = section ? sectionInk[section.kind] : '';
    if (by('formation').textContent !== text) by('formation').textContent = text;
    return;
  }
  by('formation').style.color = '';
  const form = layout.phase < 0.5 ? layout.source : layout.target;
  const shape = ['Skull', 'Mirrorball', 'Heart', 'Torus', 'Helix'][form.shape];
  const actors = ['robots', 'butterflies', 'prisms'][form.actor];
  lastForm = layout.phase < 0.5 ? layout.index : layout.next;
  const label = form.solo
    ? form.model
      ? form.model.name +
        ' · ' +
        form.model.parts +
        (form.model.parts === 1 ? ' part' : ' parts')
      : 'Solo · ' + ['Robot', 'Butterfly', 'Prism'][form.actor]
    : shape + ' · ' + form.count + ' ' + (form.model?.name ?? actors);
  if (by('formation').textContent !== label) by('formation').textContent = label;
}
function stageSignals(t, wall, motion, body, air) {
  let weight = 0,
    sum = 0;
  for (const ev of echoes) {
    const age = wall - ev.at;
    if (age < 0 || age > 1.3) continue;
    const e = ev.g * exp(-6 * age);
    weight += e;
    sum += e * (ev.pan ? 0.51 * ev.pan : 0.137 * (ev.k - 4));
  }
  return {
    time: t,
    bass: body,
    air,
    kick: min(1, motion[18] + 0.26 * body),
    manualAbstract: override,
    modulation,
    touch: min(1, weight),
    pan: weight ? sum / weight : 0,
  };
}
function drawDance(t, tick, wall, controls) {
  const beatIndex =
    patch.conduct || patch.motion ? engine.musicalBeat(t) : danceClock(t, tick);
  const layout = swarmOn ? updateSwarm(beatIndex, controls) : null;
  if (layout) labelForm(layout);
  const mode = theatre.render({
    layout,
    layer: milkOn ? patch : null,
    bass: controls.bass,
    time: t,
    beat: beatIndex,
    now: wall,
    running: playing && !fixedStage,
    kick: controls.kick,
    air: controls.air,
    touch: controls.touch,
    origin: controls.pan,
    offset: danceOffset,
    feedback: patch.feedback,
    cast: patch.cast,
    phrase: patch.phrase,
    still,
    ice: patch.paper === '#7adffc',
    brush: brushFrame(),
  });
  by('theatre').dataset.move = ['Lock', 'Wave', 'Stomp', 'Reach'][mode];
}
function positionPads() {
  shine.setTransform(dpr, 0, 0, dpr, 0, 0);
  shine.clearRect(0, 0, w, h);
  const compact = matchMedia('(max-width: 730px)').matches;
  const stride = min(57, (compact ? w - 8 : w - 380) / 9);
  for (let k = 0; k < 9; k++) {
    X[k] = CX + (k - 4) * stride;
    Y[k] = h - (compact ? 80 : 34);
  }
}
function project(enabled, fixed = false) {
  fixedStage = !!(enabled && fixed && canPinStage());
  by('stage').classList.toggle('fullHD', fixedStage);
  projecting = enabled;
  by('stage').classList.toggle('projecting', enabled);
  by('project').setAttribute('aria-pressed', String(enabled));
  if (enabled) {
    // A window-filling stage also works on hosts that forbid fullscreen.
    if (document.fullscreenEnabled)
      document.documentElement.requestFullscreen().catch(() => {});
  } else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  setup();
  invalidate();
}
function setupConcert() {
  const canvas = by('theatre');
  function init() {
    try {
      theatre = makeTheatre(canvas, engine, shaders, surfaces);
    } catch (e) {
      console.warn(e);
    }
  }
  init();
  by('veil').oninput = () => setAmount(+by('veil').value / 100);
  by('follow').onclick = () => setAmount(override === null ? +by('veil').value / 100 : null);
  by('swarm').onclick = () => chooseMode(false, true, true);
  by('dance').onclick = () => chooseMode(false, true);
  by('project').onclick = () => project(true);
  hookBrush(canvas);
  view.addEventListener('click', (e) => {
    if (projecting && !(e.target === canvas && dragged)) project(false);
  });
  document.addEventListener('fullscreenchange', () => {
    if (projecting && !document.fullscreenElement) project(false);
  });
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    theatre = null;
    if (!danceOn) return;
    if (milkOn) {
      chooseMode(false, false, false, true);
      return;
    }
    chooseMode(!!render3D);
    announce('Dance paused. Audio and pads are still available.');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    init();
    if (milkOn && patch.milkLayer && theatre) chooseMode(false, false, false, true);
  });
}

// A temporary lens bends the entire frame under a finger or mouse. Keep
// its decay independent of playback, including before audio is unlocked.
const brush = new Float32Array(4);
let pointer = null,
  dragged = false,
  lastStroke = 0;
function resetBrush() {
  pointer = null;
  brush.fill(0);
}
function brushFrame() {
  if (still) resetBrush();
  const t = performance.now() / 1000;
  const dt = max(0, t - lastStroke);
  lastStroke = t;
  brush[3] *= exp(-6 * dt);
  if (pointer === null) brush[2] *= exp(-7 * dt);
  if (brush[2] < 0.005) brush[2] = 0;
  return brush;
}
function hookBrush(canvas) {
  let x = 0,
    y = 0;
  function paint(e) {
    const bounds = canvas.getBoundingClientRect();
    const u = (e.clientX - bounds.left) / bounds.width - 0.5;
    if (brush[2]) brush[3] = max(-1, min(1, brush[3] + (u - brush[0]) * 6));
    brush[0] = u;
    brush[1] = 0.5 - (e.clientY - bounds.top) / bounds.height;
    brush[2] = 1;
    lastStroke = performance.now() / 1000;
    invalidate();
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    dragged = false;
    if (still) return;
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    x = e.clientX;
    y = e.clientY;
    paint(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    if (Math.hypot(x - e.clientX, y - e.clientY) > 5) dragged = true;
    paint(e);
  });
  function release(e) {
    if (e.pointerId !== pointer) return;
    pointer = null;
    lastStroke = performance.now() / 1000;
    invalidate();
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(name, release);
}
