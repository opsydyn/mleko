// The same nine slots can be played on the dance stage, around the
// sculpture or on the original membrane. Timing always comes from the audio transport.
let render3D = null,
  objectsOn = false,
  modelId = 0,
  bursting = false,
  burstStart = 0,
  burstSeconds = 1;
let lastDemoPulse = -1,
  objectY = 0,
  objectSize = 0,
  haloX = 0,
  haloY = 0,
  shine;
let milkStage,
  milkOn = false,
  milkFast = false,
  milkGraph = false;
function setMilkBackend(backend) {
  milkGraph = backend === 'graph';
  milkFast = backend !== 'wasm';
  configureMilk();
  invalidate();
}
let fixedStage = false,
  trial = null,
  trialReport = null,
  submittedTime = 0;
function startTrial() {
  if (!playing || still) return;
  trial?.cancel();
  showStats = true;
  by('stageStats').hidden = false;
  nextStats = 0;
  trialReport = null;
  trial = makeStageAudit([by(milkFast ? 'milkGPU' : 'milkStage'), by('theatre')]);
}
function saveTrial() {
  if (!trialReport) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(trialReport)], { type: 'application/json' })
  );
  link.download = 'Midway-1080p-' + trialReport.renderer + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
function pollTrial() {
  if (!trial) return;
  trialReport = trial.update(cadence.stats(), submittedTime, now(), period);
  if (trialReport) {
    trial = null;
    nextStats = 0;
  }
}
const cadence = makeStageCadence(pollTrial);
let showStats = false,
  deviceName = '',
  nextStats = 0;
