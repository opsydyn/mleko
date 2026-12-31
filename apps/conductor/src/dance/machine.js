// Rigid, jointed stage figures. The geometry is generated once and batched.
// Each vertex carries a material and a bone index. +Y up, +Z to the crowd.
function makeMachine() {
  const tau = Math.PI * 2,
    { cos, sin, abs, min, max, sqrt, hypot } = Math;
  const add = (a, b) => a.map((v, i) => v + b[i]),
    sub = (a, b) => a.map((v, i) => v - b[i]);
  const mul = (a, s) => a.map((v) => v * s);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => mul(a, 1 / max(1e-8, hypot(...a)));
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const axes = (x, y, z, t) => [...x, 0, ...y, 0, ...z, 0, ...t, 1];
  const xyz = (m, x, y, z) => [0, 1, 2].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z);
  const pos = (m, x, y, z) => add(xyz(m, x, y, z), m.slice(12, 15));
  const transform = (a, b) =>
    axes(xyz(a, ...b), xyz(a, ...b.slice(4)), xyz(a, ...b.slice(8)), pos(a, ...b.slice(12)));
  function mat(x, y, z, pitch = 0, yaw = 0, roll = 0) {
    const c = cos(pitch),
      s = sin(pitch),
      u = cos(yaw),
      v = sin(yaw),
      a = cos(roll),
      b = sin(roll);
    return axes(
      [a * u, b * u, -v],
      [a * v * s - b * c, b * v * s + a * c, u * s],
      [a * v * c + b * s, b * v * c - a * s, u * c],
      [x, y, z]
    );
  }
  function frame(a, b, z) {
    const y = unit(sub(a, b)),
      x = unit(cross(y, z));
    return axes(x, y, cross(x, y), a);
  }
  // Two-link inverse kinematics. Project the pole onto the bend plane and
  // constrain the target to a reachable distance before solving the triangle.
  function solve(a, target, pole, upper, lower) {
    const v = sub(target, a),
      axis = unit(v);
    const reach = min(upper + lower - 0.002, max(0.085, hypot(...v)));
    const along = (reach * reach + upper * upper - lower * lower) / (2 * reach);
    const bend = unit(sub(pole, mul(axis, dot(pole, axis))));
    const joint = add(a, add(mul(axis, along), mul(bend, sqrt(max(0, upper * upper - along * along)))));
    return [joint, add(a, mul(axis, reach))];
  }
  function skeleton(p, mirror = false) {
    const bones = [];
    const pelvis = mat(...p.slice(0, 6));
    bones[0] = pelvis;
    const trunk = mat(...pos(pelvis, 0, 0.135, 0), p[6], p[7], p[8]);
    bones[1] = trunk;
    bones[2] = transform(trunk, mat(0, 1.112, 0, p[9], p[10], p[11]));
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1,
        k = i * 12 + 12,
        n = 3 + i * 8;
      const hip = pos(pelvis, 0.237 * side, -0.012, 0);
      const [knee, foot] = solve(hip, [p[k], p[k + 1], p[k + 2]], [side * 0.48, 0, 1], 0.762, 0.745);
      bones[n] = frame(hip, knee, [side * 0.19, 0, 1]);
      bones[n + 1] = frame(knee, foot, [side * 0.17, 0, 1]);
      bones[n + 2] = mat(...foot, p[k + 3], p[k + 4]);
      const shoulder = pos(trunk, 0.511 * side, 0.625, 0);
      const pole = xyz(trunk, p[k + 9], p[k + 10], p[k + 11]);
      const target = add(shoulder, xyz(trunk, p[k + 5], p[k + 6], p[k + 7]));
      const [elbow, hand] = solve(shoulder, target, pole, 0.564, 0.522);
      const outside = unit(mul(cross(sub(elbow, shoulder), sub(hand, elbow)), -side));
      const armFrame = (a, b) => {
        const y = unit(sub(a, b)),
          z = unit(cross(outside, y));
        return axes(outside, y, z, a);
      };
      bones[n + 3] = armFrame(shoulder, elbow);
      bones[n + 4] = armFrame(elbow, hand);
      bones[n + 5] = transform(bones[n + 4], mat(0, -0.522, 0, -0.22 + p[k + 8] * 0.24, side * 0.26));
      bones[n + 6] = transform(bones[n + 5], mat(0, -0.14, 0, 0.12 + p[k + 8] * 1.17));
      bones[n + 7] = transform(bones[n + 6], mat(0, -0.094, 0, 0.18 + p[k + 8] * 1.16));
    }
    const result = new Float32Array(bones.flat());
    if (mirror) for (let i = 0; i < result.length; i += 4) result[i] *= -1;
    return result;
  }

  const verts = [],
    indices = [];
  let bone = 0;
  const black = 0,
    enamel = 1,
    steel = 2,
    orange = 3,
    lamp = 4,
    glass = 5,
    iron = 6,
    ice = 7,
    copper = 8;
  const vertex = (p, n, m) => {
    verts.push(...p, ...n, m, bone);
    return verts.length / 8 - 1;
  };
  const quad = (a, b, c, d) => indices.push(a, b, d, b, c, d);
  // Rounded panels. Chamfers have their own normals, leaving the central
  // faces flat for narrow hard highlights and painted instrument markings.
  function panel(x, y, z, w, h, d, r, m, pitch = 0, yaw = 0, roll = 0, steps = 1) {
    const e = [w / 2, h / 2, d / 2];
    r = min(...e, r);
    const inner = e.map((s) => s - r);
    const local = mat(x, y, z, pitch, yaw, roll);
    const size = steps * 2 + 2;
    for (let axis = 0; axis < 3; axis++)
      for (const sign of [-1, 1]) {
        const u = (axis + 1) % 3,
          v = (axis + 2) % 3;
        const coord = (axis, i) =>
          i <= steps ? -e[axis] + (r * i) / steps : e[axis] - (r * (size - 1 - i)) / steps;
        for (let j = 0; j < size; j++)
          for (let i = 0; i < size; i++) {
            const a = [0, 0, 0];
            a[axis] = sign * e[axis];
            a[u] = coord(u, i);
            a[v] = coord(v, j);
            const b = a.map((val, l) => min(inner[l], max(-inner[l], val)));
            const normal = unit(sub(a, b));
            const point = add(b, mul(normal, r));
            const k = vertex(pos(local, ...point), xyz(local, ...normal), m);
            if (i && j) quad(k - size - 1, k - size, k, k - 1);
          }
      }
  }
  // Machined rings and tubes, including a turned edge on each cap.
  function tube(a, b, r, m, steps = 12, R = r, chamfer = 0.012) {
    const v = sub(b, a),
      axis = unit(v),
      len = hypot(...v);
    const u = unit(cross(axis, abs(axis[2]) > 0.94 ? [1, 0, 0] : [0, 0, 1]));
    const w = cross(axis, u);
    const lip = min(chamfer, 0.22 * r, 0.22 * R, 0.24 * len);
    const end = vertex(b, axis, m),
      start = vertex(a, mul(axis, -1), m);
    const rings = [
      [0, r - lip, -1],
      [lip, r, 0],
      [len - lip, R, 0],
      [len, R - lip, 1],
    ];
    const base = verts.length / 8;
    for (let k = 0; k < 4; k++) {
      const [h, width, slope] = rings[k];
      for (let j = 0; j < steps; j++) {
        const t = (tau * j) / steps;
        const normal = add(mul(u, cos(t)), mul(w, sin(t)));
        vertex(
          add(add(a, mul(axis, h)), mul(normal, width)),
          slope ? mul(axis, slope) : unit(add(normal, mul(axis, (r - R) / len))),
          m
        );
        const i = base + k * steps + j,
          next = base + k * steps + ((j + 1) % steps);
        if (k) quad(i - steps, next - steps, next, i);
        if (k === 0) indices.push(start, next, i);
        if (k === 3) indices.push(end, i, next);
      }
    }
  }
  const disc = (x, y, z, r, d, m, n = 24) => tube([x, y, z - d / 2], [x, y, z + d / 2], r, m, n);
  const hub = (x, y, z, r, d, m, n = 16) => tube([x - d / 2, y, z], [x + d / 2, y, z], r, m, n);
  const collar = (y, h, r, m, n = 16, x = 0, z = 0) =>
    tube([x, y - h / 2, z], [x, y + h / 2, z], r, m, n);
  const bolt = (x, y, z, r = 0.018) => disc(x, y, z, r, 0.013, steel, 6);
  function hose(path, r, m) {
    for (let i = 1; i < path.length; i++) tube(path[i - 1], path[i], r, m, 8, r, 0.0015);
  }
  // Floating pelvic yoke, belt, lower spine and harness.
  panel(0, 0, 0, 0.63, 0.235, 0.354, 0.058, iron);
  panel(0, 0.026, 0.148, 0.49, 0.164, 0.132, 0.029, black);
  panel(0, 0.026, 0.22, 0.21, 0.115, 0.03, 0.012, orange);
  for (let k = -2; k <= 2; k++)
    panel(k * 0.035, 0.024, 0.237, 0.013, 0.067, 0.012, 0.005, black, 0, 0, -0.27);
  for (const s of [-1, 1]) {
    hub(s * 0.301, -0.035, 0, 0.139, 0.096, steel);
    hub(s * 0.351, -0.035, 0, 0.108, 0.022, black);
    panel(s * 0.245, 0.056, 0.183, 0.091, 0.11, 0.056, 0.014, enamel);
  }
  bone = 1;
  for (let j = 0; j < 5; j++)
    collar(0.016 + 0.061 * j, 0.058, 0.182 + j * 0.012, j % 2 ? steel : iron, 22);
  for (const s of [-1, 1]) {
    tube([s * 0.14, 0, 0.115], [s * 0.27, 0.345, 0.115], 0.039, copper);
    tube([s * 0.16, 0.07, 0.116], [s * 0.248, 0.29, 0.116], 0.046, black);
    hose(
      [
        [s * 0.19, 0.01, -0.04],
        [s * 0.265, 0.076, -0.084],
        [s * 0.34, 0.27, -0.11],
        [s * 0.31, 0.455, -0.15],
      ],
      0.029,
      orange
    );
    panel(s * 0.335, 0.53, -0.214, 0.172, 0.51, 0.193, 0.054, iron, 0.07, 0, s * 0.14);
    panel(s * 0.348, 0.53, -0.302, 0.115, 0.411, 0.069, 0.023, orange);
  }
  panel(0, 0.503, -0.018, 0.757, 0.53, 0.446, 0.113, black, 0, 0, 0, 2);
  panel(0, 0.458, 0.053, 0.695, 0.414, 0.409, 0.09, enamel);
  panel(0, 0.643, 0.118, 0.818, 0.244, 0.292, 0.061, enamel, 0, 0, 0, 2);
  for (const s of [-1, 1]) {
    panel(s * 0.332, 0.47, 0.216, 0.118, 0.242, 0.112, 0.026, iron, 0, s * 0.27, -s * 0.2);
    panel(s * 0.296, 0.627, 0.266, 0.149, 0.061, 0.027, 0.009, black);
    for (let i = 0; i < 5; i++)
      panel(s * (0.243 + i * 0.026), 0.628, 0.282, 0.012, 0.039, 0.012, 0.004, i < 3 ? lamp : orange);
    for (let j = 0; j < 3; j++)
      panel(s * 0.267, 0.323 + 0.035 * j, 0.253, 0.086, 0.016, 0.018, 0.006, black, 0, 0, s * 0.24);
    bolt(s * 0.367, 0.702, 0.244);
    bolt(s * 0.341, 0.51, 0.279);
    hub(s * 0.429, 0.626, 0, 0.127, 0.252, iron);
  }
  // The chest is a coaxial speaker, with retaining bolts and a copper cone.
  disc(0, 0.509, 0.254, 0.245, 0.09, black, 36);
  disc(0, 0.509, 0.304, 0.223, 0.037, steel, 36);
  disc(0, 0.509, 0.328, 0.2, 0.025, iron, 36);
  disc(0, 0.509, 0.347, 0.17, 0.025, lamp, 36);
  disc(0, 0.509, 0.359, 0.151, 0.02, black, 36);
  disc(0, 0.509, 0.368, 0.12, 0.024, copper, 32);
  disc(0, 0.509, 0.384, 0.093, 0.019, glass, 32);
  disc(0, 0.509, 0.395, 0.038, 0.019, ice, 24);
  for (let i = 0; i < 12; i++) {
    const t = (i * tau) / 12;
    disc(0.212 * cos(t), 0.509 + 0.212 * sin(t), 0.327, 0.009, 0.009, black, 8);
  }
  collar(0.798, 0.18, 0.135, black, 24);
  for (let i = 0; i < 3; i++) collar(0.75 + 0.056 * i, 0.033, 0.146, steel, 24);

  // Bone porcelain shell, wraparound visor, radio ear cups and luminous irises.
  bone = 2;
  panel(0, 0.016, -0.024, 0.71, 0.535, 0.548, 0.172, enamel, 0, 0, 0, 4);
  panel(0, 0.024, 0.123, 0.71, 0.373, 0.415, 0.143, iron, 0, 0, 0, 4);
  panel(0, 0.023, 0.158, 0.691, 0.332, 0.382, 0.133, glass, 0, 0, 0, 5);
  panel(0, 0.218, 0.048, 0.646, 0.085, 0.343, 0.041, enamel, -0.17, 0, 0, 2);
  panel(0, -0.185, 0.143, 0.465, 0.143, 0.232, 0.056, enamel, 0.08, 0, 0, 2);
  panel(0, -0.194, 0.261, 0.227, 0.075, 0.026, 0.013, black);
  for (let i = -3; i <= 3; i++) panel(0.027 * i, -0.192, 0.277, 0.011, 0.044, 0.009, 0.003, steel);
  panel(0, 0.25, 0.19, 0.087, 0.033, 0.068, 0.012, orange);
  for (const s of [-1, 1]) {
    const x = s * 0.133;
    disc(x, 0.037, 0.347, 0.096, 0.018, black, 36);
    disc(x, 0.037, 0.358, 0.08, 0.012, copper, 32);
    disc(x, 0.037, 0.365, 0.071, 0.011, lamp, 32);
    disc(x, 0.037, 0.371, 0.054, 0.008, glass, 28);
    disc(x, 0.037, 0.377, 0.032, 0.011, lamp, 24);
    disc(x, 0.037, 0.386, 0.017, 0.007, ice, 20);
    hub(s * 0.341, 0.012, -0.039, 0.213, 0.088, iron, 28);
    hub(s * 0.387, 0.012, -0.039, 0.176, 0.057, steel, 28);
    hub(s * 0.413, 0.012, -0.039, 0.154, 0.034, orange, 28);
    hub(s * 0.435, 0.012, -0.039, 0.101, 0.027, black, 24);
    hub(s * 0.451, 0.012, -0.039, 0.066, 0.013, lamp, 24);
    for (let j = 0; j < 3; j++)
      panel(s * (0.197 + j * 0.022), -0.167, 0.255, 0.011, 0.046, 0.017, 0.004, iron, 0, 0, -s * 0.2);
    hose(
      [
        [s * 0.383, -0.07, -0.09],
        [s * 0.343, -0.185, -0.197],
        [s * 0.22, -0.237, -0.172],
        [s * 0.125, -0.243, -0.064],
      ],
      0.018,
      copper
    );
  }
  for (let j = 0; j < 2; j++) {
    const s = j * 2 - 1,
      n = 3 + j * 8;
    // Thigh, shock absorbers and kneecap.
    bone = n;
    collar(-0.295, 0.529, 0.127, black);
    tube([0, -0.126, 0], [0, -0.536, 0], 0.17, enamel, 20, 0.14, 0.037);
    collar(-0.239, 0.054, 0.166, orange, 20);
    collar(-0.55, 0.041, 0.14, steel);
    collar(-0.645, 0.193, 0.088, steel);
    panel(s * 0.109, -0.349, 0.076, 0.064, 0.369, 0.109, 0.024, iron, 0, 0, -s * 0.065);
    tube([s * 0.113, -0.423, -0.076], [s * 0.092, -0.741, -0.055], 0.026, copper);
    bone = n + 1;
    hub(0, 0, 0, 0.133, 0.3, iron);
    hub(s * 0.156, 0, 0, 0.094, 0.035, steel);
    hub(s * 0.179, 0, 0, 0.063, 0.017, orange);
    panel(0, -0.018, 0.124, 0.208, 0.205, 0.099, 0.042, enamel);
    collar(-0.369, 0.545, 0.109, black);
    tube([0, -0.14, 0], [0, -0.57, 0.013], 0.15, enamel, 16, 0.114, 0.021);
    panel(0, -0.33, 0.115, 0.104, 0.326, 0.059, 0.022, iron, 0.051);
    panel(0, -0.315, 0.147, 0.034, 0.189, 0.014, 0.006, lamp);
    for (let k = 0; k < 3; k++) collar(-0.591 - k * 0.048, 0.033, 0.112, k === 0 ? orange : steel);
    bone = n + 2;
    hub(0, 0, 0, 0.1, 0.291, iron);
    panel(0, -0.137, 0.087, 0.345, 0.1, 0.546, 0.039, black);
    panel(0, -0.054, 0.099, 0.313, 0.153, 0.495, 0.061, enamel, -0.067);
    panel(0, -0.082, 0.302, 0.317, 0.103, 0.123, 0.034, iron);
    panel(0, -0.091, 0.364, 0.194, 0.023, 0.009, 0.004, orange);
    panel(0, 0.007, -0.075, 0.292, 0.142, 0.19, 0.039, orange);
    // Upper arm, drive shafts, socket and bracer.
    bone = n + 3;
    collar(-0.29, 0.49, 0.108, black);
    collar(-0.33, 0.217, 0.132, steel);
    collar(-0.417, 0.058, 0.138, orange);
    panel(0, -0.064, 0, 0.377, 0.364, 0.397, 0.132, enamel, 0, 0, 0, 2);
    hub(s * 0.165, -0.062, 0.005, 0.135, 0.074, steel);
    hub(s * 0.207, -0.062, 0.005, 0.109, 0.026, black);
    hub(s * 0.22, -0.062, 0.005, 0.078, 0.016, orange);
    panel(0, -0.117, 0.19, 0.165, 0.044, 0.027, 0.012, iron);
    for (const k of [-1, 1]) tube([0.083 * k, -0.2, -0.075], [0.081 * k, -0.514, -0.06], 0.025, copper);
    bone = n + 4;
    hub(0, 0, 0, 0.115, 0.262, iron);
    hub(s * 0.136, 0, 0, 0.079, 0.023, steel);
    hub(s * 0.152, 0, 0, 0.041, 0.015, lamp);
    collar(-0.283, 0.419, 0.09, black);
    tube([0, -0.118, 0], [0, -0.415, 0], 0.154, enamel, 18, 0.112, 0.027);
    panel(0, -0.24, 0.125, 0.129, 0.234, 0.056, 0.02, iron, 0.1);
    for (let i = 0; i < 3; i++)
      panel(0, -0.18 - i * 0.044, 0.16 - i * 0.004, 0.085, 0.017, 0.016, 0.007, i ? steel : lamp);
    collar(-0.415, 0.056, 0.125, orange);
    collar(-0.486, 0.079, 0.088, steel);
    // Palm, thumb and the separate proximal and distal finger banks.
    bone = n + 5;
    panel(0, -0.075, 0, 0.214, 0.159, 0.112, 0.041, black);
    panel(0, -0.077, 0.044, 0.175, 0.124, 0.057, 0.024, enamel);
    panel(-s * 0.116, -0.094, -0.057, 0.069, 0.111, 0.075, 0.029, 0.0, 0.32, 0, -s * 0.49);
    tube([-s * 0.13, -0.12, -0.07], [-s * 0.119, -0.18, -0.129], 0.034, steel, 10);
    for (let f = 0; f < 4; f++) {
      const x = (f - 1.5) * 0.053 * s;
      bone = n + 6;
      panel(x, -0.047, 0, 0.048, 0.085, 0.058, 0.017, steel);
      hub(x, -0.003, 0, 0.028, 0.05, iron, 8);
      bone = n + 7;
      const len = [0.093, 0.101, 0.092, 0.073][f];
      panel(x, -len * 0.51, -0.008, 0.044, len, 0.052, 0.016, iron, 0.18);
      panel(x, -len + 0.01, -0.013, 0.044, 0.038, 0.049, 0.012, enamel, 0.2);
    }
  }
  return { vertices: new Float32Array(verts), indices: new Uint32Array(indices), skeleton };
}
