import { milkNoiseVolume } from './volumes.mjs';

// Pixel generation matches packages/mleko/src/milk-noise.ts. Keep a single
// texture per source in the WASM atlas and on each GL context. Texture data
// is populated only if a checked shader actually samples that source.
export function createMilkNoise(reserve, ops, arity, samplers) {
  // projectM 4.1.3 seeded 256² noise, using the pinned macOS reference's libc++ engine.

  function createNoisePixels(quality) {
    const size = 256;
    let state = 1;
    function bits(count) {
      const span = 2 ** count;
      const limit = Math.floor(2147483646 / span) * span;
      do {
        state = (state * 48271) % 2147483647;
      } while (state - 1 >= limit);
      return (state - 1) % span;
    }
    // uniform_int_distribution(0, INT32_MAX) joins a 15-bit and a 16-bit draw.
    function draw() {
      return bits(15) * 65536 + bits(16);
    }
    const range = quality === 'lq' ? 256 : 216;
    const channel = () => (draw() % range) + range / 2;
    const data = new Uint8ClampedArray(size * size * 4);
    const row = new Uint32Array(size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++)
        row[x] = (channel() << 24) | (channel() << 16) | (channel() << 8) | channel();
      for (let x = 0; x < size; x++) {
        const a = draw() % size,
          b = draw() % size,
          value = row[a];
        row[a] = row[b];
        row[b] = value;
      }
      for (let x = 0; x < size; x++) {
        const word = row[x],
          i = 4 * (y * size + x);
        data[i] = (word >>> 16) & 255;
        data[i + 1] = (word >>> 8) & 255;
        data[i + 2] = word & 255;
        data[i + 3] = word >>> 24;
      }
    }
    if (quality !== 'lq') {
      const step = quality === 'mq' ? 4 : 8;
      // Wrap four lattice points on each axis. The native intermediate is RGBA8.
      const f = Math.fround;
      function interpolate(offset, stride, position) {
        const base = position - (position % step);
        const t = (position % step) / step;
        for (let lane = 0; lane < 4; lane++) {
          const sample = (delta) =>
            f(data[offset + ((base + delta + size) % size) * stride + lane] / 255);
          const y0 = sample(-step),
            y1 = sample(0),
            y2 = sample(step),
            y3 = sample(2 * step);
          const a0 = f(f(f(y3 - y2) - y0) + y1);
          const a1 = f(f(y0 - y1) - a0),
            a2 = f(y2 - y0);
          // Match the native float products and fused multiply-add rounding boundaries.
          const t2 = t * t;
          const cubic = f(f(a0 * t) * t2 + f(a1 * t2));
          const value = f(f(cubic + a2 * t) + y1);
          data[offset + position * stride + lane] = Math.trunc(f(value * 255));
        }
      }
      for (let y = 0; y < size; y += step)
        for (let x = 0; x < size; x++) if (x % step) interpolate(y * size * 4, 4, x);
      for (let x = 0; x < size; x++)
        for (let y = 0; y < size; y++) if (y % step) interpolate(x * 4, size * 4, y);
    }
    return { width: size, height: size, data };
  }

  // Opcodes 31–46 are four 256² RGBA8 images, in FW, PW, FC, PC order.
  // Opcodes 47–50 are two 32³ volumes with filtered and point repeat modes.
  // 51 is the conditional scalar instruction. 52–67 address four
  // session images with the same four 2D sampling modes.
  const atlas = reserve(Uint8Array, 2359296);
  const slots = [];
  const byOp = new Map();
  const catalogue = ['noise_lq', 'noise_mq', 'noise_hq', 'cells', 'noisevol_lq', 'noisevol_hq'];
  for (const [index, name] of catalogue.entries()) {
    const volume = index >= 4;
    const size = volume ? 32 : 256;
    const offset = volume ? 1048576 + (index - 4) * 131072 : index * 262144;
    const uniform = 'uMilkImage' + index;
    const slot = { index, name, size, volume, offset, uniform, ready: false };
    slots.push(slot);
    for (const mode of volume ? ['fw', 'pw'] : ['fw', 'pw', 'fc', 'pc']) {
      const op = 31 + byOp.size;
      ops[op] = 'Noise' + (volume ? 3 : 2) + '_' + index + '_' + mode;
      arity[op] = volume ? 3 : 2;
      byOp.set(op, { slot, mode });
      samplers.set('sampler_' + mode + '_' + name, ops[op]);
      if (mode === 'fw') samplers.set('sampler_' + name, ops[op]);
    }
  }
  const modes = ['fw', 'pw', 'fc', 'pc'];
  const externalSlots = Array.from({ length: 4 }, (_, i) => {
    const index = i + slots.length;
    const slot = { index, size: 256, offset: 1310720 + i * 262144, uniform: 'uMilkImage' + index };
    for (const [m, mode] of modes.entries()) {
      const op = 52 + i * 4 + m;
      ops[op] = 'Image2_' + i + '_' + mode;
      arity[op] = 2;
      byOp.set(op, { slot, mode });
    }
    return slot;
  });

  // A checked shader retains its own immutable snapshot. No upload occurs
  // while a draft is being checked, since a later stage could still fail.
  function external(images = new Map()) {
    // The stage editor and the shared runtime live in different windows.
    // Validate the actual Map rather than comparing realm-local constructors.
    let entries;
    try {
      entries = Map.prototype.entries.call(images);
    } catch {
      throw Error('Milk images must be a Map of at most four local textures');
    }
    if (images.size > 4)
      throw Error('Milk images must be a Map of at most four local textures');
    const aliases = new Map(), records = new Map();
    const reserved = /^(?:sampler_|texsize_|(?:fc|fw|pc|pw)_|rand\d\d|noise|blur|main$|cells$|idlem$|idleheadphones$)/i;
    for (const [key, pixels] of entries) {
      if (typeof key !== 'string' || !/^[a-z_][a-z0-9_]{0,63}$/i.test(key) || reserved.test(key))
        throw Error('Milk texture requires a unique non-reserved image name');
      const name = key.toLowerCase();
      if (aliases.has('sampler_' + name)) throw Error('Duplicate Milk image ' + name);
      if (
        !ArrayBuffer.isView(pixels) ||
        !['[object Uint8Array]', '[object Uint8ClampedArray]'].includes(Object.prototype.toString.call(pixels)) ||
        pixels.length !== 262144
      )
        throw Error('Milk image ' + name + ' requires exactly 256 × 256 RGBA8 pixels');
      const i = records.size;
      const slot = externalSlots[i];
      records.set(slot.index, { ...slot, name, pixels: new Uint8Array(pixels) });
      for (const [m, mode] of modes.entries()) {
        const value = ops[52 + i * 4 + m];
        aliases.set('sampler_' + mode + '_' + name, value);
        if (m === 0) aliases.set('sampler_' + name, value);
      }
    }
    return { records, aliases };
  }
  // The atlas remains bounded across edits. Binding an earlier program
  // after a newer draw restores the corresponding immutable pixel data.
  const resident = new Map();
  function upload(used) {
    for (const slot of used) {
      if (!slot.pixels || resident.get(slot.index) === slot) continue;
      atlas.view.set(slot.pixels, slot.offset);
      resident.set(slot.index, slot);
    }
  }
  function sizes(registers, literal) {
    for (const { name, size } of slots) {
      const width = literal(size);
      const inv = literal(1 / size);
      registers.set('texsize_' + name, [width, width, inv, inv]);
    }
  }
  function requireTexture(op, used, external) {
    const entry = byOp.get(op);
    if (!entry) return;
    const slot = entry.slot;
    if (op >= 52) {
      const current = external.records.get(slot.index);
      if (!current) throw Error('Missing bound Milk image');
      used.add(current);
      return;
    }
    if (!slot.ready) {
      const pixels = slot.index < 3
        ? createNoisePixels(slot.name.slice(-2)).data
        : milkNoiseVolume(slot.name);
      atlas.view.set(pixels, slot.offset);
      slot.ready = true;
    }
    used.add(slot);
  }
  function glsl(op, extra, x, y, z) {
    const { slot, mode } = byOp.get(op);
    const { size, uniform, volume } = slot;
    const dim = volume ? 3 : 2;
    extra.add('uniform highp sampler' + dim + 'D ' + uniform + ';');
    let coord = 'vec' + dim + '(' + (volume ? [x, y, z] : [x, y]).join(',') + ')';
    // Match the native sampler with one immutable texture per source.
    // Point lookup quantises the position to the centre of the chosen texel.
    if (mode[0] === 'p') coord = '((floor(' + coord + '*' + size + '.)+0.5)/' + size + '.)';
    if (mode[1] === 'c') coord = 'clamp(' + coord + ',' + 0.5 / size + ',' + (1 - 0.5 / size) + ')';
    return 'texture(' + uniform + ',' + coord + ')';
  }

  const cache = new WeakMap();
  function bind(gl, pipeline, used) {
    if (!used.size) return;
    if (!cache.has(gl)) cache.set(gl, new Map());
    const textures = cache.get(gl);
    for (const slot of used) {
      const { index, uniform, volume, size, offset } = slot;
      const unit = 4 + index;
      const target = volume ? gl.TEXTURE_3D : gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0 + unit);
      const entry = textures.get(index);
      const valid = entry && gl.isTexture(entry.texture);
      if (!valid || entry.slot !== slot) {
        // Reuse the existing GL object and refresh its data after a
        // replacement. Context restoration gets a new texture instead.
        const next = valid ? entry.texture : gl.createTexture();
        if (!next) throw Error('Failed to allocate Milk texture');
        gl.bindTexture(target, next);
        for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, ...(volume ? [gl.TEXTURE_WRAP_R] : [])])
          gl.texParameteri(target, axis, gl.REPEAT);
        for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
          gl.texParameteri(target, param, gl.LINEAR);
        const bytes = slot.pixels ?? atlas.view.subarray(offset, offset + (volume ? 131072 : 262144));
        if (volume)
          gl.texImage3D(target, 0, gl.RGBA8, size, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        else
          gl.texImage2D(target, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        textures.set(index, { slot, texture: next });
      } else gl.bindTexture(target, entry.texture);
      gl.uniform1i(gl.getUniformLocation(pipeline, uniform), unit);
    }
  }
  return { atlas, sizes, external, upload, requireTexture, glsl, bind, has: (op) => byOp.has(op) };
}
