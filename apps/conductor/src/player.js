const by = (id) => document.getElementById(id);
const view = by('view'),
  plate = by('groove'),
  baseCtx = plate.getContext('2d', { alpha: false }),
  strip = by('strip'),
  line = strip.getContext('2d');
let ctx = baseCtx;
const tau = Math.PI * 2,
  { sin, cos, exp, min, max, floor, round } = Math;
let period = data.frames / data.sr,
  beat = 60 / data.bpm;
const names = ['F3', 'G3', 'A♭3', 'C4', 'E♭4', 'F4', 'G4', 'A♭4', 'C5'];
const pattern = [
  [3, 0],
  [4.75, 4],
  [7, 2],
  [9.25, 0],
  [11.5, 8],
  [13, 7],
  [14.5, 4],
  [15.25, 3],
  [18, 1],
  [18.75, 2],
  [21.5, 0],
  [22.75, 3],
  [25, 4],
  [27.5, 5],
  [29, 7],
  [30.25, 8],
  [31, 4],
  [34.5, 0],
  [37, 3],
  [39.25, 7],
  [41, 5],
  [42.75, 8],
  [45.5, 4],
  [48.5, 2],
  [50.75, 4],
  [53.5, 3],
  [54.25, 4],
  [56, 7],
  [57, 8],
  [59, 6],
  [60.25, 5],
  [61, 4],
];
const many = [...document.querySelectorAll('.meter i')];
const pins = [];
const sampleAt = (t) => min((live ? phrase.length : data.frames) - 1, max(0, round(t * data.sr)));
const engine = window.parent.mleko.engine;
const surfaces = decode(models);
let scoreText = window.parent.mleko.source;
let patch = engine.current;
const tint = (color, opacity) =>
  color +
  round(max(0, min(1, opacity)) * 255)
    .toString(16)
    .padStart(2, '0');
const textWhen = (t) => floor(t / 60) + ':' + String(floor(t) % 60).padStart(2, '0');
let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let stageActive = true,
  playing = false,
  held = 0,
  origin = 0,
  actx = null,
  transport = null,
  phrase = null,
  grains = null,
  master = null;
let echoes = [],
  hot = -1,
  speaking = [],
  demo = false,
  busy = false,
  frameId = null,
  redraw = true;
let w, h, dpr, CX, CY, R, tilt, aspect, N, M;
const X = new Float32Array(9),
  Y = new Float32Array(9);
