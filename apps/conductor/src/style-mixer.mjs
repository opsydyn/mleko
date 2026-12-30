export function createStyleMixer(profile, seek) {
  const $ = (id) => document.getElementById(id);
  const names = { trance: 'Trance', techno: 'Techno', metal: 'Metal', other: 'Neutral' };
  const colors = { trance: '#78dcff', techno: '#bcf477', metal: '#ff775b', other: '#e0bd94' };
  const keys = Object.keys(names);
  const metrics = { pulse: 'Pulse', bass: 'Bass', width: 'Side', brightness: 'Treble' };
  const switches = [...document.querySelectorAll('[data-genre]')];
  const pct = (value) => Math.round(value * 100) + '%';
  const timeline = $('styleSeek'),
    panel = $('styleMixer'),
    chart = $('styleMap');
  function open(on) {
    panel.hidden = !on;
    if (on) paint(profile, true);
    $('mixOpen').setAttribute('aria-expanded', String(on));
  }
  $('mixOpen').onclick = () => open(panel.hidden);
  function close() {
    open(false);
  }
  $('blendOpen').addEventListener('click', close);
  $('mixClose').onclick = () => {
    close();
    $('mixOpen').focus();
  };
  document.addEventListener('keydown', (e) => {
    if (!panel.hidden && e.key === 'Escape') {
      e.preventDefault();
      $('mixClose').click();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !$('genreBar').contains(e.target)) close();
  });
  $('mixFollow').oninput = (e) => profile.setFollow(+e.target.value / 100);
  $('useTags').onchange = (e) => profile.useTags(e.target.checked);
  $('mixReset').onclick = () => profile.reset();
  for (const button of switches) {
    button.onclick = () => profile.select(button.dataset.genre);
    button.style.setProperty('--swatch', colors[button.dataset.genre] || '#fff0d9');
  }
  for (const key of keys) {
    const row = document.createElement('div');
    row.className = 'mixRow';
    row.style.setProperty('--swatch', colors[key]);
    const toggle =
      key === 'other'
        ? '<span class="neutralDot"></span>'
        : '<input type="checkbox" id="allow-' +
          key +
          '" aria-label="Include ' +
          names[key] +
          '">';
    row.innerHTML =
      toggle +
      '<label for="base-' +
      key +
      '">' +
      names[key] +
      '</label>' +
      '<input id="base-' +
      key +
      '" type="range" min="0" max="100" step="1">' +
      '<output id="value-' +
      key +
      '" for="base-' +
      key +
      '"></output>';
    $('mixFaders').append(row);
    if (key !== 'other')
      $('allow-' + key).onchange = (e) => profile.exclude(key, !e.target.checked);
    $('base-' + key).oninput = (e) => profile.setBase(key, +e.target.value / 100);
  }
  for (const [key, name] of Object.entries(metrics)) {
    const metric = document.createElement('div');
    metric.innerHTML = '<span>' + name + '</span><b id="metric-' + key + '"></b>';
    $('mixMetrics').append(metric);
  }
  let duration = 0;
  function drawMap(profile) {
    const rows = profile.styles;
    duration = rows.at(-1)?.time ?? 0;
    timeline.disabled = !duration;
    const ctx = chart.getContext('2d');
    ctx.clearRect(0, 0, chart.width, chart.height);
    if (!duration) return;
    // Limit chart work even on recordings many hours long. Interpolate the
    // measurements before applying exclusions, as the playhead does.
    for (let x = 0; x < chart.width; x++) {
      const time = (duration * x) / (chart.width - 1);
      const i = Math.min(rows.length - 2, Math.floor(time));
      const a = rows[i],
        b = rows[i + 1];
      const u = (time - a.time) / (b.time - a.time);
      const t = u * u * (3 - 2 * u);
      const raw = {};
      for (const key of keys) raw[key] = a[key] * (1 - t) + b[key] * t;
      const weights = profile.resolve(raw, time);
      let top = 0,
        sum = 0;
      for (const key of keys) {
        sum += weights[key];
        const end = Math.round(sum * chart.height);
        ctx.fillStyle = colors[key];
        ctx.fillRect(x, top, 1, end - top);
        top = end;
      }
    }
  }
  let dragging = false,
    prev = -1;
  timeline.onpointerdown = () => {
    dragging = true;
  };
  timeline.onlostpointercapture = timeline.onpointercancel = () => {
    dragging = false;
  };
  timeline.oninput = () => seek(+timeline.value / 10000);
  const outputs = switches
    .slice(1)
    .map((button) => [button.dataset.genre, button.querySelector('span')]);
  function write(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  function paint(profile, force = false) {
    if ($('genreBar').hidden) return;
    const time = profile.position;
    if (!force && Math.abs(prev - time) < 0.06) return;
    prev = time;
    const seconds = Math.floor(time);
    if (!dragging && duration) timeline.value = Math.round((time * 10000) / duration);
    timeline.setAttribute(
      'aria-valuetext',
      Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    );
    // Largest remainders keep rounded labels at exactly 100%.
    const units = keys.map((key) => 100 * profile.weights[key]);
    const shown = units.map(Math.floor);
    const order = keys
      .map((_, i) => i)
      .sort((a, b) => units[b] - shown[b] - (units[a] - shown[a]));
    const spare = 100 - shown.reduce((a, b) => a + b, 0);
    for (let i = 0; i < spare; i++) shown[order[i]]++;
    outputs.forEach(([, label], i) => write(label, shown[i] + '%'));
    if (!panel.hidden || force) {
      for (const key in metrics) write($('metric-' + key), pct(profile.audio[key]));
      write(
        $('tagNote'),
        profile.tagsEnabled
          ? profile.pending
            ? 'Reading the local tag…'
            : profile.detected === 'other'
              ? 'No recognised genre. The tag has no influence.'
              : 'Genre hint · ' + pct(profile.influence) + ' of the mix. Sound takes priority.'
          : 'Genre tags are off. Enable a tag for this file to add up to 15% influence when the sound agrees.'
      );
    }
  }
  function sync(profile) {
    for (const b of switches)
      b.setAttribute('aria-pressed', String(b.dataset.genre === profile.mode));
    $('mixBadge').textContent =
      profile.mode === 'mix' || keys.some((key) => profile.excluded(key)) ? 'Custom' : '';
    $('useTags').checked = profile.tagsEnabled;
    $('useTags').disabled = !profile.hasFile;
    $('useTags').parentElement.title = profile.hasFile
      ? 'Use the genre tag only for this recording'
      : 'Open a recording to use its genre tag';
    $('tagValue').hidden = !profile.tagsEnabled;
    const label = profile.raw.join(' · ') || (profile.pending ? 'Reading…' : 'No genre tag');
    $('tagValue').textContent = profile.tagsEnabled ? label : '';
    $('tagValue').title = profile.tagsEnabled
      ? [profile.format, label].filter(Boolean).join(' · ')
      : '';
    $('mixFollow').value = Math.round(profile.follow * 100);
    $('followAmount').textContent = pct(profile.follow);
    const base = profile.base;
    for (const key of keys) {
      const disabled = profile.excluded(key);
      if (key !== 'other') $('allow-' + key).checked = !disabled;
      $('base-' + key).disabled = disabled;
      $('base-' + key).value = Math.round(base[key] * 100);
      $('value-' + key).textContent = disabled ? 'Off' : String(Math.round(base[key] * 100));
    }
    drawMap(profile);
    paint(profile, true);
  }
  return { sync, paint, close };
}
