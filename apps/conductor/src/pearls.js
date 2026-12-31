// Passage playback for Stage. The source remains in the Stage audio context.
// The shared Weave provider supplies seconds, even for 44.1/96 kHz recordings.
let pearlSource = null,
  pearlOrder = [],
  pearlBank = true,
  pearlRevision = 0,
  pearlKey = 0,
  pearlPulse = 0,
  pearlControls,
  pearlSide,
  pearlLabel,
  pearlPinState,
  pearlTempo;
const pearlStyles = {
  beat: ['Beat', '#ff86ae'],
  transient: ['Attack', '#ffc089'],
  widen: ['Widens', '#baa4ff'],
  narrow: ['Narrows', '#baa4ff'],
  manual: ['Pinned', '#fff1d9'],
  fallback: ['Passage', '#c4d2ec'],
  even: ['Passage', '#c4d2ec'],
};
const pearlStyle = (point) => pearlStyles[point.kind] || pearlStyles.even;
function pearlMode() {
  return !!(stageActive && phrase && patch.routes?.pearls && pearlSource && pearlBank);
}
function pearlHeat(k) {
  return k + 1 === pearlKey ? pearlPulse : 0;
}
function setupPearls() {
  pearlControls = document.createElement('div');
  pearlControls.id = 'pearlControls';
  pearlControls.setAttribute('role', 'group');
  pearlControls.setAttribute('aria-label', 'Play keys 1 to 9');
  pearlControls.hidden = true;
  pearlControls.innerHTML =
    '<button type="button" id="usePearls" title="Play discovered passages with keys 1–9">Pearls</button>' +
    '<button type="button" id="useDots" title="Play pitch memories or captured cuts with keys 1–9">Dots</button>';
  by('caption').prepend(pearlControls);
  const readout = document.createElement('div');
  readout.id = 'pearlReadout';
  readout.innerHTML =
    '<div id="pearlLabel"></div>' +
    '<div class="pearlSide"><i></i><span id="sideShare"></span></div>';
  by('active').append(readout);
  pearlSide = by('sideShare');
  pearlLabel = by('pearlLabel');
  const help = document.createElement('p');
  help.id = 'pearlHint';
  help.textContent = 'Press 1–9 to play a pearl.';
  by('help').after(help);
  by('usePearls').onclick = () => {
    if (!pearlMode()) selectPearls(true);
  };
  by('useDots').onclick = () => {
    if (pearlMode()) selectPearls(false);
  };
}
function showPearls(provider) {
  if (!pearlControls) return;
  const next =
    stageActive && phrase && patch.routes?.pearls && provider?.points?.length === 9
      ? provider
      : null;
  if (!next && !pearlSource) return;
  pearlSource = next;
  // An authored override can move a key out of chronological order.
  pearlOrder = next ? [...next.points].sort((a, b) => a.time - b.time || a.key - b.key) : [];
  pearlControls.hidden = !next;
  by('stage').classList.toggle('hasPearls', !!next);
  selectPearls(!!next);
}
function selectPearls(enabled) {
  ++pearlRevision;
  pearlBank = enabled;
  pearlKey = pearlPulse = 0;
  pearlPinState = pearlTempo = undefined;
  for (const v of speaking.filter((s) => s.pearl)) stopPearl(v);
  if (enabled) {
    // A previous cut-export gesture must not hijack the first pearl.
    by('export').setAttribute('aria-pressed', 'false');
  }
  by('stage').classList.toggle('playingPearls', pearlMode());
  by('usePearls').setAttribute('aria-pressed', String(enabled));
  by('useDots').setAttribute('aria-pressed', String(!enabled));
  by('view').setAttribute(
    'aria-label',
    pearlMode() ? 'Nine playable passages' : live ? 'Nine live cuts' : 'Nine playable notes'
  );
  pins.forEach((pin, k) => {
    delete pin.dataset.pearlActive;
    if (pearlMode()) {
      const point = pearlSource.points[k];
      const [kind, ink] = pearlStyle(point);
      const label = 'Pearl ' + (k + 1) + ' · ' + kind + ' · ' + point.start.toFixed(3) + ' s';
      pin.style.setProperty('--pearl-ink', ink);
      pin.setAttribute('aria-label', 'Play ' + label);
      pin.title = label;
      pin.setAttribute('aria-disabled', 'false');
    } else {
      pin.style.removeProperty('--pearl-ink');
      pin.removeAttribute('title');
      pin.setAttribute('aria-label', 'Play ' + padName(k) + ', key ' + (k + 1));
      pin.setAttribute('aria-disabled', String(!sampleReady(k)));
    }
  });
  takes?.refresh();
  invalidate();
}
function stopPearl(voice, when = null) {
  const at = when === null ? actx.currentTime : Math.max(actx.currentTime, when - 0.016);
  voice.amp.gain.cancelScheduledValues(at);
  voice.amp.gain.setTargetAtTime(0, at, 0.003);
  voice.node.stop(at + 0.016);
  speaking = speaking.filter((s) => s !== voice);
}
async function playPearl(k, scheduled = null, pressure = 1) {
  if (!pearlMode() || !Number.isInteger(k) || k < 0 || k > 8) return;
  const revision = pearlRevision,
    ticket = loadId,
    buffer = phrase,
    point = pearlSource.points[k];
  try {
    if (scheduled === null) await boot();
    if (ticket !== loadId || revision !== pearlRevision || !pearlMode() || phrase !== buffer)
      return;
    const rate = buffer.sampleRate;
    const first = max(0, min(buffer.length - 1, round(point.start * rate)));
    const frames = min(buffer.length - first, max(1, round(point.length * rate)));
    const duration = frames / rate;
    const fade = min(duration / 2, (patch.weave?.fade ?? patch.analysis?.fade ?? 5) / 1000);
    // Keep distinct notes polyphonic and retrigger a repeated key cleanly.
    for (const v of speaking.filter((s) => s.pearl === k + 1)) stopPearl(v, scheduled);
    const previous = speaking.filter((s) => s.pearl);
    if (previous.length >= 4 || speaking.length >= 32) {
      if (!previous.length) return;
      stopPearl(previous[0], scheduled);
    }
    const node = actx.createBufferSource(),
      amp = actx.createGain();
    const when = scheduled ?? actx.currentTime + 0.005,
      gain = pressure * (playing ? 0.76 : 1);
    node.buffer = buffer;
    if (fade > 0) {
      amp.gain.setValueAtTime(0, when);
      amp.gain.linearRampToValueAtTime(gain, when + fade);
      amp.gain.setValueAtTime(gain, when + duration - fade);
      amp.gain.linearRampToValueAtTime(0, when + duration);
    } else amp.gain.value = gain;
    node.connect(amp).connect(master);
    const voice = { node, amp, when, auto: scheduled !== null, pearl: k + 1 };
    node.onended = () => {
      node.disconnect();
      amp.disconnect();
      speaking = speaking.filter((s) => s !== voice);
      if (stageActive && revision === pearlRevision) invalidate();
    };
    node.start(when, first / rate, duration);
    speaking.push(voice);
    if (scheduled === null) triggerPearl(k + 1, when);
    invalidate();
  } catch (error) {
    if (stageActive && revision === pearlRevision) failed();
  }
}
function updatePearls(modulation, t) {
  if (!pearlMode()) return;
  const active = speaking.findLast((s) => s.pearl && s.when <= actx.currentTime);
  const pulse = min(1, max(0, modulation?.pulse || 0));
  const key = active?.pearl || (pulse > 0.01 ? modulation.key : 0);
  pearlPulse = active ? 1 : pulse;
  // The cut listener can update aria-disabled while keys are mapped to pearls.
  const scan = live?.displayed;
  if (key !== pearlKey || scan !== pearlPinState || live?.tempo !== pearlTempo) {
    pearlKey = key;
    pearlPinState = scan;
    pearlTempo = live?.tempo;
    pins.forEach((pin, k) => {
      if (k + 1 === key) pin.dataset.pearlActive = 'true';
      else delete pin.dataset.pearlActive;
      if (live) pin.setAttribute('aria-disabled', 'false');
    });
  }
  const points = pearlSource.points;
  const selected = points[!active && hot >= 0 ? hot : key - 1];
  const next = selected || pearlOrder.find((p) => p.time >= t) || pearlOrder[0];
  const label =
    (selected ? '' : 'Next ') + String(next.key).padStart(2, '0') + ' · ' + pearlStyle(next)[0];
  if (pearlLabel.textContent !== label) {
    pearlLabel.textContent = label;
    pearlLabel.style.color = pearlStyle(next)[1];
  }
  const ratio = 100 * min(1, max(0, modulation?.sideEnergy || 0));
  const share = 'Side ' + ratio.toFixed(1) + '%';
  if (pearlSide.textContent !== share) {
    pearlSide.textContent = share;
    pearlSide.parentElement.style.setProperty('--share', ratio + '%');
  }
}
function drawPearlMarkers(sw, sh) {
  if (!pearlMode() || !(period > 0)) return;
  for (const p of pearlSource.points) {
    const x = max(4 * dpr, min(sw - 4 * dpr, (p.time / period) * sw));
    const r = (pearlKey === p.key ? 3.5 : 2.45) * dpr;
    line.beginPath();
    line.arc(x, sh - 4 * dpr, r, 0, tau);
    line.fillStyle = pearlKey === p.key ? '#8bffec' : pearlStyle(p)[1];
    line.fill();
    line.lineWidth = dpr;
    line.strokeStyle = patch.ground;
    line.stroke();
  }
}
