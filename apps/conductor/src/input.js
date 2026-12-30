// Web Audio owns the unmodified local PCM. Only small windows cross into
// Wasm, paced by the audio clock independently of the display frame rate.
let live = null,
  loadId = 0,
  noticeId = 0,
  holding = false,
  demoPhrase = null,
  demoMap = null;

async function prepareDemo() {
  // Decode once so the waveform and section jumps work before pressing Play.
  // Browsers without offline decoding can still start from the Play gesture.
  try {
    const context = new OfflineAudioContext(2, 1, data.sr);
    const audio = await context.decodeAudioData(decode(music).buffer);
    demoMap = await engine.scan(audio);
    engine.setStructure(demoMap);
    phrase = demoPhrase = audio;
  } catch {
    demoMap = null;
  }
}
function announce(text, timeout = 3300) {
  clearTimeout(noticeId);
  by('notice').textContent = text;
  by('notice').hidden = !text;
  if (timeout) noticeId = setTimeout(() => (by('notice').hidden = true), timeout);
}
function padName(k) {
  return live ? 'Cut ' + (k + 1) : names[k];
}
function sampleReady(k) {
  return !live || engine.slots[6 * k + 3] > 0;
}
function setHold(value) {
  holding = !!value && !!live && engine.listening[4] > 0;
  by('hold').setAttribute('aria-pressed', String(holding));
  by('hold').textContent = holding ? 'Release' : 'Hold cuts';
  invalidate();
}
function updateHelp() {
  if (milkOn) {
    by('help').textContent = live ? 'Tap a dot to replay a cut.' : 'Drop audio or press play.';
    return;
  }
  if (danceOn && !still) {
    by('help').innerHTML =
      (live ? 'Tap a dot to replay a cut.' : 'Drop audio or press play.') +
      '<br>Drag the stage to bend it.';
    return;
  }
  by('help').innerHTML = live
    ? 'Tap a dot to replay a cut.<br>Hold a set you like.'
    : 'Drop audio here or play<br>Night Current.';
}
function updateLabels() {
  const title = live ? live.name : 'Night Current';
  by('track').textContent = title;
  by('track').title = title;
  document.title = 'Mleko • ' + patch.title + ' — ' + title;
  by('duration').textContent = textWhen(round(period));
  by('seek').setAttribute('aria-label', 'Seek through ' + title);
  updateHelp();
  updateMarkers();
  by('restore').hidden = !live;
  by('hold').hidden = !live;
  by('export').hidden = !live;
  by('export').setAttribute('aria-pressed', 'false');
  by('takeName').textContent = live ? 'Auto reply' : 'Demo take';
  by('take').title = live
    ? 'Answer every other detected beat with a captured cut'
    : 'Hear an example performance over Night Current';
  by('view').setAttribute('aria-label', live ? 'Nine live cuts' : 'Nine playable notes');
  by('tempo').textContent = live ? 'Listening…' : '134 BPM  ·  F minor';
  by('hint').textContent = live ? 'Play cuts' : 'Play the dots';
  pins.forEach((pin, k) => {
    pin.setAttribute('aria-label', 'Play ' + padName(k) + ', key ' + (k + 1));
    pin.setAttribute('aria-disabled', String(!sampleReady(k)));
  });
  updateButtons();
}
// Only for the scrubber. Downsample at bounded cost even on a long file.
function overview(buffer) {
  const size = 1200,
    wave = new Float32Array(size);
  const x = buffer.getChannelData(0);
  const y = buffer.getChannelData(min(1, buffer.numberOfChannels - 1));
  for (let b = 0; b < size; b++) {
    const start = floor((b * x.length) / size),
      end = max(start + 1, floor(((b + 1) * x.length) / size));
    const stride = max(1, floor((end - start) / 100));
    let power = 0,
      count = 0;
    for (let i = start; i < end; i += stride) {
      power += x[i] * x[i] + y[i] * y[i];
      count++;
    }
    wave[b] = min(1, Math.sqrt(Math.sqrt(power / (2 * count))) * 1.6);
  }
  return wave;
}
function resetDetector(target, keep) {
  engine.beginInput(phrase.length, keep);
  live.cursor = max(0, target - 48000 * 5);
  live.displayed = -1;
  live.lastBeat = 0;
  live.lastTarget = target;
}
function listenTo(t, seek = false) {
  if (!live) return;
  const target = sampleAt(t);
  if (seek || target < live.lastTarget || target - live.cursor > 48000 * 6) {
    // When looping, carry the filled bank into the next pass. After a
    // seek, reconstruct up to five seconds of context from the new place.
    resetDetector(target, holding || (!seek && target < live.lastTarget));
    live.nextShatter = patch.shatter;
  }
  live.lastTarget = target;
  const available = target >= phrase.length - 480 ? phrase.length : target;
  while (live.cursor < phrase.length) {
    const len = min(480, phrase.length - live.cursor);
    if (live.cursor + len > available) break;
    const l = live.l,
      r = live.r;
    phrase.copyFromChannel(l, 0, live.cursor);
    if (phrase.numberOfChannels > 1) phrase.copyFromChannel(r, 1, live.cursor);
    const x = len === 480 ? l : l.subarray(0, len);
    const y = phrase.numberOfChannels === 1 ? x : len === 480 ? r : r.subarray(0, len);
    engine.analyse(x, y, live.cursor, holding);
    live.cursor += len;
  }
  const s = engine.listening;
  beat = 60 / (s[0] || 120);
  if (live.displayed !== s[4] || live.tempo !== s[0]) {
    live.displayed = s[4];
    live.tempo = s[0];
    by('tempo').textContent = s[0]
      ? '≈ ' + round(s[0]) + ' BPM'
      : s[4]
        ? 'Free time'
        : 'Listening…';

    by('hold').disabled = by('export').disabled = !s[4];
    pins.forEach((pin, k) => pin.setAttribute('aria-disabled', String(!sampleReady(k))));
  }
  if (seek || !playing || live.justLoaded) {
    live.nextShatter = s[3] + patch.shatter;
    live.justLoaded = false;
  }
  if (s[3] !== live.lastBeat) {
    live.lastBeat = s[3];
    // Answer the measured pulse, so refining the BPM does not move previously
    // scheduled plucks. The answer uses the opposite side of the current bank.
    if (!seek && playing && demo && s[4] && s[3] % 2 === 0) {
      const when = actx.currentTime + beat * 0.5 - (target - (s[2] - 1)) / data.sr;
      const key = (s[5] + 4) % min(9, s[4]);
      if (when > actx.currentTime + 0.004) pluck(key, when, t, true);
    }
    if (patch.shatter && s[3] >= live.nextShatter && s[0] > 0) {
      live.nextShatter = s[3] + patch.shatter;
      if (!still && playing) shatter(false);
    }
  }
}
function useAudio(buffer, name, map, autoplay = true) {
  const next = buffer
    ? {
        name,
        wave: overview(buffer),
        l: new Float32Array(480),
        r: new Float32Array(480),
        nextShatter: patch.shatter,
        justLoaded: true,
        tempo: 0,
        displayed: -1,
        cursor: 0,
        lastTarget: 0,
        lastBeat: 0,
      }
    : null;
  stopTrack();
  playing = false;
  held = 0;
  demo = false;
  live = next;
  phrase = buffer || demoPhrase;
  engine.setStructure(buffer ? map : demoMap);
  period = live ? buffer.duration : data.frames / data.sr;
  beat = live ? 0.5 : 60 / data.bpm;
  engine.beginInput(buffer?.length || 0);
  takes?.refresh();
  setHold(false);
  updateLabels();
  resetSculpture();
  if (live) listenTo(0);
  if (live && autoplay && actx?.state === 'running') start(0);
  else if (live) announce('Ready. Press Play to start listening.');
  invalidate();
}
async function loadAudio(file, autoplay = true) {
  if (!stageActive) return;
  if (!file) {
    ++loadId;
    busy = false;
    announce('');
    useAudio(null, 'Night Current');
    window.parent.mleko.recording('stage', null);
    return;
  }
  const id = ++loadId;
  busy = false;
  announce('Opening ' + file.name + '…', 0);
  try {
    // A drop may not count as a browser activation. Decode even while the
    // context is suspended so that Play can start it on the next gesture.
    boot().catch(() => {});
    let buffer = await actx.decodeAudioData(prepareAudio(await file.arrayBuffer()));
    if (id !== loadId) return;
    if (!buffer.length || buffer.sampleRate !== 48000) throw Error('No decoded frames');
    // Analyse, play and export the same mix. A 5.1 recording can carry
    // every transient on the centre channel while its front pair is silent.
    if (buffer.numberOfChannels > 2) {
      const stereo = new OfflineAudioContext(2, buffer.length, buffer.sampleRate);
      const source = stereo.createBufferSource();
      source.buffer = buffer;
      source.connect(stereo.destination);
      source.start();
      buffer = await stereo.startRendering();
      if (id !== loadId) return;
    }
    announce('Scanning for musical changes…', 0);
    const map = await engine.scan(buffer, (fraction) => {
      if (id !== loadId) return false;
      by('notice').textContent = 'Scanning for musical changes · ' + floor(fraction * 100) + '%';
      return true;
    });
    if (!map || id !== loadId) return;
    announce('');
    useAudio(buffer, file.name.replace(/\.[^.]*$/, '') || file.name, map, autoplay);
    window.parent.mleko.recording('stage', file);
    return true;
  } catch (error) {
    if (id === loadId)
      announce(
        'Could not decode this file. Try a WAV, MP3 or FLAC supported by your browser.',
        5500
      );
  }
}
function setupInput() {
  by('openAudio').onclick = () => by('audioFile').click();
  by('audioFile').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    loadAudio(file);
  };
  by('restore').onclick = () => loadAudio(null);
  by('hold').onclick = () => setHold(!holding);
  by('export').onclick = () => {
    const active = by('export').getAttribute('aria-pressed') !== 'true';
    by('export').setAttribute('aria-pressed', String(active));
    announce(
      active ? 'Select a filled dot to save its WAV. Press Escape to cancel.' : '',
      active ? 4400 : 0
    );
  };
  document.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    by('drag').hidden = false;
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) by('drag').hidden = true;
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    by('drag').hidden = true;
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (/\.(milk|mleko)$/i.test(file.name)) {
      if (!sheet.open) sheet.showModal();
      openScoreFile(file);
      return;
    }
    if (by('sheet').open) by('sheet').close();
    loadAudio(file);
  });
}

