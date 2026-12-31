export function createSurface(weave, pins, host) {
  const $ = (id) => document.getElementById(id);
  const cloth = $('cloth'),
    lane = $('timeline'),
    motion = matchMedia('(prefers-reduced-motion: reduce)');
  let width,
    height,
    centreX,
    centreY,
    rx,
    ry,
    frame,
    last = 0,
    stamp = 0,
    oldGeom = null,
    geom = null;
  const clamp = (v) => Math.max(0, Math.min(v, 1));
  const pi = Math.PI,
    tau = 2 * pi;
  const blend = new Float64Array(291);
  function sizeCanvas(c) {
    const box = c.getBoundingClientRect(),
      d = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(box.width * d);
    c.height = Math.round(box.height * d);
    c.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
  }
  function size() {
    sizeCanvas(cloth);
    sizeCanvas(lane);
    width = cloth.clientWidth;
    height = cloth.clientHeight;
    const narrow = innerWidth <= 670;
    const top = narrow ? 152 : Math.min(height * 0.22, 91),
      bottom = narrow ? 56 : 42;
    centreX = width * 0.5;
    centreY = top + (height - top - bottom) * 0.505;
    rx = width * (narrow ? 0.398 : 0.35);
    ry = (height - top - bottom) * 0.413;
    pins.forEach((b, i) => {
      const a = pi * 0.95 + (i * tau) / 9,
        r = [0.91, 0.73, 0.77, 0.94, 0.76, 0.91, 0.7, 0.85, 0.66][i];
      b.style.left = centreX + rx * Math.cos(a) * r + 'px';
      b.style.top = centreY + ry * Math.sin(a) * r * 0.99 + 'px';
    });
    refresh();
  }
  function update(passage, plan, mode, live = false) {
    oldGeom = geom;
    geom = weave.shape(plan, passage, mode);
    stamp = performance.now();
    duration = live ? 135 : 420;
    refresh();
  }
  let duration = 420;
  function refresh() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function paint(t) {
    frame = 0;
    if (!geom || !width) return;
    const state = host(t);
    const u = motion.matches || !oldGeom ? 1 : 1 - Math.pow(1 - clamp((t - stamp) / duration), 3);
    if (u === 1) oldGeom = null;
    if (t - last > 28 || !state.playing || u < 1 || stamp >= last) {
      last = t;
      if (!state.playing || !motion.matches || stamp >= lastDraw) {
        drawCloth(state, u);
        lastDraw = t;
      }
      drawLane(state);
    }
    if (u < 1 || state.playing) refresh();
  }
  let lastDraw = 0;
  function drawCloth(state, u) {
    const { plan, phase } = state;
    const g = cloth.getContext('2d');
    g.clearRect(0, 0, width, height);
    const prev = oldGeom || geom,
      lerp = (a, b) => a + (b - a) * u;
    const mid = lerp(prev.front, geom.front),
      side = lerp(prev.back, geom.back);
    const sweep = motion.matches ? 0 : phase * tau;
    for (let i = 0; i < blend.length; i++) blend[i] = lerp(prev.data[i], geom.data[i]);
    const matrix = weave.draw(blend, plan.threads, phase, state.playing && !motion.matches);
    const makeGradient = (list) => {
      let grad = g.createLinearGradient(
        centreX - rx,
        centreY + ry * 0.37,
        centreX + rx,
        centreY - ry * 0.68
      );
      list.forEach((s, i) => grad.addColorStop(i / (list.length - 1), s));
      return grad;
    };
    let cool = makeGradient([
      '#5354ab',
      '#63d4fb',
      '#a9fefd',
      '#6b80de',
      '#f1e7fc',
      '#8be7fa',
      '#6c93ce',
      '#eedccc',
    ]);
    let warm = makeGradient([
      '#ef5c94',
      '#ac76e4',
      '#887be5',
      '#fb88b0',
      '#ffb46e',
      '#fc709f',
      '#e56cab',
      '#644ac3',
    ]);
    const silver = makeGradient([
      '#917af5',
      '#a4fff2',
      '#fae6d3',
      '#ff93ac',
      '#fcefd7',
      '#9ef1ef',
      '#aea0ff',
    ]);
    g.save();
    g.globalCompositeOperation = 'lighter';
    if (plan.material === 'ice') {
      cool = makeGradient(['#9274ee', '#48cca7', '#c8fcff', '#679bfc', '#ecfcff']);
      warm = makeGradient(['#6584ff', '#6ae4ff', '#a2ecde', '#9579ff']);
    } else if (plan.material === 'ember') {
      cool = makeGradient(['#c85276', '#fe8959', '#fff1d2', '#ffbd6d', '#f2448f']);
      warm = makeGradient(['#ffce99', '#fb476d', '#e9644a', '#ffc440']);
    }
    function thread(row, k, kind, strength, weight) {
      const start = row * weave.columns * 4 + kind * 2;
      g.beginPath();
      g.moveTo(centreX + matrix[start] * rx, centreY + matrix[start + 1] * ry);
      for (let j = start + 4; j < start + weave.columns * 4; j += 4) {
        g.lineTo(centreX + matrix[j] * rx, centreY + matrix[j + 1] * ry);
      }
      g.closePath();
      g.strokeStyle = k;
      g.lineWidth = weight;
      g.globalAlpha = strength;
      g.stroke();
    }
    for (let i = 0; i < plan.threads; i++) {
      const p = i / (plan.threads - 1),
        bright = 0.7 + 0.3 * Math.sin(13 * p + 1.11);
      if (mid > 0) thread(i, cool, 0, (0.165 + 0.52 * p) * bright * mid, 0.84);
      if (side > 0)
        thread(i, warm, 1, (0.142 + 0.36 * p) * (0.81 + 0.18 * Math.cos(23 * p)) * side, 0.81);
      if (i % 11 === 4)
        thread(i, silver, side > 0 && (!mid || i % 2) ? 1 : 0, (mid + side) * 0.09, 0.82);
      if (!mid && !side && i % 4 === 0) thread(i, cool, 0, 0.14, 0.74);
    }
    g.translate(centreX, centreY);
    g.rotate(0.052);
    const w = Math.min(rx * 0.122, ry * 0.31),
      h = Math.min(w * 0.38, ry * 0.117);
    g.globalAlpha = 1;
    const core = g.createLinearGradient(-w, 0, w, 0);
    core.addColorStop(0, '#ff577d');
    core.addColorStop(0.55, '#ff94a6');
    core.addColorStop(1, '#ffd9a1');
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, w * 1.8);
    glow.addColorStop(0, '#ff487949');
    glow.addColorStop(1, '#ee408300');
    g.fillStyle = glow;
    g.fillRect(-w * 2, -w * 2, w * 4, w * 4);
    g.globalCompositeOperation = 'source-over';
    g.beginPath();
    g.ellipse(0, 0, w, h, 0, 0, tau);
    g.fillStyle = state.mode === 'mono' ? '#9df4f0' : core;
    g.fill();
    for (let j = 0; j < 4; j++) {
      g.beginPath();
      g.ellipse(
        0,
        0,
        w * (0.9 - j * 0.18),
        h * (0.9 - j * 0.18),
        0,
        0.45 * j + sweep,
        5.15 + 0.45 * j + sweep
      );
      g.lineWidth = j === 0 ? 0.85 : 1.45;
      g.strokeStyle = '#221224c9';
      g.stroke();
    }
    g.beginPath();
    g.ellipse(0, 0, w * 0.21, h * 0.21, 0, 0, tau);
    g.fillStyle = '#080914';
    g.fill();
    g.restore();
  }
  function drawLane({ song, passage, current, track, position, playing }) {
    const g = lane.getContext('2d'),
      w = lane.clientWidth,
      h = lane.clientHeight,
      columns = Math.max(1, Math.floor(w / 2.5)),
      step = w / columns;
    const a = (passage.at / song.frames) * w,
      b = ((passage.at + passage.length) / song.frames) * w;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#bdedff14';
    g.fillRect(a, 3, Math.max(2, b - a), h - 6);
    for (let i = 0; i < columns; i++) {
      const x = i * step;
      let mag = 0;
      for (
        let j = Math.floor((i * song.wave.length) / columns);
        j < ((i + 1) * song.wave.length) / columns;
        j++
      )
        mag = Math.max(mag, song.wave[j]);
      const v = (h - 22) * clamp(mag);
      g.fillStyle = x >= a && x <= b ? '#96f4ec' : '#d7c8c0ab';
      g.fillRect(x, (h - v) * 0.5, Math.min(1.7, step * 0.63), Math.max(v, 1.8));
    }
    song.items.forEach((item, i) => {
      const x = Math.max(
        3,
        Math.min(w - 3, ((item.reason.event ?? item.at + item.length / 2) / song.frames) * w)
      );
      const active = !track && i === current;
      g.beginPath();
      g.arc(x, 3.8, active ? 3.5 : 2, 0, tau);
      const kind = item.reason.kind;
      g.fillStyle = active
        ? '#97ecef'
        : kind === 'transient'
          ? '#ffbf81'
          : kind === 'beat'
            ? '#fd88ad'
            : item.reason.span
              ? '#bcabff'
              : '#c6c6d3';
      g.fill();
    });
    if (playing || track) {
      g.fillStyle = '#fff4d9';
      g.fillRect((position / song.frames) * w, 6, 1.7, h - 8);
    }
  }
  const observer = new ResizeObserver(() => {
    lastDraw = 0;
    size();
  });
  observer.observe(cloth);
  observer.observe(lane);
  motion.addEventListener('change', () => {
    lastDraw = 0;
    refresh();
  });
  size();
  return { update, refresh };
}
