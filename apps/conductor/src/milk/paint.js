// Use identical Canvas geometry in the worker and synchronous reference.
function makeMilkPaint(g, width, height, preset) {
  const property = (path, fallback = 0) => preset.properties[path]?.value ?? fallback;
  const clamp = (n) => Math.min(1, Math.max(0, n));
  // Keep the original decimal colour components and avoid allocating
  // a temporary array for every gradient stop and outline.
  const color = (r, g, b, a) =>
    'rgba(' + 255 * clamp(r) + ',' + 255 * clamp(g) + ',' + 255 * clamp(b) + ',' + clamp(a) + ')';

  // The sampled image is the previous feedback, before the current warp or
  // any current-frame geometry. All instances see the same immutable source.
  // Rasterise only each visible rectangle, then let the normal path handle
  // polygon coverage, compositing and outline order in the Canvas worker.
  let layer, patch;
  function texturedFill(s, source, linear, x, y, rx, ry) {
    const left = Math.max(0, Math.floor(x - rx)),
      top = Math.max(0, Math.floor(y - ry));
    const right = Math.min(width, Math.ceil(x + rx)),
      bottom = Math.min(height, Math.ceil(y + ry));
    const w = right - left,
      h = bottom - top;
    if (w <= 0 || h <= 0 || !s.tex_zoom) return;
    if (!layer) {
      layer = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
      patch = layer.createImageData(width, height);
    }
    // Polygon and UV fans both start at pi/4. Subtracting the shape angle
    // leaves the independent texture rotation. Width units follow aspectY.
    const turn = s.tex_ang - s.ang;
    const scale = 0.5 / s.tex_zoom;
    const cs = Math.cos(turn) * scale,
      sn = Math.sin(turn) * scale;
    const extent = Math.min(width, height);
    const constant = s.r === s.r2 && s.g === s.g2 && s.b === s.b2 && s.a === s.a2;
    const start = s.ang + Math.PI * 0.25,
      step = (2 * Math.PI) / s.sides;
    const inv = 1 / Math.cos(step * 0.5);
    const out = patch.data;
    for (let row = top; row < bottom; row++) {
      const dy = (row + 0.5 - y) / ry;
      let dst = (row * width + left) * 4;
      for (let col = left; col < right; col++, dst += 4) {
        const dx = (col + 0.5 - x) / rx;
        const u = width * 0.5 + extent * (cs * dx - sn * dy);
        const v = height * (0.5 + sn * dx + cs * dy);
        if (linear) {
          const tx = Math.max(0, Math.min(width - 1, u - 0.5));
          const ty = Math.max(0, Math.min(height - 1, v - 0.5));
          const ix = Math.floor(tx),
            iy = Math.floor(ty);
          const a = (iy * width + ix) * 4,
            b = a + (ix + 1 < width ? 4 : 0);
          const stride = iy + 1 < height ? width * 4 : 0;
          const fx = tx - ix,
            fy = ty - iy;
          for (let k = 0; k < 4; k++) {
            const lo = (1 - fx) * source[a + k] + fx * source[b + k];
            const hi = (1 - fx) * source[a + k + stride] + fx * source[b + k + stride];
            out[dst + k] = lo + (hi - lo) * fy;
          }
        } else {
          const ix = ((Math.floor(u) % width) + width) % width;
          const iy = ((Math.floor(v) % height) + height) % height;
          const pos = (iy * width + ix) * 4;
          for (let k = 0; k < 4; k++) out[dst + k] = source[pos + k];
        }
        // Distance along the local sector normal gives the triangle fan's
        // interpolated edge coefficient, including for triangles and squares.
        let edge = 0;
        if (!constant) {
          const sector = Math.floor((Math.atan2(dy, dx) - start) / step);
          const normal = start + (sector + 0.5) * step;
          edge = clamp((dx * Math.cos(normal) + dy * Math.sin(normal)) * inv);
        }
        out[dst] *= clamp(s.r + (s.r2 - s.r) * edge);
        out[dst + 1] *= clamp(s.g + (s.g2 - s.g) * edge);
        out[dst + 2] *= clamp(s.b + (s.b2 - s.b) * edge);
        out[dst + 3] *= clamp(s.a + (s.a2 - s.a) * edge);
      }
    }
    layer.putImageData(patch, 0, 0, left, top, w, h);
    g.save();
    g.clip();
    g.drawImage(layer.canvas, left, top, w, h, left, top, w, h);
    g.restore();
  }

  // A GPU frame reuses these exact paths and gradients. Consecutive shapes
  // with the same blend operator can share a transparent ink canvas. Each
  // operator change submits the existing canvas before starting a new group.
  let submit, activeMode, x0, x1, y0, y1;
  function include(x, y, rx, ry) {
    x0 = Math.min(x0, x - rx);
    x1 = Math.max(x1, x + rx);
    y0 = Math.min(y0, y - ry);
    y1 = Math.max(y1, y + ry);
  }
  function flush() {
    const x = Math.max(0, Math.floor(x0)),
      y = Math.max(0, Math.floor(y0));
    const w = Math.min(width, Math.ceil(x1)) - x,
      h = Math.min(height, Math.ceil(y1)) - y;
    if (w > 0 && h > 0) submit(g.canvas, activeMode, x, y, w, h);
  }
  function modeForInk(mode) {
    if (submit && mode !== activeMode) {
      if (activeMode) flush();
      x0 = width;
      y0 = height;
      x1 = y1 = 0;
      g.clearRect(0, 0, width, height);
      activeMode = mode;
    }
    g.globalCompositeOperation = mode;
  }

  function shapes(items, source, blur) {
    let lastMode;
    for (const s of items) {
      const textured = Math.trunc(s.textured || 0) !== 0;
      const linear = textured && blur;
      if (textured) blur = false;
      if (!(s.a > 0 || s.a2 > 0 || s.border_a > 0)) continue;
      const x = s.x * width,
        y = (1 - s.y) * height;
      const r = Math.min(4, Math.abs(s.rad)) * 0.5;
      const rx = r * Math.min(width, height),
        ry = r * height;
      if (!r || x + rx < 0 || y + ry < 0 || x - rx > width || y - ry > height) continue;
      const mode = Math.trunc(s.additive) ? 'lighter' : 'source-over';
      if (lastMode !== mode) modeForInk((lastMode = mode));
      // A portrait viewport can stretch triangle corners to the full
      // miter limit. Allow ten half-widths and two pixels for coverage.
      if (submit) {
        const pad = s.border_a > 0 && height > width ? 12 : 4;
        include(x, y, rx + pad, ry + pad);
      }
      g.beginPath();
      for (let i = 0; i < s.sides; i++) {
        const a = (i * 2 * Math.PI) / s.sides + s.ang + Math.PI / 4;
        g.lineTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry);
      }
      g.closePath();
      if (textured && (s.a > 0 || s.a2 > 0)) {
        texturedFill(s, source, linear, x, y, rx, ry);
      } else if (s.a > 0 || s.a2 > 0) {
        const shade = g.createRadialGradient(x, y, 0, x, y, ry);
        shade.addColorStop(0, color(s.r, s.g, s.b, s.a));
        shade.addColorStop(1, color(s.r2, s.g2, s.b2, s.a2));
        g.fillStyle = shade;
        g.fill();
      }
      if (s.border_a > 0) {
        g.strokeStyle = color(s.border_r, s.border_g, s.border_b, s.border_a);
        g.lineWidth = s.thickoutline ? 2 : 1;
        g.stroke();
      }
    }
  }

  function waves(items) {
    const scale = Math.max(width, height);
    for (const { points, additive, dots, thick } of items) {
      modeForInk(additive ? 'lighter' : 'source-over');
      g.lineWidth = thick ? 2 : 1;
      // Preserve point colours. Short line strips avoid a new path for
      // every sample when successive colours are nearly identical.
      const x = (k) => (points[k] - 0.5) * scale + width * 0.5;
      const y = (k) => (0.5 - points[k + 1]) * scale + height * 0.5;
      if (submit) {
        // Canvas miterLimit is ten half-widths. Include joins even on
        // narrow peaks, where the corner may extend beyond both points.
        for (let k = 0; k < points.length; k += 6) include(x(k), y(k), 12, 12);
      }
      for (let i = 0; i < points.length; i += 6) {
        const c = color(points[i + 2], points[i + 3], points[i + 4], points[i + 5]);
        if (dots) {
          g.fillStyle = c;
          g.fillRect(x(i), y(i), g.lineWidth, g.lineWidth);
        } else {
          g.strokeStyle = c;
          g.beginPath();
          const start = Math.max(0, i - 6);
          g.moveTo(x(start), y(start));
          const anchor = i;
          g.lineTo(x(i), y(i));
          while (i + 6 < points.length) {
            let delta = 0;
            for (let j = 2; j < 6; j++) delta += Math.abs(points[i + 6 + j] - points[anchor + j]);
            if (delta > 0.025) break;
            i += 6;
            g.lineTo(x(i), y(i));
          }
          g.stroke();
        }
      }
    }
  }

  // Simple fixed-function wave, echo, borders and tone controls for scores
  // without a programmable display pass. Custom waves have their own VM.
  function overlays(v, audio) {
    if (v.wave_a > 0) {
      const mode = Math.trunc(v.wave_mode);
      modeForInk(property('wave.additive') ? 'lighter' : 'source-over');
      if (submit) include(0, 0, width, height);
      const scale = property('wave.scale', 1) * height * 0.15;
      const a =
        v.wave_a *
        (property('wave.modulateOpacity')
          ? clamp(
              ((v.bass + v.mid + v.treb) / 3 - property('wave.volume.start', 0.75)) /
                Math.max(
                  0.001,
                  property('wave.volume.end', 0.95) - property('wave.volume.start', 0.75)
                )
            )
          : 1);
      const bright = v.wave_brighten ? 1 / Math.max(0.001, v.wave_r, v.wave_g, v.wave_b) : 1;
      g.strokeStyle = g.fillStyle = color(
        v.wave_r * bright,
        v.wave_g * bright,
        v.wave_b * bright,
        a
      );
      g.lineWidth = property('wave.thick') ? 2 : 1;
      for (let side = 0; side < (mode === 7 ? 2 : 1); side++) {
        const pcm = side ? audio.right : audio.left;
        g.beginPath();
        for (let i = 0; i < 512; i++) {
          const t = i / 511;
          let x = width * (v.wave_x + t - 0.5),
            y = height * (1 - v.wave_y) - pcm[i] * scale;
          if (!mode) {
            const r = height * 0.18 + pcm[i] * scale;
            x = width * v.wave_x + r * Math.cos(2 * Math.PI * t);
            y = height * (1 - v.wave_y) + r * Math.sin(2 * Math.PI * t);
          } else if (mode === 7) y += (side - 0.5) * height * 0.08;
          if (property('wave.dots')) g.fillRect(x, y, g.lineWidth, g.lineWidth);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
    }
    if (!submit) g.globalCompositeOperation = 'source-over';
    let pad = 0;
    for (const b of ['ob_', 'ib_']) {
      const amount = height * clamp(v[b + 'size']) * 0.5;
      if (amount && v[b + 'a'] > 0) {
        if (submit) {
          modeForInk('source-over');
          include(0, 0, width, height);
        }
        g.strokeStyle = color(v[b + 'r'], v[b + 'g'], v[b + 'b'], v[b + 'a']);
        g.lineWidth = amount;
        const inset = pad + amount * 0.5;
        g.strokeRect(inset, inset, width - 2 * inset, height - 2 * inset);
      }
      pad += amount;
    }
  }

  function paint(frame, audio) {
    const data = new ImageData(
      new Uint8ClampedArray(
        frame.backdrop.buffer,
        frame.backdrop.byteOffset,
        frame.backdrop.byteLength
      ),
      width,
      height
    );
    g.putImageData(data, 0, 0);
    shapes(frame.shapes, frame.feedback, frame.textureLinear);
    waves(frame.waves);
    overlays(frame.vars, audio);
    return g.getImageData(0, 0, width, height).data;
  }
  paint.ink = (frame, audio, send) => {
    submit = send;
    try {
      shapes(frame.shapes, null, false);
      waves(frame.waves);
      overlays(frame.vars, audio);
      if (activeMode) flush();
    } finally {
      submit = activeMode = null;
    }
  };
  return paint;
}