// Export one dry cut at the very same offset and duration used for a pluck.
// The sample stays on the device. Match the small playback edge ramps.
function saveCut(k) {
  if (!live || !sampleReady(k)) {
    announce('That dot has not captured a sound yet.');
    return;
  }
  announce('');
  by('export').setAttribute('aria-pressed', 'false');
  const [cut] = engine.pluck(k, sampleAt(now()), 0);
  if (!cut) return;
  const n = cut.size,
    channels = min(2, phrase.numberOfChannels),
    stride = channels * 2;
  const wav = waveFile(n, channels, 48000, 16);
  const channel = new Float32Array(n);
  for (let c = 0; c < channels; c++) {
    phrase.copyFromChannel(channel, c, cut.offset);
    for (let i = 0; i < n; i++) {
      const ramp = min(1, i / min(96, n * 0.2), (n - i - 1) / min(720, n * 0.5));
      wav.setInt16(
        44 + stride * i + c * 2,
        round(32767 * ramp * min(1, max(-1, channel[i]))),
        true
      );
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([wav.buffer], { type: 'audio/wav' }));
  link.download =
    (live.name.replace(/[^a-zA-Z0-9 _-]/g, '_').slice(0, 72) || 'Lacquer') +
    ' - cut ' +
    (k + 1) +
    '.wav';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