const now = () => (playing ? max(held, actx.currentTime - origin) % period : held);
function setup() {
  if (!stageActive) return;
  dpr = min(devicePixelRatio || 1, 2);
  w = view.clientWidth;
  h = view.clientHeight;
  plate.width = round(w * dpr);
  plate.height = round(h * dpr);
  strip.width = round(strip.clientWidth * dpr);
  strip.height = round(strip.clientHeight * dpr);
  updateMarkers();
  CX = w * 0.5;
  CY = h * 0.52;
  aspect = min(0.715, max(0.41, 0.34 + 0.21 * (1.9 - w / h)));
  R = min(w * (w < 650 ? 0.47 : 0.417), (h * (w < 650 ? 0.395 : 0.405)) / (aspect + 0.19));
  tilt = w < 650 ? -0.14 : -0.125;
  N = 2 * round(min(320, max(135, R * 0.59)));
  M = patch.rows;
  sizeStage();
  redraw = true;
}
function circle(x, y, r, fill, stroke, weight = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = weight;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
function pen(x, y, u, v, col, size = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(u, v);
  ctx.lineWidth = size;
  ctx.strokeStyle = col;
  ctx.stroke();
}
function draw(t, wall) {
  if (live) listenTo(t);
  const pos = t / period,
    tick = t / beat;
  const clock = still ? 0 : tau * (live ? t / 24 : pos);
  const f = min(data.air.length - 3, floor(t * 120));
  const avg = (a) =>
    ((a[f - 1] ?? a[0]) * 0.25) / 255 + ((a[f] + a[f + 1] + a[f + 2]) * 0.25) / 255;
  const high = still ? 0 : live ? engine.listening[7] : avg(data.air),
    body = still ? 0.5 : live ? engine.listening[6] : avg(data.body);
  modulation = sampleSignals(t, wall);
  const motion = engine.frame(sampleAt(t));
  if (still) motion.fill(0, 9, 19);
  motion[20] = clock;
  motion[21] = aspect;
  motion[22] = high;
  motion[23] = body;
  let tap = null;
  for (const ev of echoes) {
    const age = wall - ev.at;
    if (age < 0 || age > 1.3) continue;
    const k = ev.k;
    if (!tap || tap.at < ev.at) tap = ev;
    if (!still) motion[9 + k] += ev.g * exp(-age * 3.1) * cos(age * 11) * 0.19;
  }
  ctx = baseCtx;
  if (!milkOn && !swarmOn) by('membrane').hidden = true;
  const cleanStage = (danceOn || milkOn) && projecting;
  if (!cleanStage) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = patch.ground;
    ctx.fillRect(0, 0, w, h);
  }
  if (milkOn || danceOn) {
    // Both stages see the same transport position, pad echoes and audio
    // snapshot, even on a seek. Only the top canvas draws the pad row.
    const signals = danceOn || patch.conduct ? stageSignals(t, wall, motion, body, high) : null;
    if (fixedStage && playing && !still) {
      // The completed background and its matching actor pose enter the same
      // browser paint. No actors from a later score time can overtake it.
      const job = milkStage.pair(t, phrase, period, milkFast, signals);
      const snapshot = modulation;
      const frameData = snapshot ? motion.slice() : null;
      cadence.submit(job, () => {
        if (snapshot) drawLinked(t, frameData, snapshot);
        drawDance(t, tick, wall, signals);
        submittedTime = t;
      });
    } else {
      if (milkOn) drawMilk(t, signals);
      if (danceOn) drawDance(t, tick, wall, signals);
      drawLinked(t, motion, modulation);
    }
    if (!projecting) positionPads();
  } else if (objectsOn) drawScene(t, tick, wall, motion, clock, body, high);
  else {
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(tilt);
    // Blood computes the projected membrane. Canvas only strokes the two halves.
    const xy = engine.mesh(N, modulation);
    const angleN = N / 2,
      widthR = R * 0.0022;
    function ridge(j, front) {
      const q = j / M;
      const start = 2 * (j * (N + 1) + (front ? 0 : angleN));
      ctx.beginPath();
      ctx.moveTo(xy[start] * R, xy[start + 1] * R);
      for (let i = start + 2; i <= start + N; i += 2) ctx.lineTo(xy[i] * R, xy[i + 1] * R);
      const shade =
        0.53 +
        0.22 * sin(q * 21 - 1 + clock) +
        0.11 * sin(q * 39 + 2) +
        0.09 * cos(q * 96) +
        0.08 * cos(4 * q - 3);
      ctx.lineWidth = max(0.62, widthR * (j % 12 === 0 ? 1.38 : 0.88));
      ctx.strokeStyle = j === M ? patch.paper : tint(patch.paper, shade + 0.12);
      ctx.stroke();
    }
    ctx.lineJoin = 'round';
    for (let j = M; j >= 0; j--) ridge(j, false);
    for (let j = 0; j <= M; j++) ridge(j, true);
    // Fine indexing outside the record. One lit mark per beat in the phrase.
    ctx.save();
    ctx.scale(1, aspect);
    for (let j = 0; j < 256; j++) {
      const a = (tau * j) / 256;
      const main = j % 16 === 0;
      const lit = floor(tick) * 4 === j;
      const r = R * (lit ? 1.095 : main ? 1.072 : j % 4 ? 1.045 : 1.054);
      pen(
        R * 1.038 * cos(a),
        R * 1.038 * sin(a),
        r * cos(a),
        r * sin(a),
        lit ? patch.accent : main ? '#a79378' : '#635447',
        lit ? 3 : main ? 1.35 : 1
      );
    }
    circle(0, 0, R * 0.228, '#0e0b08', '#b59975', 1.0);
    circle(0, 0, R * 0.208, patch.accent);
    circle(0, 0, R * 0.188, null, '#992c00', 0.9);
    circle(0, 0, R * 0.083, null, '#a93400', 1);
    circle(0, 0, R * 0.041, '#0c0907', '#ffb26c', 1);
    circle(0, 0, R * 0.015, '#faedda');
    ctx.rotate(clock * 4);
    for (let j = 0; j < 5; j++) {
      let a = (tau * j) / 5 - 0.22;
      ctx.beginPath();
      ctx.arc(0, 0, R * (0.118 + 0.009 * j), a, a + 0.9);
      ctx.strokeStyle = '#3d1606';
      ctx.lineWidth = R * 0.009;
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
    // The pins and grooves are projected together by Blood.
    const positions = engine.pins;
    for (let k = 0; k < 9; k++) {
      const u = R * positions[k * 2],
        v = R * positions[k * 2 + 1];
      const px = CX + cos(tilt) * u - sin(tilt) * v,
        py = CY + sin(tilt) * u + cos(tilt) * v;
      X[k] = px;
      Y[k] = py;
    }
  }
  updatePearls(modulation, t);
  if (!cleanStage) drawPads(motion, wall);
  if (cleanStage && fixedStage && playing) return;
  const last =
    hot >= 0 ? hot : tap && wall - tap.at < 0.33 ? tap.k : live ? engine.listening[5] : motion[19];
  by('voice').textContent =
    hot >= 0
      ? 'Key ' + (last + 1)
      : tap && wall - tap.at < 0.33
        ? tap.pan < 0
          ? 'Dub L'
          : tap.pan > 0
            ? 'Dub R'
            : 'Pluck'
        : live
          ? holding
            ? 'Held'
            : 'Live'
          : 'Arc';
  by('pitch').textContent = sampleReady(last) ? padName(last) : 'Listening';
  // The display follows the applied score or the audition. Keep the
  // original Ice excerpt numbering and sampler counter for other scores.
  const grid = window.parent.mleko.styleGrid;
  const meter = grid?.adaptive ? grid.beats : 4;
  if (many.length !== meter) {
    const strip = many[0].parentNode;
    while (many.length > meter) many.pop().remove();
    while (many.length < meter) many.push(strip.appendChild(document.createElement('i')));
  }
  let steps, label;
  if (grid?.adaptive) {
    steps = floor(grid.beatAt(t) + 1e-8);
    label = steps < 0 ? 'PRE-ROLL' : 'BAR ' + String(1 + floor(steps / meter)).padStart(3, '0');
  } else {
    steps = live ? engine.listening[3] - 1 : floor(tick);
    label = live
      ? min(9, engine.listening[4]) + ' / 9 CUTS'
      : 'BAR ' + String(89 + floor(tick / 4)).padStart(3, '0');
  }
  if (by('bar').textContent !== label) by('bar').textContent = label;
  many.forEach((v, i) => v.classList.toggle('lit', steps >= 0 && i === steps % meter));
  by('elapsed').textContent = textWhen(t);
  by('seek').value = round(pos * 1000);
  ctx = baseCtx;
  if (!projecting) drawStrip(pos);
}
function drawPads(motion, wall) {
  // Keep the playable layer above flying fragments, including on small screens.
  if (objectsOn || danceOn || milkOn) ctx = shine;
  for (let k = 0; k < 9; k++) {
    const px = X[k],
      py = Y[k];
    const filled = pearlMode() || sampleReady(k);
    const heat = pearlMode() ? pearlHeat(k) : motion[k];
    const radius =
      (danceOn || milkOn ? min(13, w / 27) : min(13, max(8, R * 0.02))) + (still ? 0 : heat * 4);
    const button = pins[k];
    button.style.left = px + 'px';
    button.style.top = py + 'px';
    if (!filled) {
      circle(px, py, radius + 1, patch.ground, tint(patch.paper, 0.48), 1.25);
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = tint(patch.paper, 0.64);
      ctx.fillText(k + 1, px, py);
      continue;
    }
    if (!still && heat > 0.08) {
      circle(px, py, radius + (1 - heat) * 31, null, tint(patch.accent, heat), 2.4);
    }
    circle(px, py, radius + 2.5, '#160d08', null);
    circle(
      px,
      py,
      radius,
      heat > 0.5 ? patch.paper : patch.accent,
      heat > 0.62 ? '#ffe9c9' : patch.accent,
      1.2
    );
    if (hot === k || still || live || objectsOn || danceOn || milkOn) {
      ctx.fillStyle = '#090807';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 11px monospace';
      ctx.fillText(k + 1, px, py + 0.5);
    }
  }
  for (const ev of echoes) {
    const age = wall - ev.at;
    if (age < 0 || age > 0.96) continue;
    const move = 1 - exp(-age * 3.1),
      op = ev.g * (1 - age / 0.96);
    const p = X[ev.k],
      r = Y[ev.k];
    const tx = ev.pan < 0 ? CX - R * 0.89 : CX + R * 0.89;
    const shift = ev.pan === 0 ? 0 : ev.pan < 0 ? min(0, tx - p) : max(0, tx - p);
    const x = p + shift * move,
      y = r + (still ? 0 : (CY - r) * 0.4 * move - R * sin(move * Math.PI) * 0.11);
    if (still) {
      circle(p, r, 15, null, patch.accent, 3);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = op;
    if (ev.pan !== 0) {
      ctx.beginPath();
      ctx.moveTo(p, r);
      ctx.quadraticCurveTo(p + (x - p) / 2, r + (y - r) / 2 - R * 0.09 * move * move, x, y);
      ctx.strokeStyle = patch.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(1, 0.74);
    for (let j = 0; j < 4; j++)
      circle(
        0,
        0,
        (1 - j * 0.16) * (16 + R * 0.34 * move),
        null,
        j ? patch.accent : '#ffe6c3',
        j ? 1.5 : 2.6
      );
    ctx.restore();
    circle(x, y, 5 + 7 * op, patch.accent, '#ffdbb0', 1.25);
  }
}
const sectionInk = { buildup: '#ffd169', drop: '#ff754b', breakdown: '#7adffc' };
function updateMarkers() {
  const markers = by('markers');
  markers.replaceChildren();
  markers.hidden = !engine.sections.length;
  by('drop').hidden = !!live || !!patch.swarm?.timeline?.reactions;
  // Put labels on sparse maps. The fine ticks and Next section work even
  // when a long set contains more changes than can be labelled legibly.
  let right = -Infinity;
  const width = strip.clientWidth;
  for (const change of engine.sections) {
    const x = change.time / period;
    const size = change.kind.length * 6 + 14;
    const left = max(0, min(width - size, x * width - size / 2));
    if (left < right + 6 || width < size) continue;
    right = left + size;
    const button = document.createElement('button');
    button.textContent = change.kind;
    button.style.left = left + 'px';
    button.style.color = sectionInk[change.kind];
    button.title = 'Jump to ' + change.kind + ' at ' + textWhen(change.time);
    button.setAttribute('aria-label', button.title);
    button.onclick = () => seekTo(change.time);
    markers.append(button);
  }
}
function drawStrip(pos) {
  const sw = strip.width,
    sh = strip.height;
  line.clearRect(0, 0, sw, sh);
  const count = floor(sw / dpr / 3.5);
  for (let i = 0; i < count; i++) {
    const wave = live ? live.wave : data.wave;
    const val = wave[floor((wave.length * i) / count)];
    line.fillStyle = i / count <= pos ? patch.accent : '#b0a18d';
    const bh = 2 + (sh - 5) * val;
    line.fillRect(round((i / count) * sw), round((sh - bh) / 2), max(1.3, 1.8 * dpr), bh);
  }
  for (const change of engine.sections) {
    line.fillStyle = sectionInk[change.kind];
    line.fillRect(round((change.time / period) * sw), 0, 2 * dpr, sh);
  }
  drawPearlMarkers(sw, sh);
  line.fillStyle = patch.accent;
  line.fillRect(pos * (sw - 2 * dpr), 0, 2 * dpr, sh);
}
function updateButtons() {
  by('play').setAttribute('aria-pressed', String(playing));
  by('play').setAttribute(
    'aria-label',
    (playing ? 'Pause ' : 'Play ') + (live ? live.name : 'Night Current')
  );
  by('motion').setAttribute('aria-pressed', String(still));
  by('take').setAttribute('aria-pressed', String(demo));
  by('auto').textContent = demo ? 'On' : 'Off';
}
function frame(stamp) {
  frameId = null;
  if (!stageActive) return;
  const at = actx?.currentTime || 0;
  echoes = echoes.filter((e) => at - e.at < 1.32);
  if (fixedStage && playing && !still) {
    if (cadence.advance(stamp)) draw(now(), at);
    else if (live) listenTo(now());
    pollTrial();
    stageMeter(stamp);
  } else if (redraw || playing || echoes.length || lastStrike) draw(now(), at);
  redraw = false;
  if (
    playing ||
    echoes.length ||
    lastStrike ||
    bursting ||
    releaseForm ||
    (danceOn && brush[2] > 0 && pointer === null)
  )
    invalidate();
}
function invalidate() {
  redraw = true;
  if (stageActive && frameId === null) frameId = requestAnimationFrame(frame);
}
function decode(s) {
  const str = atob(s),
    x = new Uint8Array(str.length);
  for (let i = 0; i < x.length; i++) x[i] = str.charCodeAt(i);
  return x;
}
let timer = 0,
  seqAt = 0;
function boot() {
  if (!actx) {
    actx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    master = actx.createGain();
    master.gain.value = 0.6;
    const stop = actx.createDynamicsCompressor();
    stop.threshold.value = -2;
    stop.knee.value = 1;
    stop.ratio.value = 15;
    stop.attack.value = 0.002;
    stop.release.value = 0.08;
    master.connect(stop).connect(actx.destination);
    const pcm = new Int16Array(decode(bank).buffer);
    grains = actx.createBuffer(1, pcm.length, 48000);
    const f = grains.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
  }
  return actx.resume();
}
function quiet(all = true) {
  if (all) lastStrike = null;
  for (const s of speaking)
    if (all || s.auto) {
      const t = actx.currentTime;
      s.amp.gain.cancelScheduledValues(t);
      s.amp.gain.setTargetAtTime(0, t, 0.006);
      s.node.stop(t + 0.028);
    }
  speaking = speaking.filter((s) => !all && !s.auto);
  echoes = echoes.filter((e) => !all && !e.auto);
}
function pluck(k, time, t, auto = false, pressure = 1) {
  const dub = +by('dub').value / 100;
  const actions = engine.pluck(k, sampleAt(t), dub);
  for (const { delay, pan, gain, energy, offset, size } of actions) {
    const when = time + delay;
    if (gain > 0 && size > 0) {
      const node = actx.createBufferSource(),
        amp = actx.createGain(),
        lr = actx.createStereoPanner();
      const length = size / data.sr;
      node.buffer = live ? phrase : grains;
      lr.pan.value = pan;
      const level = gain * pressure * (live ? 0.72 : 1.14);
      amp.gain.value = level;
      if (live) {
        // The extra pre-roll in Blood protects the transient during this ramp.
        amp.gain.setValueAtTime(0, when);
        amp.gain.linearRampToValueAtTime(level, when + min(0.002, length * 0.2));
      }
      amp.gain.setValueAtTime(level, when + length - min(live ? 0.015 : 0.008, length * 0.5));
      amp.gain.linearRampToValueAtTime(0, when + length);
      node.connect(amp).connect(lr).connect(master);
      node.start(when, offset / data.sr, length);
      const channel = { node, amp, auto };
      speaking.push(channel);
      node.onended = () => {
        node.disconnect();
        amp.disconnect();
        lr.disconnect();
        speaking = speaking.filter((v) => v !== channel);
      };
      if (speaking.length > 32) {
        const old = speaking.shift();
        old.amp.gain.cancelScheduledValues(actx.currentTime);
        old.amp.gain.setTargetAtTime(0, actx.currentTime, 0.005);
        old.node.stop(actx.currentTime + 0.017);
      }
    }
    if (energy > 0) echoes.push({ k, at: when, g: energy * pressure, pan, auto });
  }
  if (echoes.length > 96) echoes = echoes.slice(-96);
  invalidate();
}
var takes;
function perform(k, save = false, pressure = 1) {
  if (!stageActive) return;
  if (live && (save || by('export').getAttribute('aria-pressed') === 'true')) {
    saveCut(k);
    return;
  }
  if (pearlMode()) {
    takes?.capture(k, pressure);
    return playPearl(k, null, pressure);
  }
  if (!sampleReady(k)) {
    announce(
      holding ? 'Release the bank to collect more cuts.' : 'Play the track to fill this dot.',
      1500
    );
    return;
  }
  takes?.capture(k, pressure);
  const ticket = loadId;
  boot()
    .then(() => {
      if (ticket === loadId) pluck(k, actx.currentTime + 0.005, now(), false, pressure);
    })
    .catch(failed);
}
function cue() {
  if (!playing) return;
  if (live) {
    listenTo(now());
    return;
  }
  if (!demo) return;
  const start = actx.currentTime;
  const end = start + 0.2;
  if (seqAt > end) return;
  for (
    let laps = floor((start - origin) / period);
    laps <= floor((end - origin) / period);
    laps++
  ) {
    for (const [b, k] of pattern) {
      const t = b * beat,
        at = origin + laps * period + t;
      if (at >= seqAt && at >= start && at < end) pluck(k, at, t, true);
    }
  }
  seqAt = end;
}
function start(at) {
  stopTrack();
  origin = actx.currentTime + 0.024 - at;
  held = at;
  playing = true;
  seqAt = actx.currentTime;
  const s = actx.createBufferSource(),
    a = actx.createGain();
  s.buffer = phrase;
  s.loop = true;
  s.loopEnd = min(period, phrase.duration);
  s.connect(a).connect(master);
  s.start(actx.currentTime + 0.024, at);
  a.gain.setValueAtTime(0, actx.currentTime + 0.024);
  a.gain.linearRampToValueAtTime(1, actx.currentTime + 0.036);
  transport = { s, a };
  takes?.transportStart();
  cue();
  timer = setInterval(cue, live ? 20 : 55);
  updateButtons();
  invalidate();
}
function stopTrack() {
  takes?.stop();
  clearInterval(timer);
  quiet();
  if (transport) {
    transport.a.gain.setTargetAtTime(0, actx.currentTime, 0.004);
    transport.s.stop(actx.currentTime + 0.02);
    transport = null;
  }
}
function suspend() {
  if (!stageActive) return;
  stageActive = false;
  installSignals(null);
  // Invalidate any outstanding resume, decode, scan or editor import.
  ++loadId;
  ++imageTicket;
  ++milkFileTicket;
  busy = false;
  held = now();
  playing = false;
  stopTrack();
  hot = -1;
  resetBrush();
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  resetCadence();
  milkStage?.release();
  if (projecting) project(false);
  if (sheet.open) sheet.close();
  by('stage').inert = true;
  by('drag').hidden = true;
  announce('');
  updateButtons();
}
function failed() {
  announce('Could not start audio. Open the downloaded HTML in a current desktop browser.');
  by('voice').textContent = 'Audio unavailable';
}
async function toggle() {
  if (!stageActive) return;
  if (playing) {
    held = now();
    if (fixedStage) resetCadence();
    playing = false;
    stopTrack();
    updateButtons();
    invalidate();
    return;
  }
  if (busy) return;
  busy = true;
  const ticket = loadId;
  try {
    await boot();
    if (ticket !== loadId) return;
    if (!phrase) {
      const audio = await actx.decodeAudioData(decode(music).buffer);
      if (ticket !== loadId) return;
      const map = await engine.scan(audio, () => ticket === loadId);
      if (!map || ticket !== loadId) return;
      demoMap = map;
      engine.setStructure(map);
      phrase = demoPhrase = audio;
      showPearls(provider);
      updateMarkers();
      setAction();
    }
    start(held);
  } catch (e) {
    if (ticket === loadId) failed();
    console.warn(e);
  } finally {
    if (ticket === loadId) busy = false;
  }
}
for (let k = 0; k < names.length; k++) {
  const spot = document.createElement('button');
  spot.className = 'point';
  spot.innerHTML = '<span>' + (k + 1) + '</span>';
  spot.setAttribute('aria-label', 'Play ' + names[k] + ', key ' + (k + 1));
  spot.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType === 'mouse') {
      hot = k;
      invalidate();
    }
  });
  spot.addEventListener('pointerleave', () => {
    hot = -1;
    invalidate();
  });
  spot.addEventListener('pointerdown', (ev) => {
    if (ev.button === 0) {
      ev.preventDefault();
      perform(k, ev.shiftKey, ev.pointerType === 'pen' ? ev.pressure || 1 : 1);
    }
  });
  spot.addEventListener('click', (ev) => {
    if (ev.detail === 0) perform(k);
  });
  pins.push(spot);
  view.appendChild(spot);
}
by('play').onclick = toggle;
by('motion').onclick = () => {
  if (fixedStage) resetCadence();
  still = !still;
  theatre?.clear();
  updateHelp();
  setAction();
  updateButtons();
  invalidate();
};