function canPinStage() {
  const vm = patch.milkRuntime;
  return (
    milkOn &&
    danceOn &&
    swarmOn &&
    !!theatre &&
    !!patch.conduct &&
    !!vm?.comp &&
    !vm.warp &&
    (milkFast || !!(vm.comp?.wide && vm.comp.scalable))
  );
}
function resetCadence() {
  trial?.cancel();
  trial = null;
  trialReport = null;
  cadence.reset(fixedStage && deviceName === 'Software WebGL 2');
  nextStats = 0;
}
function stageDevice() {
  const gl = by('theatre').getContext('webgl2');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  if (!name) return 'WebGL 2 · device hidden';
  if (/SwiftShader|llvmpipe|softpipe|software rasterizer|WARP|Basic Render/i.test(name))
    return 'Software WebGL 2';
  return name;
}
function stageMeter(stamp) {
  if (!showStats || stamp < nextStats) return;
  if (trialReport) {
    by('stageStats').textContent =
      trialReport.pairedFps.toFixed(2) +
      ' fps · ' +
      (trialReport.passed ? '60 Hz checks passed' : '60 Hz unverified') +
      ' · ' +
      trialReport.missed +
      ' missed · ' +
      deviceName +
      ' · D save · T repeat · I hide';
    return;
  }
  const { rate, missed } = cadence.stats();
  by('stageStats').textContent =
    '1920 × 1080 · ' +
    (milkGraph ? 'Graph' : milkFast ? 'GPU' : 'Wasm') +
    ' + 3D · ' +
    (rate ? rate.toFixed(1) + ' fps' : 'Measuring…') +
    ' · ' +
    missed +
    ' missed · ' +
    deviceName +
    (trial ? ' · Test ' + Math.max(0, trial.remaining()) + ' s' : ' · T test') +
    ' · I hide';
  nextStats = stamp + 400;
}
function enterStage60() {
  if (fixedStage) return project(false);
  if (!canPinStage()) return;
  project(true, true);
  if (!playing) toggle();
}
function configureMilk() {
  const canPin = canPinStage();
  by('stage60').hidden = !canPin;
  if (!canPin) fixedStage = false;
  by('stage').classList.toggle('fullHD', fixedStage);
  by('stageStats').hidden = !fixedStage || !showStats;
  if (fixedStage) deviceName = stageDevice();
  resetCadence();
  const hasComposite = !!patch.milkRuntime?.comp;
  by('milkQuality').hidden = !milkOn || !hasComposite;
  const canGraph = hasComposite && !patch.milkRuntime.warp;
  by('milkGraph').hidden = !canGraph;
  by('milkQuality').setAttribute('aria-label', 'Milk renderer');
  if (!canGraph) milkGraph = false;
  if (!hasComposite) milkFast = false;
  by('milkNative').setAttribute('aria-pressed', String(!milkFast));
  by('milkFast').setAttribute('aria-pressed', String(milkFast && !milkGraph));
  by('milkGraph').setAttribute('aria-pressed', String(milkGraph));
  by('milkStage').hidden = !milkOn || milkFast;
  by('milkGPU').hidden = !milkOn || !milkFast;
  if (!milkOn) return milkStage?.release();
  milkStage ??= makeMilkStage(by('milkStage'), by('milkGPU'), (reason) => {
    milkGraph = false;
    by('milkFast').setAttribute('aria-pressed', 'true');
    by('milkGraph').setAttribute('aria-pressed', 'false');
    announce('Using Blood feedback and the GPU composite for ' + reason + '.');
  });
  try {
    milkStage.setup(patch, milkFast, false, fixedStage, milkGraph);
  } catch (e) {
    if (!milkFast) throw e;
    console.warn(e);
    milkGraph = false;
    milkFast = false;
    configureMilk();
    announce('GPU unavailable. Running the composite in Blood / Wasm.');
  }
}
function drawMilk(t, signals) {
  milkStage.draw(t, phrase, period, still, milkFast, playing && !still, signals);
}
const modelNames = ['skull', 'disco ball', 'heart'];
function setAction() {
  const followsTrack = (milkOn && patch.conduct) || (swarmOn && patch.swarm?.timeline?.reactions);
  if (followsTrack) by('burst').disabled = !engine.sections.length;
  by('action').textContent = followsTrack
    ? engine.sections.length
      ? 'Next section'
      : 'Steady'
    : swarmOn
      ? patch.swarm?.timeline
        ? 'Next cue'
        : still
          ? 'Next form'
          : 'Scatter'
      : danceOn
        ? 'Next move'
        : (still ? 'Change ' : 'Shatter ') + modelNames[modelId];
  by('burst').title = by('hitObject').title = by('action').textContent + ' (B)';
  by('hitObject').setAttribute('aria-label', by('action').textContent + ' (B)');
  by('model').dataset.object = modelNames[modelId];
}
function resetSculpture() {
  resetDance();
  danceOffset = 0;
  modelId = patch.object;
  bursting = false;
  lastDemoPulse = -1;
  if (live) live.nextShatter = engine.listening[3] + patch.shatter;
  setAction();
}
function chooseMode(objects, dance = false, swarm = false, milk = false) {
  // Selecting Swarm still solos the foreground. A plain Milk.Preset next
  // to an existing choreography must never activate layering implicitly.
  const layer = milk && !!patch.milkRuntime && patch.milkLayer === true && !!patch.swarm;
  if (layer && theatre) dance = swarm = true;
  if (dance && !theatre) {
    announce('Dance needs WebGL 2. Grooves are still playable.');
    return;
  }
  if (objects && !render3D) {
    announce('3D objects need WebGL 2. Grooves are still playable.');
    return;
  }
  if (swarm) {
    try {
      theatre.prepare(patch.swarm.forms, patch.swarm.timeline);
    } catch (error) {
      console.warn(error);
      swarm = false;
      if (layer) dance = false;
      else announce('Swarm unavailable on this device. Dance is still playable.');
    }
  }
  milkOn = milk && !!patch.milkRuntime;
  if (layer && !swarm) announce('WebGL 2 unavailable. Playing the Milk layer on its own.');
  by('milkMode').hidden = !patch.milkRuntime;
  by('milkMode').textContent = patch.milkLayer && theatre && (!milkOn || swarm) ? 'Milk +' : 'Milk';
  by('milkMode').title = patch.milkLayer && theatre ? 'Milk with entities' : 'Milk';
  by('milkMode').setAttribute('aria-pressed', String(milkOn));
  by('stage').classList.toggle('milkPlayer', milkOn);
  objectsOn = objects;
  swarmOn = swarm;
  by('formation').hidden = !swarm;
  by('abstraction').hidden = !(swarm && patch.swarm.timeline);
  by('swarm').hidden = !patch.swarm;
  by('swarm').setAttribute('aria-pressed', String(swarm && !milkOn));
  by('stage').classList.toggle('composing', swarm);
  danceOn = dance;
  updateHelp();
  resetDance();
  by('stage').classList.toggle('dancing', dance || milkOn);
  by('dance').setAttribute('aria-pressed', String(dance && !swarm));
  by('theatre').hidden = !dance;
  by('burst').hidden = !dance && !objects && !(milkOn && patch.conduct);
  by('shine').hidden = !milkOn && !dance && !objects;
  setAction();
  by('objects').setAttribute('aria-pressed', String(objects));
  by('grooves').setAttribute('aria-pressed', String(!milkOn && !objects && !dance));
  for (const id of ['model', 'hitObject']) by(id).hidden = !objects;
  bursting = false;
  lastDemoPulse = -1;
  setup();
  invalidate();
}
function setupStage() {
  shine = by('shine').getContext('2d');
  try {
    render3D = makeSculpture(by('model'), surfaces);
  } catch (e) {
    console.warn(e);
  }
  setupConcert();
  by('stage60').onclick = (event) => {
    event.stopPropagation();
    enterStage60();
  };
  by('milkMode').onclick = () => chooseMode(false, false, false, true);
  by('milkNative').onclick = () => setMilkBackend('wasm');
  by('milkFast').onclick = () => setMilkBackend('gpu');
  by('milkGraph').onclick = () => setMilkBackend('graph');
  by('milkGPU').addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (milkOn && milkFast) {
      by('milkNative').click();
      announce('GPU paused. Running in Blood / Wasm.');
    }
  });
  by('objects').onclick = () => chooseMode(true);
  by('grooves').onclick = () => chooseMode(false);
  by('hitObject').onclick = by('burst').onclick = () => shatter(true);
  by('model').addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    render3D = null;
    if (!objectsOn) return;
    chooseMode(false);
    announce('Graphics paused. You can keep playing the grooves.');
  });
  by('model').addEventListener('webglcontextrestored', () => {
    render3D = makeSculpture(by('model'), surfaces);
  });
}
function sizeStage() {
  by('shine').width = plate.width;
  by('shine').height = plate.height;
  configureMilk();
  if (danceOn) {
    const canvas = by('theatre');
    try {
      if (fixedStage) theatre.resize(1920, 1080, true);
      else theatre.resize(canvas.clientWidth * dpr, canvas.clientHeight * dpr);
    } catch (error) {
      console.warn(error);
      theatre = null;
      if (milkOn) chooseMode(false, false, false, true);
      else {
        chooseMode(!!render3D);
        announce('Unable to allocate the dance stage. Audio and pads are still available.');
      }
    }
    return;
  }
  if (!objectsOn) return;
  by('model').width = plate.width;
  by('model').height = plate.height;
  const compact = w < 610;
  objectY = h * (compact ? 0.55 : 0.485);
  objectSize = min(w * (compact ? 0.275 : 0.181), h * (compact ? 0.225 : 0.287));
  haloX = min(w * 0.4, max(objectSize * 1.82, w * 0.315));
  haloY = min(h * (compact ? 0.283 : 0.362), max(objectSize * 1.22, w * 0.135));
  Object.assign(by('hitObject').style, {
    left: CX + 'px',
    top: objectY + 'px',
    width: 1.55 * objectSize + 'px',
    height: 1.78 * objectSize + 'px',
  });
}
function shatter(manual) {
  if (manual && milkOn && patch.conduct) {
    nextSection();
    return;
  }
  if (swarmOn && manual) {
    triggerSwarm();
    return;
  }
  if (danceOn && manual) {
    danceOffset++;
    invalidate();
    return;
  }
  if (!objectsOn || bursting) return;
  if (still) {
    if (manual) {
      modelId = (modelId + 1) % 3;
      setAction();
      invalidate();
    }
    return;
  }
  bursting = true;
  burstStart = performance.now() / 1000;
  burstSeconds = min(1.48, max(0.87, beat * 2.35));
  if (manual && live) live.nextShatter = engine.listening[3] + patch.shatter;
  invalidate();
}
function star(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + 0.06 * r, y - 0.07 * r, x + r * 0.85, y);
  g.quadraticCurveTo(x + 0.05 * r, y + 0.045 * r, x, y + r);
  g.quadraticCurveTo(x - 0.05 * r, y + 0.045 * r, x - r * 0.85, y);
  g.quadraticCurveTo(x - 0.06 * r, y - 0.07 * r, x, y - r);
  g.fill();
}
function drawScene(t, tick, wall, motion, clock, body, air) {
  const pulseIndex = floor(tick);
  if (
    !live &&
    playing &&
    !still &&
    lastDemoPulse >= 0 &&
    pulseIndex !== lastDemoPulse &&
    patch.shatter &&
    pulseIndex % patch.shatter === 0
  )
    shatter(false);
  lastDemoPulse = pulseIndex;
  let phase = bursting ? (performance.now() / 1000 - burstStart) / burstSeconds : 0;
  if (phase >= 1 || (still && bursting)) {
    bursting = false;
    modelId = (modelId + 1) % 3;
    setAction();
    phase = 0;
  }
  const a = still ? 0 : t;
  const pulse = still ? 0 : max(motion[18], live ? 0 : 0.46 * exp(-7.3 * (tick % 1)));
  const flash = still
    ? 0
    : min(
        1,
        echoes.reduce((s, e) => (wall >= e.at ? s + e.g * exp(-8 * (wall - e.at)) : s), 0)
      );
  const beam = Math.sin(phase * Math.PI);
  const c = patch.accent,
    r = objectSize,
    cy = objectY;
  const glow = ctx.createRadialGradient(CX, cy, r * 0.08, CX, cy, max(haloX, haloY) * 1.24);
  glow.addColorStop(0, tint(c, 0.22 + 0.1 * pulse));
  glow.addColorStop(0.4, tint(c, 0.08 + 0.08 * flash + 0.045 * beam));
  glow.addColorStop(1, tint(c, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  // Pairs of dim index rings orbit the sculpture, sweeping on transients.
  ctx.save();
  ctx.translate(CX, cy);
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.setLineDash(k === 1 ? [1, 6] : []);
    ctx.ellipse(
      0,
      0,
      haloX * (0.93 + k * 0.065),
      haloY * (0.89 + k * 0.11),
      (0.07 + 0.07 * sin(a * 0.5)) * (k - 1),
      0,
      tau
    );
    ctx.strokeStyle = tint(patch.paper, k === 1 ? 0.36 : 0.105 + 0.09 * pulse);
    ctx.lineWidth = k === 1 ? 1.6 : 0.8;
    ctx.stroke();
  }
  ctx.restore();
  // Shallow tilted vinyl below the object uses the original Blood mesh.
  const xy = engine.mesh(N);
  const width = haloX * 1.16;
  ctx.save();
  ctx.translate(CX, cy + r * 0.37);
  ctx.rotate(-0.083);
  for (let j = 0; j <= M; j += 2) {
    const q = j / M;
    ctx.beginPath();
    for (let i = 0; i <= N; i += 2) {
      const o = (j * (N + 1) + i) * 2;
      ctx.lineTo(xy[o] * width, xy[o + 1] * haloY * 0.87);
    }
    ctx.lineWidth = j % 12 === 0 ? 1.08 : 0.76;
    ctx.strokeStyle = tint(
      j % 12 === 0 ? c : patch.paper,
      (0.1 + 0.12 * sin(15 * q - 0.8 * a) ** 2 + 0.22 * flash) * (1 - 0.25 * q) + 0.045 * pulse
    );
    ctx.stroke();
  }
  ctx.restore();
  // The positions of the pads stay independent of the debris.
  for (let i = 0; i < 9; i++) {
    const angle = ((4 - i) * tau) / 9 + Math.PI * 0.5;
    const reach = 1 + (still ? 0 : 0.012 * sin(i * 7 + a) + 0.02 * motion[i]);
    X[i] = CX + haloX * cos(angle) * reach;
    Y[i] = cy + haloY * sin(angle) * reach;
  }
  shine.setTransform(dpr, 0, 0, dpr, 0, 0);
  shine.clearRect(0, 0, w, h);
  const drift = still ? 0 : sin(a * 1.5) * r * 0.019;
  render3D(modelId, (modelId + 1) % 3, phase, a, CX, cy + drift, r, w, h, pulse, flash, c);
  // Fine dust catches the same side light as the hard surfaces.
  for (let i = 0; i < 176; i++) {
    const ang = i * 2.39996 + 0.027 * a * (1 + (i % 3));
    const dist = 0.66 + ((i * 79) % 99) / 127;
    const x = CX + cos(ang) * dist * haloX * (1 + beam * 0.21);
    const y = cy + sin(ang) * dist * haloY * (1 + beam * 0.4);
    const light = (0.5 + 0.5 * sin(i * 341 + a * 1.16)) ** 3;
    ctx.fillStyle = tint(i % 3 === 0 ? c : patch.paper, 0.08 + light * (0.48 + air * 0.32));
    ctx.fillRect(x, y, 1.3, 1.3);
    if (i % 17 === 0) star(ctx, x, y, 2.4 + 5 * light + 5 * beam, tint(patch.paper, light * 0.74));
  }
  if (modelId === 1 && !bursting) {
    for (let k = 0; k < 9; k++) {
      const u = a * 0.48 + k * 2.39;
      if (cos(u) < 0.1) continue;
      const v = 0.65 * sin(17 * k + 0.3);
      const x = CX + r * sin(u) * Math.sqrt(0.9 - v * v),
        y = cy + r * v + drift;
      const sharp = (0.5 + 0.5 * cos(k * 8 + a * 5.7)) ** 7;
      const size = r * (0.045 + 0.15 * sharp + 0.034 * pulse);
      const g = shine.createRadialGradient(x, y, 0, x, y, size * 1.8);
      g.addColorStop(0, tint('#deffff', 0.35 + 0.49 * sharp));
      g.addColorStop(1, '#a4d8ff00');
      shine.fillStyle = g;
      shine.fillRect(x - 2 * size, y - 2 * size, 4 * size, 4 * size);
      star(shine, x, y, size * 1.4, '#ffffff');
    }
  }
  if (beam > 0.01) {
    for (let j = 0; j < 68; j++) {
      const angle = j * 2.39996;
      const how = r * (0.34 + beam * (1.15 + (j % 19) * 0.123));
      const x = CX + cos(angle) * how,
        y = cy + sin(angle) * how * 0.69;
      pen(
        x,
        y,
        x + cos(angle) * r * 0.22 * beam,
        y + sin(angle) * r * 0.16 * beam,
        tint(j % 3 ? c : patch.paper, 0.72 * beam),
        1.25
      );
    }
  }
}
