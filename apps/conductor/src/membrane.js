// The same annular mesh and pin coordinates as Grooves, viewed at a low
// grazing angle across the stage. Its own transparent canvas keeps the
// membrane out of Milk's feedback history and above the 3D choreography.
function drawMembrane(t, motion, modulation) {
  const canvas = by('membrane');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const pw = round(width * dpr),
    ph = round(height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);
  const opacity = modulation.opacity;
  if (!opacity) return;
  const xy = engine.mesh(N, modulation, motion);
  const pins = engine.pins;
  const compact = width < 610;
  const cx = width * 0.5;
  const cy = height * (compact ? 0.744 : 0.76);
  const rx = width * (compact ? 0.47 : 0.44);
  const ry = height * min(0.35, 0.156 / max(0.4, motion[21]));
  const slope = -0.023 * height;
  const unit = min(1.7, max(0.72, width / 1260));
  const pulse = still ? 0 : modulation.pulse;

  function silk(a, b, c) {
    const color = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    color.addColorStop(0, a);
    color.addColorStop(0.29, b);
    color.addColorStop(0.55, c);
    color.addColorStop(0.73, b);
    color.addColorStop(1, a);
    return color;
  }
  const cool = silk('#8affff', '#7ecfff', '#eab9ff');
  const warm = silk('#baa0ff', '#ffadbb', '#ffe6ad');
  const glint = silk('#dcffff', '#f7d8ff', '#ffffdc');
  const clock = still ? 0 : t;
  const lines = min(M, compact ? 40 : 64);
  const stride = 2 * max(1, round(N / 280));
  g.lineJoin = 'round';
  for (let j = 0; j <= lines; j++) {
    const q = j / lines;
    const start = 2 * round(q * M) * (N + 1);
    const end = start + 2 * N;
    const flash = 0.5 + 0.5 * cos(q * 26 - 1.6 * clock);
    const edge = j === lines || j === 0;
    g.beginPath();
    for (let i = start; i < end; i += stride) {
      const x = xy[i];
      g.lineTo(cx + x * rx, cy + xy[i + 1] * ry + slope * x);
    }
    g.closePath();
    // Only the two edges and a few bright filaments get a soft second
    // stroke. No per-thread blur filters or additional framebuffers.
    const filament = j % 13 === 2;
    const thread = q < 0.36 || q > 0.85 ? cool : warm;
    if (edge || filament) {
      g.lineWidth = 3.8 * unit;
      g.strokeStyle = thread;
      g.globalAlpha = opacity * (0.12 + 0.1 * flash);
      g.stroke();
    }
    g.strokeStyle = edge || filament ? glint : thread;
    g.lineWidth = max(0.52, unit * (edge ? 1.18 : 0.77));
    g.globalAlpha = opacity * (edge ? 0.95 : 0.34 + 0.34 * flash + 0.15 * pulse);
    g.stroke();
  }
  // Fade the far threads behind the actors and let the near edge emerge.
  const mist = g.createLinearGradient(0, height * 0.5, 0, height);
  mist.addColorStop(0, '#0000');
  mist.addColorStop(0.33, '#0005');
  mist.addColorStop(0.6, '#000');
  mist.addColorStop(0.94, '#000');
  mist.addColorStop(1, '#0000');
  g.globalCompositeOperation = 'destination-in';
  g.globalAlpha = 1;
  g.fillStyle = mist;
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'source-over';

  function disc(x, y, radius, color) {
    g.beginPath();
    g.arc(x, y, radius, 0, tau);
    g.fillStyle = color;
    g.fill();
  }
  for (let k = 0; k < 9; k++) {
    const active = modulation.key === k + 1;
    const x = cx + rx * pins[2 * k];
    const y = cy + ry * pins[2 * k + 1] + slope * pins[2 * k];
    const power = active ? pulse : 0;
    const r = unit * (4.6 + (active ? 1.45 : 0) + 2.4 * power);
    const color = active ? '#7afff4' : ['#84e2ff', '#ffbf9d', '#d5a8ff'][k % 3];
    g.globalAlpha = min(1, opacity * 1.4);
    const aura = g.createRadialGradient(x, y, 0, x, y, r * 5);
    aura.addColorStop(0, color);
    aura.addColorStop(0.19, color + '97');
    aura.addColorStop(0.54, color + '23');
    aura.addColorStop(1, color + '00');
    disc(x, y, r * 5, aura);
    if (active) {
      g.beginPath();
      g.arc(x, y, r * (1.9 + 1.6 * (1 - power)), 0, tau);
      g.lineWidth = unit;
      g.strokeStyle = tint(color, 0.27 + 0.58 * power);
      g.stroke();
    }
    const bead = g.createRadialGradient(x - r * 0.32, y - r * 0.44, 0, x, y, r);
    bead.addColorStop(0, '#ffffff');
    bead.addColorStop(0.58, color);
    bead.addColorStop(0.88, '#61448c');
    bead.addColorStop(1, '#ffecdb');
    disc(x, y, r, bead);
    disc(x - r * 0.26, y - r * 0.4, r * 0.23, '#ffffff');
  }
  g.globalAlpha = 1;
}
