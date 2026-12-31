// Fixed topology, animated transforms. One row of four RGBA texels per part
// carries its three affine columns and a linear RGB / emission vector.
export function makeEntityMesh(definition) {
  const tau = Math.PI * 2;
  const { sin, cos, hypot, min, max, abs } = Math;
  const verts = [],
    indices = [],
    steps = [];
  const palette = new Map(
    Object.entries({
      cream: '#faedda',
      gold: '#ffc448',
      lime: '#c3ee69',
      orange: '#ff5500',
      rose: '#ff659c',
      ice: '#7adffc',
    })
  );
  function rgb(value) {
    const hex = palette.get(value) || value;
    return [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.1);
  }
  let part = 0,
    finish = 0;
  function vertex(p, n) {
    const i = verts.length / 8;
    verts.push(...p, ...n, finish, part);
    return i;
  }
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const sub = (a, b) => a.map((x, j) => x - b[j]);
  const unit = (v) => {
    const d = hypot(...v);
    return d < 1e-10 ? [0, 1, 0] : v.map((x) => x / d);
  };
  function face(a, b, c) {
    const n = unit(cross(sub(b, a), sub(c, a)));
    indices.push(vertex(a, n), vertex(b, n), vertex(c, n));
  }
  function grid(width, height, sample) {
    const first = verts.length / 8;
    for (let i = 0; i <= height; i++)
      for (let j = 0; j <= width; j++) {
        const [p, n] = sample((j * tau) / width, i, i / height);
        const k = vertex(p, n);
        if (i && j) indices.push(k - width - 2, k - width - 1, k, k - width - 2, k, k - 1);
      }
    return first;
  }
  function lathe(profile, slices = 32) {
    grid(slices, profile.length - 1, (a, i) => {
      const [r, y] = profile[i],
        prev = profile[max(0, i - 1)],
        next = profile[min(profile.length - 1, i + 1)];
      const dy = next[1] - prev[1],
        dr = next[0] - prev[0];
      return [[r * cos(a), y, r * sin(a)], unit([dy * cos(a), -dr, dy * sin(a)])];
    });
  }
  function shape(item) {
    finish = item.finish ?? 0;
    switch (item.kind) {
      case 'sphere':
        grid(24, 16, (a, i, f) => {
          const b = (f - 0.5) * Math.PI,
            n = [cos(a) * cos(b), sin(b), sin(a) * cos(b)];
          return [n.map((v) => v * 0.5), n];
        });
        break;
      case 'ring':
        grid(48, 10, (a, i, f) => {
          const b = f * tau,
            r = 0.454 + 0.046 * cos(b);
          return [
            [r * cos(a), r * sin(a), 0.046 * sin(b)],
            [cos(b) * cos(a), cos(b) * sin(a), sin(b)],
          ];
        });
        break;
      case 'link':
        lathe(
          [
            [0, -0.5],
            [0.5, -0.5],
            [0.5, 0.5],
            [0, 0.5],
          ],
          12
        );
        break;
      case 'tube':
        lathe(
          [
            [0, -0.5],
            [0.46, -0.5],
            [0.5, -0.458],
            [0.5, 0.458],
            [0.46, 0.5],
            [0, 0.5],
          ],
          20
        );
        break;
      case 'cone':
        lathe(
          [
            [0, -0.5],
            [0.49, -0.5],
            [0.5, -0.48],
            [0.001, 0.5],
          ],
          24
        );
        break;
      case 'petal': {
        // A curved double-sided blade, tapering to both endpoints.
        const leaf = (a, f) => {
          const t = Math.max(0, sin(Math.PI * f));
          const width = 0.54 * t ** 0.68 * (0.54 + 0.71 * f);
          return [
            cos(a) * width,
            f - 0.5,
            (0.063 * sin(a) - 0.092 * cos(a) ** 2) * t + 0.205 * f * f,
          ];
        };
        grid(16, 18, (a, i, f) => {
          const u = min(0.999, max(0.001, f));
          const da = sub(leaf(a + 0.001, u), leaf(a - 0.001, u)),
            df = sub(leaf(a, u + 0.001), leaf(a, u - 0.001));
          return [leaf(a, f), unit(cross(df, da))];
        });
        break;
      }
      case 'box': {
        for (let j = 0; j < 3; j++)
          for (const s of [-1, 1]) {
            const ids = [];
            for (let k = 0; k < 4; k++) {
              const p = [0, 0, 0],
                n = [0, 0, 0];
              p[j] = s * 0.5;
              n[j] = s;
              p[(j + 1) % 3] = k & 1 ? 0.5 : -0.5;
              p[(j + 2) % 3] = k & 2 ? 0.5 : -0.5;
              ids.push(vertex(p, n));
            }
            indices.push(ids[0], ids[1], ids[2], ids[1], ids[2], ids[3]);
          }
        break;
      }
      case 'gem': {
        const pt = (i, r, h) => [r * cos((i * tau) / 8), h, r * sin((i * tau) / 8)];
        for (let i = 0; i < 8; i++) {
          const a = pt(i, 0.49, -0.04),
            b = pt(i + 1, 0.49, -0.04),
            c = pt(i + 0.5, 0.28, 0.32),
            d = pt(i + 1.5, 0.28, 0.32);
          face(a, b, c);
          face(c, b, d);
          face(a, [0, -0.5, 0], b);
          face(c, d, [0, 0.5, 0]);
        }
        break;
      }
      case 'lathe':
        lathe(item.profile, 40);
        break;
      case 'mesh':
        for (const [a, b, c] of item.faces)
          face(item.vertices[a], item.vertices[b], item.vertices[c]);
        break;
      default:
        throw Error('Missing primitive geometry');
    }
    part++;
  }
  // Expand fixed repeats once. Matrix and scalar operations stay live.
  function expand(body) {
    for (const node of body) {
      if (node.kind === 'repeat') {
        for (let i = 0; i < node.count; i++) {
          steps.push({ slot: node.slot, value: () => i });
          expand(node.body);
        }
      } else if (node.kind === 'let') steps.push(node);
      else if (node.body) {
        steps.push(node);
        expand(node.body);
        steps.push(null);
      } else {
        steps.push({
          ...node,
          id: part,
          rgb: node.color && node.color !== 'ink' ? rgb(node.color) : null,
        });
        shape(node);
      }
    }
  }
  expand(definition.body);
  const vars = new Float64Array(definition.slots);
  const rows = new Float32Array(16 * part);
  const root = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const compose = (m, x, y, z) => [
    x * m[0] + y * m[4] + z * m[8],
    x * m[1] + y * m[5] + z * m[9],
    x * m[2] + y * m[6] + z * m[10],
  ];
  const size = (x) => min(8, max(-8, x));
  function join(parent, node, state) {
    // Use the endpoints as the local Y axis. Choose a stable perpendicular
    // even for a vertical link. Coincident endpoints collapse harmlessly.
    const a = node.from(state).map(size),
      b = node.to(state).map(size);
    const y = sub(b, a),
      d = 2 * max(0, size(node.radius(state)));
    const ref = abs(y[1]) > abs(y[0]) ? [1, 0, 0] : [0, 1, 0];
    const x = unit(cross(y, ref)).map((t) => t * d);
    const z = unit(cross(x, y)).map((t) => t * d);
    const p = compose(parent, ...a.map((v, k) => (v + b[k]) * 0.5));
    return [
      ...compose(parent, ...x),
      p[0] + parent[3],
      ...compose(parent, ...y),
      p[1] + parent[7],
      ...compose(parent, ...z),
      p[2] + parent[11],
    ];
  }
  function transform(parent, node, state) {
    const at = node.at ? node.at(state) : [0, 0, 0],
      pos = compose(parent, ...at.map(size));
    const [a, b, c] = (node.turn ? node.turn(state) : [0, 0, 0]).map((x) => (x * Math.PI) / 180);
    const scale = node.scale ? size(node.scale(state)) : 1;
    const [x, y, z] = (node.size ? node.size(state) : [1, 1, 1]).map((u) => size(u * scale));
    const s = sin(a),
      q = sin(b),
      v = sin(c),
      w = cos(a),
      u = cos(b),
      r = cos(c);
    return [
      ...compose(parent, x * r * u, x * v * u, -x * q),
      pos[0] + parent[3],
      ...compose(parent, y * (r * q * s - v * w), y * (v * q * s + r * w), y * u * s),
      pos[1] + parent[7],
      ...compose(parent, z * (r * q * w + v * s), z * (v * q * w - r * s), z * u * w),
      pos[2] + parent[11],
    ];
  }
  function pose(input, ink) {
    const state = {
      beat: 0,
      time: 0,
      kick: 0,
      bass: 0,
      air: 0,
      touch: 0,
      pan: 0,
      flight: 0,
      energy: 0,
      tension: 0,
      strength: 0,
      ...input,
      vars,
    };
    const stack = [root];
    for (const node of steps) {
      if (!node) {
        stack.pop();
        continue;
      }
      if (node.value) {
        vars[node.slot] = node.value(state);
        continue;
      }
      const parent = stack[stack.length - 1];
      const m = node.kind === 'link' ? join(parent, node, state) : transform(parent, node, state);
      if (node.body) stack.push(m);
      else {
        const j = node.id * 16;
        rows.set(m, j);
        rows.set(node.rgb || ink, j + 12);
        rows[j + 15] = node.glow ? max(0, min(6, node.glow(state))) : 0;
      }
    }
    return rows;
  }
  return {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(indices),
    parts: part,
    pose,
  };
}
