// The same target surface feeds the low-lit substrate and all the moving
// members. XYZ, normal and two aux values form one tightly packed vertex.
function makeForms(bytes) {
  const tau = Math.PI * 2;
  const raw = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const surfaces = [];
  function generate(shape) {
    if (shape < 3) {
      const size = raw.length / 3;
      return Float32Array.from(raw.subarray(shape * size, (shape + 1) * size), (x) => x / 26000);
    }
    const out = [];
    const helix = shape === 4;
    function pt(u, v, arm) {
      const a = u * tau * (helix ? 1.54 : 1) + arm * Math.PI;
      const b = v * tau;
      const x = Math.cos(a),
        z = Math.sin(a),
        s = Math.sin(b),
        c = Math.cos(b);
      const n = [x * c, s, z * c];
      if (helix) {
        const r = 0.52 + 0.19 * c;
        return [r * x, (u - 0.5) * 1.78 + 0.19 * s, r * z, ...n, 1, 0];
      }
      const r = 0.718 + 0.29 * c;
      return [r * x, r * z, 0.29 * s, x * c, z * c, s, 1, 0];
    }
    for (let arm = 0; arm <= (helix ? 1 : 0); arm++) {
      for (let i = 0; i < 100; i++)
        for (let j = 0; j < 20; j++) {
          const a = pt(i / 100, j / 20, arm),
            b = pt((i + 1) / 100, j / 20, arm),
            c = pt((i + 1) / 100, (j + 1) / 20, arm),
            d = pt(i / 100, (j + 1) / 20, arm);
          out.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
    }
    return Float32Array.from(out);
  }
  // Weighted triangle selection plus best-candidate sampling avoids the
  // clumps caused by using vertex density as population density.
  function sample(shape, verts) {
    const areas = [];
    let area = 0,
      seed = 52178 + shape;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < verts.length; i += 24) {
      const a = verts[i + 8] - verts[i],
        b = verts[i + 9] - verts[i + 1],
        c = verts[i + 10] - verts[i + 2];
      const x = verts[i + 16] - verts[i],
        y = verts[i + 17] - verts[i + 1],
        z = verts[i + 18] - verts[i + 2];
      area += 0.5 * Math.hypot(b * z - c * y, c * x - a * z, a * y - b * x);
      areas.push(area);
    }
    const anchors = new Float32Array(2048 * 8);
    const bin = new Map(),
      cell = 10;
    const hash = (x, y, z) => x + 64 * y + 4096 * z;
    const trial = new Float32Array(8);
    for (let i = 0; i < 2048; i++) {
      let best = -1;
      for (let k = 0; k < 10; k++) {
        let lo = 0,
          hi = areas.length - 1;
        const pos = random() * area;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (areas[m] < pos) lo = m + 1;
          else hi = m;
        }
        const t = lo * 24,
          u = Math.sqrt(random()),
          v = u * random();
        for (let l = 0; l < 8; l++)
          trial[l] = verts[t + l] * (1 - u) + verts[t + l + 8] * (u - v) + verts[t + l + 16] * v;
        const [x, y, z] = trial;
        const a = Math.floor(x * cell),
          b = Math.floor(y * cell),
          c = Math.floor(z * cell);
        let near = 0.01;
        for (let X = a - 1; X <= a + 1; X++)
          for (let Y = b - 1; Y <= b + 1; Y++)
            for (let Z = c - 1; Z <= c + 1; Z++) {
              const list = bin.get(hash(X, Y, Z));
              if (!list) continue;
              for (const j of list)
                near = Math.min(
                  near,
                  (anchors[j] - x) ** 2 + (anchors[j + 1] - y) ** 2 + (anchors[j + 2] - z) ** 2
                );
            }
        if (near > best) {
          best = near;
          anchors.set(
            [x, y, z, shape === 1 ? 1 : trial[6], trial[3], trial[4], trial[5], random()],
            i * 8
          );
          if (best >= 0.01) break;
        }
      }
      const j = 8 * i,
        h = hash(
          Math.floor(anchors[j] * cell),
          Math.floor(anchors[j + 1] * cell),
          Math.floor(anchors[j + 2] * cell)
        );
      if (!bin.has(h)) bin.set(h, []);
      bin.get(h).push(j);
    }
    return { anchors, area };
  }
  return (shape) => {
    if (!surfaces[shape]) {
      const vertices = generate(shape);
      surfaces[shape] = { vertices, ...sample(shape, vertices) };
    }
    return surfaces[shape];
  };
}