by('take').onclick = () => {
  takes?.stop();
  demo = !demo;
  updateButtons();
  invalidate();
  if (!demo) {
    quiet(false);
    takes?.refresh();
    return;
  }
  takes?.refresh();
  if (!playing) toggle();
  else {
    seqAt = actx.currentTime;
    cue();
  }
};
by('dub').oninput = () =>
  (by('amount').textContent = Number(Number(by('dub').value).toFixed(2)) + '%');
by('seek').oninput = () => seekTo((+by('seek').value / 1000) * max(0, period - 1 / data.sr));
function seekTo(seconds) {
  takes?.stop();
  resetCadence();
  held = seconds;
  milkStage?.clear();
  resetDance();
  lastDemoPulse = -1;
  if (live) listenTo(held, true);
  if (!playing) quiet();
  if (playing) start(held);
  invalidate();
}
document.addEventListener('keydown', (ev) => {
  if (ev.target.closest?.('#takeStudio input,#takeStudio select')) return;
  if (!stageActive || by('sheet').open || ev.metaKey || ev.altKey || ev.ctrlKey || ev.repeat)
    return;
  if (live && ev.key === 'Escape') {
    by('export').setAttribute('aria-pressed', 'false');
    announce('');
  }
  if (live && ev.shiftKey && /^Digit[1-9]$/.test(ev.code)) {
    ev.preventDefault();
    saveCut(Number(ev.code.slice(-1)) - 1);
    return;
  }
  if (ev.code === 'KeyL' && canPinStage()) {
    ev.preventDefault();
    enterStage60();
    return;
  }
  if (fixedStage && (ev.code === 'KeyT' || ev.code === 'KeyD')) {
    ev.preventDefault();
    if (ev.code === 'KeyT') startTrial();
    else saveTrial();
    return;
  }
  if (ev.code === 'KeyI' && fixedStage) {
    ev.preventDefault();
    showStats = !showStats;
    by('stageStats').hidden = !showStats;
    nextStats = 0;
    stageMeter(performance.now());
    return;
  }
  if (ev.code === 'KeyV' || (projecting && ev.key === 'Escape')) {
    ev.preventDefault();
    project(!projecting);
    return;
  }
  if (ev.code === 'KeyB' && (objectsOn || danceOn || (milkOn && patch.conduct))) {
    ev.preventDefault();
    shatter(true);
    return;
  }
  if (ev.code === 'KeyF' && live) {
    ev.preventDefault();
    setHold(!holding);
    return;
  }
  if (/^[1-9]$/.test(ev.key)) {
    ev.preventDefault();
    perform(+ev.key - 1);
    return;
  }
  if (ev.code === 'Space' && (projecting || !ev.target.matches('button,input'))) {
    ev.preventDefault();
    toggle();
  }
});
await prepareDemo();
setupStage();
setupInput();
refreshInstrument();
setupPearls();
takes = createPortableTakes();
new ResizeObserver(() => {
  setup();
  invalidate();
}).observe(view);
