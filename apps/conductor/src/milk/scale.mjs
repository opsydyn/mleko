// Specialise Blood's two-pass milk_scale for one screen strip. All coordinates
// are global pixel centres, including the halo rows shared by adjacent strips.
export function makeMilkScale(memory, w, h, ow, oh, start, stop) {
  if (
    ![w, h, ow, oh, start, stop].every(Number.isSafeInteger) ||
    w < 4 ||
    h < 1 ||
    ow < 2 * w ||
    ow % 4 ||
    oh < h ||
    w * h > 335000 ||
    ow * oh > 2097152 ||
    start < 0 ||
    stop > oh ||
    stop <= start
  )
    throw Error('Invalid Milk strip dimensions');

  const position = (i, n, size) =>
    Math.min(
      (n - 1) * 256,
      Math.max(0, Math.floor(((2 * i + 1) * n * 128 + (size >> 1)) / size) - 128)
    );
  const first = position(start, h, oh) >> 8;
  const rows = Math.min(h, (position(stop - 1, h, oh) >> 8) + 2) - first;
  const stride = 4 * ow;
  const table = new Uint32Array(9 * (ow / 4) + 2 * (stop - start));
  const bytes = new Uint8Array(table.buffer);
  const weights = new Uint16Array(table.buffer);
  // Four output centres span at most 1.5 input texels. One 16-byte load
  // therefore contains every left and right tap. At the extreme right
  // a swizzle index may overflow, but only where the right weight is zero.
  let entry = 0;
  for (let x = 0; x < ow; x += 4) {
    const source = Math.min(w - 4, position(x, w, ow) >> 8);
    table[entry] = 4 * source;
    for (let lane = 0; lane < 4; lane++) {
      const p = position(x + lane, w, ow);
      for (let c = 0; c < 4; c++) bytes[4 * (entry + 1 + lane) + c] = 4 * ((p >> 8) - source) + c;
      weights[2 * (entry + 5 + lane)] = weights[2 * (entry + 5 + lane) + 1] = p & 255;
    }
    entry += 9;
  }
  const horizontal = 4 * entry;
  // Most vertical pairs supply two or three output rows. Group equal
  // neighbours to reuse the byte differences and 16-bit intercepts.
  for (let y = start; y < stop; ) {
    const p = position(y, h, oh);
    const top = p >> 8;
    let count = 0,
      taps = 0;
    while (count < 3 && y < stop && position(y, h, oh) >> 8 === top) {
      taps |= (position(y, h, oh) & 255) << (8 * count);
      y++;
      count++;
    }
    table[entry++] = ((top - first) << 8) | count;
    table[entry++] = taps;
  }
  const verticalEnd = 4 * entry;
  const lookup = bytes.subarray(0, verticalEnd);
  const ring = Math.ceil(verticalEnd / 16) * 16;
  const scratch = ring + 2 * stride;

  // Emit a bounded Wasm function (src, dst, scratch) borrowing the worker's
  // memory. The only constants derived from the caller are checked extents.
  const u = (n) => (n < 128 ? [n] : [(n & 127) | 128, ...u(n >>> 7)]);
  const signed = (n) => (n < 64 ? [n] : [(n & 127) | 128, ...signed(n >>> 7)]);
  const i = (n) => [0x41, ...signed(n)];
  const get = (n) => [0x20, n],
    set = (n) => [0x21, n],
    tee = (n) => [0x22, n];
  const add = [0x6a],
    mul = [0x6c],
    lt = [0x49],
    shr = [0x76];
  const loop = [0x03, 0x40],
    end = [0x0b],
    again = [0x0d, 0, 0x0b];
  const load = [0x28, 0, 0];
  const v = (opcode) => [0xfd, ...u(opcode)];
  const read = (offset = 0) => [...v(0), 0, ...u(offset)];
  const write = [...v(11), 0, 0];
  const splat = (word) => [...v(12), ...new Uint8Array(new Uint32Array(4).fill(word).buffer)];
  const mask = splat(0x00ff00ff),
    green = splat(0xff00ff00),
    half = splat(0x00800080);
  const and = v(78),
    or = v(80),
    shl16 = v(139),
    shr16 = v(141);
  const add16 = v(142),
    sub16 = v(145),
    mul16 = v(149);
  const src = 0,
    dst = 1,
    temp = 2,
    next = 3,
    at = 4,
    line = 5,
    y = 6;
  const top = 7,
    bottom = 8,
    x = 9,
    sample = 10,
    row = 11;
  // Horizontal lookup and source pixels can reuse vertical weights 1 and 2.
  const t = 12,
    index = t + 1,
    quad = t + 2,
    a = 15,
    b = 16;
  const low = 17,
    high = 18,
    dLow = 19,
    dHigh = 20;
  const body = [];
  function emit(...chunks) {
    for (const chunk of chunks) body.push(...chunk);
  }
  // Compute (a*256 + (b-a)*t + 128) >> 8 for all 16 bytes. The
  // intermediate may wrap mod 65536. The final sum lies in 128..65408.
  // Red and blue share the low bytes, green and alpha share the high.
  function taps() {
    emit(get(a), i(8), shl16, half, or, set(low));
    emit(get(a), green, and, half, or, set(high));
    emit(get(b), mask, and, get(a), mask, and, sub16, set(dLow));
    emit(get(b), i(8), shr16, get(a), i(8), shr16, sub16, set(dHigh));
  }
  function blend(weight) {
    emit(get(low), get(dLow), get(weight), mul16, add16, i(8), shr16);
    emit(get(high), get(dHigh), get(weight), mul16, add16, green, and, or);
  }
  function ringRow(n) {
    emit(get(temp), i(ring), add, get(n), i(1), [0x71], i(stride), mul, add);
  }
  emit(get(temp), i(horizontal), add, set(y), loop);
  emit(get(y), load, tee(sample), i(8), shr, set(row));
  // Expand missing input lines into two alternating rows. This keeps
  // horizontal results hot until their last vertical user.
  emit([0x02, 0x40], loop, get(next), get(row), i(2), add, lt);
  emit(get(next), i(rows), lt, [0x71, 0x45, 0x0d, 1]);
  ringRow(next);
  emit(set(line), get(temp), set(at), loop);
  emit(get(at), read(20), set(t), get(at), read(4), set(index));
  emit(get(src), get(at), load, add, read(), tee(quad), get(index), v(14), set(a));
  emit(get(quad), get(index), splat(0x04040404), v(110), v(14), set(b));
  taps();
  emit(get(line));
  blend(t);
  emit(splat(0xff000000), or, write);
  emit(get(line), i(16), add, set(line), get(at), i(36), add, tee(at));
  emit(get(temp), i(horizontal), add, lt, again);
  emit(get(src), i(w * 4), add, set(src), get(next), i(1), add, set(next));
  emit([0x0c, 0], end, end);

  ringRow(row);
  emit(set(top), get(row), get(row), i(rows - 1), lt, add, set(row));
  ringRow(row);
  emit(set(bottom));
  function vertical(count) {
    for (let j = 0; j < count; j++) emit(get(y), [0x2d, 0, 4 + j], v(16), set(t + j));
    emit(i(0), set(x), loop);
    emit(get(top), get(x), add, read(), set(a), get(bottom), get(x), add, read(), set(b));
    taps();
    for (let j = 0; j < count; j++) {
      emit(get(dst), get(x), add);
      blend(t + j);
      emit(v(11), [0, ...u(stride * j)]);
    }
    emit(get(x), i(16), add, tee(x), i(stride), lt, again);
    emit(get(dst), i(stride * count), add, set(dst));
  }
  // Branch once per group. No per-pixel tests in the vertical loop.
  emit(get(sample), i(255), [0x71], i(2), [0x46, 0x04, 0x40]);
  vertical(2);
  emit([0x05], get(sample), i(255), [0x71], i(3), [0x46, 0x04, 0x40]);
  vertical(3);
  emit([0x05]);
  vertical(1);
  emit(end, end);
  emit(get(y), i(8), add, tee(y), get(temp), i(verticalEnd), add, lt, again, end);

  const section = (id, data) => [id, ...u(data.length), ...data];
  const locals = [2, 9, 0x7f, 9, 0x7b];
  const binary = new Uint8Array([
    0,
    97,
    115,
    109,
    1,
    0,
    0,
    0,
    ...section(1, [1, 0x60, 3, 0x7f, 0x7f, 0x7f, 0]),
    ...section(2, [1, 1, 109, 1, 109, 2, 0, 0]),
    ...section(3, [1, 0]),
    ...section(7, [1, 1, 114, 0, 0]),
    ...section(10, [1, ...u(locals.length + body.length), ...locals, ...body]),
  ]);
  const scale = new WebAssembly.Instance(new WebAssembly.Module(binary), { m: { m: memory } })
    .exports.r;
  function run(srcPtr, dstPtr, scratchPtr) {
    const limit = memory.buffer.byteLength;
    const valid = (p, n) => Number.isSafeInteger(p) && p >= 0 && p + n <= limit;
    const input = w * rows * 4,
      output = stride * (stop - start);
    const overlap = (a, n, b, m) => a < b + m && b < a + n;
    if (
      !valid(srcPtr, input) ||
      !valid(dstPtr, output) ||
      !valid(scratchPtr, scratch) ||
      overlap(srcPtr, input, dstPtr, output) ||
      overlap(srcPtr, input, scratchPtr, scratch) ||
      overlap(dstPtr, output, scratchPtr, scratch)
    )
      throw Error('Invalid Milk strip buffer');
    new Uint8Array(memory.buffer, scratchPtr, verticalEnd).set(lookup);
    scale(srcPtr, dstPtr, scratchPtr);
  }
  return { first, rows, scratch, run };
}