// A small jointed mesh for the crowd. The four closer dancers use the full
// 19-bone model. Both consume the same Blood pose and joint matrices.
function makeMember(actor) {
  const v = [],
    idx = [];
  function vertex(p, n, m, b = 0) {
    v.push(...p, ...n, m, b);
    return v.length / 8 - 1;
  }
  function panel(b, x, y, z, w, h, d, m) {
    const offset = [x, y, z],
      half = [w / 2, h / 2, d / 2];
    for (let j = 0; j < 3; j++)
      for (const side of [-1, 1]) {
        const a = (j + 1) % 3,
          c = (j + 2) % 3,
          base = v.length / 8;
        const n = [0, 0, 0];
        n[j] = side;
        for (let i = 0; i < 4; i++) {
          const p = offset.slice();
          p[j] += side * half[j];
          p[a] += (i & 1 ? 1 : -1) * half[a];
          p[c] += (i & 2 ? 1 : -1) * half[c];
          vertex(p, n, m, b);
        }
        idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
      }
  }
  if (actor === 0) {
    panel(0, 0, 0, 0, 0.62, 0.27, 0.39, 6);
    panel(1, 0, 0.415, 0, 0.95, 0.77, 0.48, 1);
    panel(1, 0, 0.5, 0.28, 0.44, 0.44, 0.15, 3);
    panel(1, 0, 0.5, 0.39, 0.2, 0.2, 0.1, 4);
    panel(2, 0, 0, 0, 0.85, 0.61, 0.53, 1);
    panel(2, 0, 0, 0.28, 0.74, 0.36, 0.15, 5);
    for (let i = 0; i < 2; i++) {
      const n = 3 + i * 8;
      panel(2, i ? 0.16 : -0.16, 0.025, 0.365, 0.13, 0.14, 0.026, 7);
      panel(n, 0, -0.38, 0, 0.28, 0.75, 0.32, 6);
      panel(n + 1, 0, -0.36, 0, 0.3, 0.71, 0.3, 1);
      panel(n + 2, 0, -0.08, 0.12, 0.33, 0.2, 0.51, 3);
      panel(n + 3, 0, -0.27, 0, 0.27, 0.54, 0.27, 6);
      panel(n + 4, 0, -0.26, 0, 0.26, 0.56, 0.27, 1);
      panel(n + 5, 0, -0.12, 0, 0.22, 0.27, 0.18, 3);
    }
  } else if (actor === 1) {
    // Each wing is hinged at the thorax. Forewing and hindwing contours
    // are curved in 3D. The fragment program draws veins and eyespots.
    for (const s of [-1, 1])
      for (const upper of [0, 1]) {
        const center = vertex([0.11 * s, 0, 0], [0, 0, 1], 10 + upper, s);
        for (let j = 0; j <= 32; j++) {
          const q = j / 32,
            b = q * Math.PI;
          const a = upper ? 0.047 + 1.53 * q : -1.38 + 1.5 * q;
          const r = upper
            ? 0.97 * Math.pow(Math.sin(b), 0.52) * (0.96 + 0.15 * Math.cos(4 * a - 2))
            : 0.72 * Math.pow(Math.sin(b), 0.55) * (1 + 0.065 * Math.sin(18 * a));
          const x = (0.055 + Math.cos(a) * r) * s,
            y = Math.sin(a) * r;
          const k = vertex([x, y, 0.17 * (x * x + y * y)], [0, 0, 1], 10 + upper, s);
          if (j) idx.push(center, k - 1, k);
        }
      }
    for (const s of [-1, 1]) {
      const root = vertex([0, 0.235, 0.052], [0, 0, 1], 6, 0);
      vertex([s * 0.03, 0.25, 0.052], [0, 0, 1], 6, 0);
      vertex([s * 0.092, 0.48, 0.058], [0, 0, 1], 6, 0);
      idx.push(root, root + 1, root + 2);
    }
    panel(0, 0, -0.068, 0, 0.071, 0.6, 0.074, 6);
    panel(0, 0, 0.218, 0, 0.105, 0.094, 0.1, 7);
  } else {
    // Alternating facets of a pointed, brilliant-cut crystal.
    const pt = (i, r, z) => [r * Math.cos((i * Math.PI) / 4), r * Math.sin((i * Math.PI) / 4), z];
    function face(a, b, c, mat) {
      const [x, y, z] = b.map((v, i) => v - a[i]),
        [u, t, w] = c.map((v, i) => v - a[i]);
      const n = [y * w - z * t, z * u - x * w, x * t - y * u];
      for (const p of [a, b, c]) idx.push(vertex(p, n, mat));
    }
    for (let i = 0; i < 8; i++) {
      const a = pt(i, 0.51, 0),
        b = pt(i + 1, 0.51, 0),
        c = pt(i + 0.5, 0.295, 0.25),
        d = pt(i + 1.5, 0.295, 0.25);
      face(a, b, c, 2);
      face(c, b, d, 3);
      face(a, [0, 0, -0.56], b, 8);
      face(c, d, [0, 0, 0.25], 5);
    }
  }
  return { vertices: new Float32Array(v), indices: new Uint32Array(idx) };
}
