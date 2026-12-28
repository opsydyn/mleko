// Specialize an already validated composite program to a four-pixel Wasm loop.
// No source text, arbitrary addresses, calls or control flow come from the
// score. The loop borrows Blood's linear memory for the duration of one draw.
export function compileMilkSIMD(
  wasm,
  code,
  constants,
  registerCount,
  uniformCount,
  ops,
  arity,
  planeCount
) {
  if (!wasm.mleko_shader_math) return null;
  const end = code.length - 3;
  const literal = new Map(Array.from(constants, ([v, id]) => [id, v]));
  const defs = new Map();
  for (let i = 2; i < end; i += 5) defs.set(code[i + 1], i);
  // A common display transfer can be fused into the final byte pack.
  // Limit this to clamped inputs and exponents where quantizing to a
  // sixteen-bit curve index introduces less than half an output level.
  let rgb = Array.from(code.slice(end));
  const result = rgb.map((r) => defs.get(r));
  const exponent = literal.get(code[result[0] + 3]);
  const gamma =
    exponent >= 0.75 &&
    exponent <= 4 &&
    result.every(
      (i) =>
        ops[code[i]] === 'pow' &&
        literal.get(code[i + 3]) === exponent &&
        ops[code[defs.get(code[i + 2])]] === 'saturate'
    )
      ? exponent
      : null;
  if (gamma) rgb = result.map((i) => code[i + 2]);
  // The byte pack already clamps channels when gamma is absent.
  else rgb = result.map((i, j) => (ops[code[i]] === 'saturate' ? code[i + 2] : rgb[j]));
  const used = new Set(rgb);
  const live = new Set();
  // A one-ulp approximation can flip a full channel before a threshold
  // or wrap, or amplify into visible streaks in nested oscillators. Trace
  // those inputs back to their math operations for the scalar Blood result.
  const precise = new Set();
  const sensitive = new Set([
    'step',
    'sign',
    'floor',
    'ceil',
    'frac',
    'atan2',
    'sin',
    'cos',
    'tan',
    'log',
  ]);
  // Avoid expanding a long chain of transcendental calls into an expensive
  // full-screen program. Retain the scalar VM budget for those shaders.
  let special = 0;
  const samplers = new Set();
  for (let i = end - 5; i >= 2; i -= 5) {
    const op = code[i],
      d = code[i + 1];
    if (!used.has(d) && !(op >= 24 && [1, 2, 3].some((j) => used.has(d + j)))) continue;
    // Point and linear filters agree at texel centres. Arbitrary coordinates,
    // mip chains and the warp stage remain on the general Blood interpreter.
    if (op >= 24 && (op > 28 || code[i + 2] !== 0 || code[i + 3] !== 1)) return null;
    if (['sin', 'cos', 'exp', 'pow', 'atan2', 'tan', 'log'].includes(ops[op]) && ++special > 16)
      return null;
    if (op >= 24) samplers.add(op);
    live.add(i);
    const exact = precise.has(d) || sensitive.has(ops[op]);
    for (let j = 0; j < (arity[op] ?? 2); j++) {
      const arg = code[i + 2 + j];
      used.add(arg);
      if (exact || (ops[op] === '/' && j === 1)) precise.add(arg);
    }
  }

  // Locate per-pixel fields that are independent of time, sound and textures.
  const isFixed = new Set([0, 1, ...literal.keys()]);
  for (let i = 4 + uniformCount - 8; i < 4 + uniformCount; i++) isFixed.add(i);
  const cost = new Map();
  const inputs = (i) => Array.from(code.subarray(i + 2, i + 2 + (arity[code[i]] ?? 2)));
  for (let i = 2; i < end; i += 5) {
    if (!live.has(i) || code[i] >= 24 || !inputs(i).every((r) => isFixed.has(r))) continue;
    const d = code[i + 1];
    isFixed.add(d);
    if (i >= 2 + code[1]) {
      const weight = { sin: 20, cos: 20, exp: 16, smoothstep: 7, sqrt: 3, '/': 3 };
      cost.set(
        d,
        (weight[ops[code[i]]] ?? 1) + inputs(i).reduce((s, r) => s + (cost.get(r) ?? 0), 0)
      );
    }
  }
  const candidates = new Set();
  for (let i = 2 + code[1]; i < end; i += 5)
    if (live.has(i) && !isFixed.has(code[i + 1]))
      for (const r of inputs(i)) if (cost.has(r)) candidates.add(r);
  // If several channels share an expensive term, store that term once.
  const refs = new Map();
  for (const d of candidates)
    for (const r of inputs(defs.get(d))) if (cost.has(r)) refs.set(r, (refs.get(r) ?? 0) + 1);
  const fields = new Set();
  for (const d of candidates) {
    const shared = inputs(defs.get(d)).find(
      (r) => refs.get(r) > 1 && cost.get(r) >= cost.get(d) - 1
    );
    if (cost.get(d) >= 10) fields.add(shared ?? d);
  }
  // The estimate only chooses which planes to retain. Recompute any
  // uncached dependencies normally, including expressions also used by
  // dynamic outputs. Only the expensive static fields cross frame boundaries.
  const slots = [...fields].sort((a, b) => cost.get(b) - cost.get(a)).slice(0, planeCount);
  const still = new Set();
  const required = new Set(rgb);
  const setup = new Set(slots);
  for (let i = end - 5; i >= 2 + code[1]; i -= 5) {
    if (!live.has(i)) continue;
    const d = code[i + 1];
    if (setup.has(d)) {
      still.add(i);
      for (const r of inputs(i)) setup.add(r);
    }
    if (code[i] < 24 && (slots.includes(d) || !required.has(d))) live.delete(i);
    else for (const r of inputs(i)) required.add(r);
  }

  // The row scheduler already hoists y-only expressions. A shader can
  // also have expensive x-only work that depends on the current sound
  // or time, so it cannot use the static planes. Cache the results feeding
  // the rest of the pixel program for this frame only, once per band.
  // Never borrow a plane that the cross-frame cache needs.
  const columns = new Set();
  const lines = [];
  if (slots.length < planeCount) {
    const horizontal = new Set([0, ...literal.keys()]);
    for (let i = 4; i < 4 + uniformCount; i++) horizontal.add(i);
    for (let i = 2; i < 2 + code[0]; i += 5) horizontal.add(code[i + 1]);
    const edge = new Set(rgb);
    let expensive = false;
    for (let i = 2 + code[1]; i < end; i += 5) {
      if (!live.has(i)) continue;
      const args = inputs(i);
      if (code[i] < 24 && args.every((id) => horizontal.has(id))) {
        columns.add(i);
        horizontal.add(code[i + 1]);
        if (['sin', 'cos', 'exp', 'pow', 'atan2', 'tan', 'log'].includes(ops[code[i]]))
          expensive = true;
      } else {
        for (const id of args) edge.add(id);
      }
    }
    if (expensive) {
      for (const i of columns) if (edge.has(code[i + 1])) lines.push(code[i + 1]);
      // Keep the scratch and generated instruction costs bounded.
      if (lines.length > 16) lines.length = 0;
      if (lines.length) for (const i of columns) live.delete(i);
    }
  }

  // Some costly periodic functions only see the row through a clamp,
  // floor or step. Cache one such result across consecutive equal rows.
  // Admit a short expression with one row-varying input and no samplers,
  // and do not move any intermediate shared by a different expression.
  let repeated;
  if (slots.length < planeCount) {
    const rowOps = new Set(['min', 'max', 'clamp', 'saturate', 'floor', 'ceil', 'step']);
    const uses = new Map(rgb.map((id) => [id, 1]));
    for (const i of live) for (const id of inputs(i)) uses.set(id, (uses.get(id) || 0) + 1);
    for (let i = 2 + code[1]; i < end; i += 5) {
      if (!live.has(i) || !['sin', 'cos', 'exp', 'pow', 'tan'].includes(ops[code[i]])) continue;
      const seen = new Set([i]);
      let source;
      function visit(id) {
        const j = defs.get(id);
        if (j === undefined)
          return id === 0 || literal.has(id) || (id >= 4 && id < 4 + uniformCount);
        if (j < 2 + code[0] || lines.includes(id)) return true;
        if (j < 2 + code[1]) {
          if (!rowOps.has(ops[code[j]]) || (source !== undefined && source !== id)) return false;
          source = id;
          return true;
        }
        if (!live.has(j) || code[j] >= 24 || uses.get(id) !== 1 || seen.size >= 10) return false;
        seen.add(j);
        return inputs(j).every(visit);
      }
      if (!inputs(i).every(visit) || source === undefined) continue;
      repeated = { source, seen, out: code[i + 1] };
      for (const j of seen) live.delete(j);
      break;
    }
  }

  // Binary encoding helpers. Only non-negative lengths, indices and small
  // i32 constants are needed. All other constants are IEEE-754 lanes.
  const u = (n) => (n < 128 ? [n] : [128 | (n & 127), ...u(n >>> 7)]);
  const section = (id, data) => [id, ...u(data.length), ...data];
  const get = (n) => [0x20, ...u(n)],
    set = (n) => [0x21, ...u(n)],
    tee = (n) => [0x22, ...u(n)];
  const int = (n) => [0x41, n]; // 0..63, a single signed LEB128 byte
  const opaque = [0x41, 0x80, 0x80, 0x80, 0x78]; // i32.const -16777216
  const simd = (n) => [0xfd, ...u(n)];
  const vec = (arr) => [...simd(12), ...new Uint8Array(arr.buffer)];
  // Repeated four-lane constants can cost several instructions each.
  // Reserve only scratch registers after the input uniforms for splats.
  // If the program has too few scratch words, inline constants as usual.
  const bank = new Map(),
    poolStart = 4 + uniformCount;
  function bits(n) {
    if (!n || (!bank.has(n) && bank.size >= registerCount - poolStart))
      return vec(new Uint32Array(4).fill(n));
    if (!bank.has(n)) bank.set(n, bank.size);
    return [...get(regs), ...simd(9), 2, ...u(4 * (poolStart + bank.get(n)))];
  }
  const f = (n) => bits(new Uint32Array(new Float32Array([n]).buffer)[0]);
  const add = simd(228),
    sub = simd(229),
    mul = simd(230),
    div = simd(231);
  const min = simd(234),
    max = simd(235),
    abs = simd(224),
    floor = simd(104);
  const nearest = simd(106),
    and = simd(78),
    or = simd(80);
  const trunc = simd(248),
    toFloat = simd(250),
    shl = simd(171);

  // Blood min/max keep the numeric operand if just one is NaN. SIMD
  // pseudo-min/max keep the left operand in unordered comparisons, so
  // explicitly choose the right when the left fails its own equality.
  const numeric = (a, b, op) => [...a, ...b, ...op, ...b, ...a, ...a, ...simd(65), ...simd(82)];
  const load = (ptr) => [...get(ptr), ...get(offset), 0x6a, ...simd(0), 0, 0];
  const splat = (n) => [...get(n), 0xb3, ...simd(19)]; // i32 -> f32 -> f32x4
  // A worker can render a contiguous band in private, tightly packed memory.
  // Compute UVs with the global y, all byte offsets with the local y.
  // Eleven i32 arguments, four loop locals, then v128 temporaries and SSA.
  const W = 0,
    H = 1,
    regs = 2,
    image = 3,
    blur = 4,
    out = 5,
    curve = 6,
    cache = 7,
    dirty = 8,
    firstRow = 9,
    rows = 10,
    x = 11,
    y = 12,
    offset = 13,
    stride = 14;
  const tmp = 15,
    t = 16,
    z = 17,
    k = 18,
    base = 19;
  // Adding 1.5 * 2^23 rounds values with magnitude below 2^22
  // to nearest-even integers. Their low bits are the two's complement
  // residue added to 0x4b400000, exact for our small bounded arguments.
  const zero = f(0),
    one = f(1),
    half = f(0.5),
    bias = f(12582912);
  const reg = (i) => get(base + i);
  const body = [];
  const emit = (...parts) => {
    for (const p of parts) body.push(...p);
  };
  const scalar = (op, a, b) => {
    // Use the original Blood scalar functions for infrequent operations,
    // unrestricted pow and large angles. No JS transition in the loop.
    for (let j = 0; j < 4; j++) {
      emit(int(op), a, simd(31), [j], b, simd(31), [j], [0x10, 0]);
      if (j === 0) emit(simd(19));
      else emit(simd(32), [j]);
    }
  };
  function horner(v, coeffs) {
    emit(f(coeffs.pop()));
    while (coeffs.length) emit(get(v), mul, f(coeffs.pop()), add);
  }
  // Vector translation of Blood 0.0.19 std/math/trig.blood for hard edges.
  // Copyright (c) 2026 Anomaly, MIT, see licenses/blood/LICENSE. Preserve
  // the Cephes reduction, Taylor grouping and every f32 rounding boundary.
  // Unlike the fast smooth-colour approximation this can feed step/frac.
  function exactTrig(op, a) {
    emit(a, abs, f(8192), simd(68), simd(83), [0x04, 0x7b]);
    scalar(op, a, zero);
    emit([0x05]);
    // q = nearest quarter turn, ties away from zero. Keep both integer
    // bits for selecting the quadrant and a float copy for reduction.
    emit(
      a,
      f(0.63661977),
      mul,
      a,
      bits(0x80000000),
      and,
      half,
      or,
      add,
      simd(105), // f32x4.trunc
      zero,
      add, // canonicalise -0 as the original integer conversion did
      tee(tmp),
      bias,
      add,
      set(k)
    );
    emit(
      a,
      get(tmp),
      f(1.5703125),
      mul,
      sub,
      get(tmp),
      f(0.0004837512969970703125),
      mul,
      sub,
      get(tmp),
      f(0.00000007549789954891882),
      mul,
      sub,
      tee(t),
      get(t),
      mul,
      set(z)
    );
    if (ops[op] === 'cos') emit(get(k), bits(1), simd(174), set(k));
    // Both polynomial kernels share z = r*r. Select cos for odd q.
    emit(
      one,
      get(z),
      get(z),
      get(z),
      mul,
      get(z),
      f(0.000024801587),
      get(z),
      f(0.00000027557319),
      mul,
      sub,
      mul,
      f(0.0013888889),
      sub,
      mul,
      get(z),
      f(0.041666668),
      mul,
      half,
      sub,
      add,
      mul,
      add
    );
    emit(
      get(t),
      get(t),
      get(z),
      mul,
      get(z),
      get(z),
      mul,
      get(z),
      f(0.0000027557319),
      mul,
      f(0.0001984127),
      sub,
      mul,
      get(z),
      f(0.0083333333),
      mul,
      f(0.16666667),
      sub,
      add,
      mul,
      add
    );
    emit(
      get(k),
      int(31),
      shl,
      int(31),
      simd(172),
      simd(82),
      get(k),
      bits(2),
      and,
      int(30),
      shl,
      simd(81),
      [0x0b]
    );
  }
  function sine(op, a) {
    // Split tau keeps the low bits of the phase after range reduction.
    emit(a, abs, f(8192), simd(68), simd(83), [0x04, 0x7b]); // any |x| > 8192
    scalar(op, a, zero);
    emit(
      [0x05],
      a,
      f(1 / (2 * Math.PI)),
      mul,
      nearest,
      set(k),
      a,
      get(k),
      f(6.28125),
      mul,
      sub,
      get(k),
      f(2 * Math.PI - 6.28125),
      mul,
      sub
    );
    if (ops[op] === 'cos') emit(abs, set(t), f(Math.PI / 2), get(t), sub);
    // Fold to [-pi/2, pi/2] without subtracting tiny phases from pi/2.
    else emit(tee(t), f(Math.PI), get(t), sub, min, f(-Math.PI), get(t), sub, max);
    emit(tee(t), get(t), mul, set(z));
    horner(z, [1, -1 / 6, 1 / 120, -1 / 5040, 1 / 362880, -1 / 39916800]);
    emit(get(t), mul, [0x0b]);
  }
  // 2^x = construct the exponent bits times exp((x-round(x))*ln(2)).
  // Fall back to Blood outside the normal range to preserve extreme values.
  function exp2(op, a, b) {
    emit(tee(t), abs, f(126), simd(68), simd(83), [0x04, 0x7b]);
    scalar(op, a, b);
    emit(
      [0x05],
      get(t),
      bias,
      add,
      set(k),
      get(t),
      get(k),
      bias,
      sub,
      sub,
      f(Math.LN2),
      mul,
      set(z)
    );
    horner(z, [1, 1, 1 / 2, 1 / 6, 1 / 24, 1 / 120, 1 / 720]);
    // Shift away the bias. Add k to the exponent field of 1.0.
    emit(get(k), int(23), shl, one, simd(174), mul, [0x0b]);
  }
  function power(op, a, b, exponent) {
    if (Number.isInteger(exponent) && exponent >= 1 && exponent <= 16) {
      // Constant integer powers by squaring, without rounding via logarithms.
      emit(a, set(t));
      for (let n = exponent, started = false; n; n >>= 1) {
        if (n & 1) {
          emit(get(t));
          if (started) emit(mul);
          started = true;
        }
        if (n > 1) emit(get(t), get(t), mul, set(t));
      }
    } else scalar(op, a, b);
  }

  // Defer unpacking a texture until some arithmetic reads a channel.
  // This avoids spilling all six sampled vectors across complex shading.
  const samples = new Map();
  for (const i of live)
    if (code[i] >= 24) {
      for (let j = 0; j < 4; j++) samples.set(code[i + 1] + j, i);
    }
  function unpack(ids) {
    for (const id of ids) {
      const i = samples.get(id);
      if (i === undefined) continue;
      const d = code[i + 1];
      for (let j = 0; j < 4; j++) samples.delete(d + j);
      emit(load(code[i] === 25 ? blur : image), set(tmp));
      for (let j = 0; j < 4; j++)
        if (used.has(d + j)) {
          // Select one byte per pixel and zero the high three bytes.
          const lanes = [j, 16, 16, 16, j + 4, 16, 16, 16, j + 8, 16, 16, 16, j + 12, 16, 16, 16];
          emit(get(tmp), zero, simd(13), lanes, toFloat, f(1 / 255), mul, set(base + d + j));
        }
    }
  }
  function range(start, stop, mask = live) {
    for (let i = start; i < stop; i += 5) {
      if (!mask.has(i)) continue;
      const op = code[i],
        d = code[i + 1];
      if (op >= 24) continue;
      if (samples.size) unpack(inputs(i));
      const a = reg(code[i + 2]),
        b = reg(code[i + 3]),
        c = reg(code[i + 4]);
      switch (ops[op]) {
        case '+':
          emit(a, b, add);
          break;
        case '-':
          emit(a, b, sub);
          break;
        case '*':
          if (literal.get(code[i + 2]) === 1) emit(b);
          else if (literal.get(code[i + 3]) === 1) emit(a);
          else emit(a, b, mul);
          break;
        case '/':
          emit(a, b, div);
          break;
        case 'saturate':
          emit(zero, a, max, one, min);
          break;
        case 'lerp':
          emit(a, b, a, sub, c, mul, add);
          break;
        case 'smoothstep':
          emit(
            zero,
            c,
            a,
            sub,
            b,
            a,
            sub,
            div,
            max,
            one,
            min,
            tee(t),
            get(t),
            mul,
            f(3),
            f(2),
            get(t),
            mul,
            sub,
            mul
          );
          break;
        case 'step':
          // Blood implements step as !(b < a), including unordered lanes.
          emit(b, a, simd(67), simd(77), one, and);
          break;
        case 'min':
          emit(numeric(a, b, min));
          break;
        case 'max':
          emit(numeric(a, b, max));
          break;
        case 'pow':
          if (precise.has(d)) scalar(op, a, b);
          else power(op, a, b, literal.get(code[i + 3]));
          break;
        case 'abs':
          emit(a, abs);
          break;
        case 'sin':
        case 'cos':
          if (precise.has(d)) exactTrig(op, a);
          else sine(op, a);
          break;
        case 'exp':
          if (precise.has(d)) scalar(op, a, zero);
          else {
            emit(a, f(Math.LOG2E), mul);
            exp2(op, a, zero);
          }
          break;
        case 'sqrt':
          emit(a, simd(227));
          break;
        case 'frac':
          emit(a, a, floor, sub);
          break;
        case 'floor':
          emit(a, floor);
          break;
        case 'clamp':
          emit(numeric(c, a, min), set(t), numeric(b, get(t), max));
          break;
        case 'ceil':
          emit(a, simd(103));
          break;
        default:
          scalar(op, a, b);
      }
      emit(set(base + d));
    }
  }
  for (let i = 4; i < 4 + uniformCount; i++)
    if (used.has(i)) emit(get(regs), simd(9), [2, ...u(4 * i)], set(base + i));
  for (const [id, value] of literal) if (used.has(id)) emit(f(value), set(base + id));
  range(2, 2 + code[0]);
  const loop = [0x03, 0x40],
    again = [0x0d, 0, 0x0b];
  emit(get(rows), get(W), [0x6c], int(2), [0x74], set(stride));
  emit(
    loop,
    get(y),
    get(firstRow),
    [0x6a, 0xb3],
    simd(19),
    half,
    add,
    splat(H),
    div,
    set(base + 1)
  );
  range(2 + code[0], 2 + code[1]);
  // The final four-pixel store can overlap its predecessor. Clamp x before
  // calculating both the UV and the address, never crossing a row boundary.
  emit(
    int(0),
    set(x),
    loop,
    get(x),
    get(W),
    int(4),
    [0x6b],
    get(x),
    get(W),
    int(4),
    [0x6b, 0x49, 0x1b],
    set(x)
  );
  emit(get(y), get(W), [0x6c], get(x), [0x6a], int(2), [0x74], set(offset));
  const writeX = () =>
    emit(splat(x), vec(new Float32Array([0.5, 1.5, 2.5, 3.5])), add, splat(W), div, set(base));
  // A direct texture read uses the pixel offset. Only compute uv.x
  // in the column setup if no other live arithmetic reads it.
  const columnX =
    lines.length &&
    !slots.length &&
    !(repeated && [...repeated.seen].some((i) => inputs(i).includes(0))) &&
    !rgb.includes(0) &&
    ![...live].some((i) => code[i] < 24 && inputs(i).includes(0));
  if (!columnX) writeX();

  if (slots.length) {
    const addr = (j) => [
      ...get(cache),
      ...get(offset),
      0x6a,
      ...get(stride),
      ...int(j),
      0x6c,
      0x6a,
    ];
    emit(get(dirty), [0x04, 0x40]);
    range(2 + code[1], end, still);
    slots.forEach((r, j) => emit(addr(j), reg(r), simd(11), [0, 0]));
    emit([0x05]);
    slots.forEach((r, j) => emit(addr(j), simd(0), [0, 0], set(base + r)));
    emit([0x0b]);
  }
  if (lines.length || repeated) {
    // At most one extra plane per strip. A very short strip may not fit
    // even the first copy. Recompute normally and never touch it then.
    // Store all vectors for one quartet contiguously. The overlapping
    // tail of an odd width must recompute instead of aliasing a quartet.
    const count = lines.length + Number(!!repeated);
    const fits = [...get(rows), ...int(count), 0x4f, ...get(x), ...int(3), 0x71, 0x45, 0x71];
    const group = [
      ...get(cache),
      ...get(stride),
      ...int(slots.length),
      0x6c,
      0x6a,
      ...get(x),
      ...int(count),
      0x6c,
      ...int(2),
      0x74,
      0x6a,
    ];
    if (lines.length) {
      emit(get(y), [0x45], fits, [0x45, 0x72, 0x04, 0x40]);
      if (columnX) writeX();
      range(2 + code[1], end, columns);
      emit(fits, [0x04, 0x40]);
      lines.forEach((r, j) => emit(group, reg(r), simd(11), [0, ...u(16 * j)]));
      emit([0x0b, 0x05]);
      lines.forEach((r, j) => emit(group, simd(0), [0, ...u(16 * j)], set(base + r)));
      emit([0x0b]);
    }
    if (repeated) {
      const last = [0, ...u(16 * lines.length)];
      const { source, seen, out: id } = repeated;
      // Compare raw bits, distinguishing +0 from -0.
      emit(
        get(y),
        [0x45, 0x45],
        fits,
        [0x71],
        reg(source),
        simd(27),
        [0],
        reg(registerCount),
        simd(27),
        [0, 0x46, 0x71, 0x04, 0x40]
      );
      emit(group, simd(0), last, set(base + id), [0x05]);
      range(2 + code[1], end, seen);
      emit(fits, [0x04, 0x40], group, reg(id), simd(11), last, [0x0b, 0x0b]);
    }
  }
  range(2 + code[1], end);
  unpack(rgb);
  if (gamma) {
    for (let j = 0; j < 3; j++) emit(reg(rgb[j]), f(65535), mul, half, add, trunc, set(tmp + j));
    for (let lane = 0; lane < 4; lane++) {
      emit(get(out), get(offset), [0x6a], opaque);
      for (let j = 0; j < 3; j++) {
        emit(get(curve), get(tmp + j), simd(27), [lane, 0x6a, 0x2d, 0, 0]);
        if (j) emit(int(8 * j), [0x74]);
        emit([0x72]);
      }
      emit([0x36, 0, 4 * lane]);
    }
  } else {
    emit(get(out), get(offset), [0x6a], bits(0xff000000));
    for (let j = 0; j < 3; j++) {
      emit(zero, reg(rgb[j]), max, one, min, f(255), mul, half, add, floor, bias, add);
      // Shifting G/B moves all remaining bias bits into or past opaque
      // alpha. The unshifted red channel needs an explicit mask.
      if (!j) emit(bits(255), and);
      if (j) emit(int(8 * j), shl);
      emit(or);
    }
    emit(simd(11), [0, 0]);
  }
  emit(get(x), int(4), [0x6a], tee(x), get(W), [0x49], again);
  if (repeated) emit(reg(repeated.source), set(base + registerCount));
  emit(get(y), int(1), [0x6a], tee(y), get(rows), [0x49], again, [0x0b]);
  // The same module runs in each private worker heap. Install the
  // constant words once at the beginning of each invocation.
  const init = [];
  for (const [v, i] of bank)
    init.push(
      ...get(regs),
      0x43,
      ...new Uint8Array(new Uint32Array([v]).buffer),
      0x38,
      2,
      ...u(4 * (poolStart + i))
    );
  body.unshift(...init);
  const locals = [2, 4, 0x7f, ...u(registerCount + base - tmp + Number(!!repeated)), 0x7b];
  // One exported function r, with only two imports (m.m = Blood memory,
  // m.f = Blood scalar math). The two nested loops above are the only
  // branches back to a preceding instruction. Both use host-supplied bounds.
  const bytes = new Uint8Array([
    0,
    97,
    115,
    109,
    1,
    0,
    0,
    0,
    ...section(1, [2, 0x60, 11, ...Array(11).fill(0x7f), 0, 0x60, 3, 0x7f, 0x7d, 0x7d, 1, 0x7d]),
    ...section(2, [2, 1, 109, 1, 109, 2, 0, 1, 1, 109, 1, 102, 0, 1]),
    ...section(3, [1, 0]),
    ...section(7, [1, 1, 114, 0, 1]),
    ...section(10, [1, ...u(locals.length + body.length), ...locals, ...body]),
  ]);
  const module = new WebAssembly.Module(bytes);
  const run = new WebAssembly.Instance(module, { m: { m: wasm.memory, f: wasm.mleko_shader_math } })
    .exports.r;
  return {
    run,
    module,
    planes: slots.length + Number(!!lines.length || !!repeated),
    gamma,
    main: samplers.has(24),
    blur: samplers.has(25),
    scalable: [...samplers].every((op) => op === 24 || op === 25),
  };
}
