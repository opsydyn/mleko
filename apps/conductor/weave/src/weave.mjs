// The Wasm mesh is borrowed until the next render. Edits can grow linear
// memory, so every exported view is reacquired before it is read.
export function createWeave(wasm) {
  const N = 288,
    words = 291,
    capacity = N * 144 * 4;
  const settings = wasm.blood_alloc(words * 8, 16) >>> 0;
  const angles = wasm.blood_alloc(N * 16 * 8, 16) >>> 0;
  const mesh = wasm.blood_alloc(capacity * 4, 16) >>> 0;
  const edges = wasm.blood_alloc(2 * 38400 * 4, 16) >>> 0;
  if (!settings || !angles || !mesh || !edges) throw Error('Insufficient memory for the fabric');
  function shape(plan, passage, mode) {
    const data = new Float64Array(words);
    const midOn = mode !== 'side',
      sideOn = mode !== 'mono';
    const mid = midOn ? passage.power[2] : 0,
      side = sideOn ? passage.power[3] : 0;
    const total = passage.power[2] + passage.power[3];
    let norm = 0;
    for (const e of passage.env) norm = Math.max(norm, Math.hypot(e[2], e[3]));
    const mag = (source, m, s) =>
      source === 'midEnergy' ? m : source === 'sideEnergy' ? s : Math.hypot(m, s);
    if (norm > 0 && total > 0) {
      passage.env.forEach((v, i) => {
        const m = midOn ? v[2] / norm : 0,
          s = sideOn ? v[3] / norm : 0;
        data[i * 3] = mag(plan.fold, m, s);
        data[i * 3 + 1] = mag(plan.width, m, s);
        data[i * 3 + 2] = Math.hypot(m, s);
      });
      data[288] = Math.min(1, mag(plan.width, Math.sqrt(mid / total), Math.sqrt(side / total)));
    }
    const front = total > 0 ? Math.min(1, Math.sqrt(mid / total) * 1.1) : 0;
    const back = total > 0 ? Math.min(1, Math.sqrt(side / total) * 4.5) : 0;
    return { data, front, back };
  }
  function draw(data, threads, pulse = 0, motion = true) {
    if (data.length !== words || !Number.isInteger(threads) || threads < 24 || threads > 144)
      throw Error('Invalid weave dimensions');
    const view = new Float64Array(wasm.memory.buffer, settings, words);
    view.set(data);
    view[289] = motion ? 1 : 0;
    view[290] = pulse;
    const vertices = wasm.mleko_weave(settings, words, threads, angles, N * 16, mesh, capacity);
    if (vertices !== threads * N) throw Error('The weave did not render');
    return new Float32Array(wasm.memory.buffer, mesh, vertices * 4);
  }
  function fade(out, count) {
    const n = Math.min(count, Math.floor(out.length / 2));
    if (n === 0) return;
    if (!Number.isInteger(n) || n < 0 || n > 38400) throw Error('Invalid edge length');
    // Only copy the two short edges across the Wasm boundary.
    const scratch = new Float32Array(wasm.memory.buffer, edges, n * 2);
    scratch.set(out.subarray(0, n));
    scratch.set(out.subarray(-n), n);
    if (wasm.mleko_fade(edges, n * 2, n) !== n) throw Error('Invalid edge fade');
    out.set(scratch.subarray(0, n));
    out.set(scratch.subarray(n), out.length - n);
  }
  return { shape, draw, fade, columns: N };
}
