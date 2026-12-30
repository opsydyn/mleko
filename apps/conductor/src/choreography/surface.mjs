// A stable surface address for each particle, even for dissimilar topologies.
// Sample proportional to triangle area in a reference pose, then recursively
// divide both shapes along the same axes. Nearby ranks travel as neighbours.
// Store local points and joint IDs so the destination can keep dancing.
export function sampleSurface(mesh, pose, actor = 3, count = 49152) {
  const { vertices: v, indices } = mesh;
  const xyz = new Float32Array((v.length / 8) * 3);
  const cdf = new Float64Array(indices.length / 3);
  const part = (i) => (actor === 1 ? v[i * 8 + 7] + 1 : v[i * 8 + 7]);
  const world = (array, j, x, y, z, id) => {
    const p = id * 16;
    for (let k = 0; k < 3; k++)
      array[j + k] =
        pose[p + k] * x + pose[p + k + 4] * y + pose[p + k + 8] * z + pose[p + 3 + 4 * k];
  };
  for (let i = 0; i < v.length / 8; i++)
    world(xyz, 3 * i, v[8 * i], v[8 * i + 1], v[8 * i + 2], part(i));
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const x = xyz[b] - xyz[a],
      y = xyz[b + 1] - xyz[a + 1],
      z = xyz[b + 2] - xyz[a + 2];
    const l = xyz[c] - xyz[a],
      m = xyz[c + 1] - xyz[a + 1],
      n = xyz[c + 2] - xyz[a + 2];
    sum += Math.hypot(y * n - z * m, z * l - x * n, x * m - y * l);
    cdf[i / 3] = sum;
  }
  // An entity may intentionally start at zero scale and grow into view.
  if (sum === 0) for (let k = 0; k < cdf.length; k++) cdf[k] = ++sum;
  const local = new Float32Array(4 * count),
    posed = new Float32Array(3 * count);
  const order = new Uint32Array(count);
  let tri = 0;
  for (let i = 0; i < count; i++) {
    const rank = ((i + 0.5) * sum) / count;
    while (tri + 1 < cdf.length && rank > cdf[tri]) tri++;
    const a = indices[3 * tri],
      b = indices[3 * tri + 1],
      c = indices[3 * tri + 2];
    const u = Math.sqrt(((i + 0.5) * 0.7548776662) % 1),
      w = u * (((i + 0.5) * 0.569840291) % 1);
    const j = i * 4;
    for (let k = 0; k < 3; k++)
      local[j + k] = v[8 * a + k] * (1 - u) + v[8 * b + k] * (u - w) + v[8 * c + k] * w;
    local[j + 3] = part(a);
    world(posed, 3 * i, local[j], local[j + 1], local[j + 2], local[j + 3]);
    order[i] = i;
  }
  function partition(start, end, axis) {
    order.subarray(start, end).sort((a, b) => posed[3 * a + axis] - posed[3 * b + axis]);
    if (end - start <= 32) return;
    const mid = (start + end) >> 1;
    partition(start, mid, (axis + 1) % 3);
    partition(mid, end, (axis + 1) % 3);
  }
  partition(0, count, 0);
  const samples = new Float32Array(local.length);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 4; k++) samples[i * 4 + k] = local[order[i] * 4 + k];
  return samples;
}
