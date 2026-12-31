// Serialized by the offline packer. All paths stay in memory, and unpacking
// a ZIP never resolves a reference on disk or executes any archive content.
export function createScoreArchive() {
  const maxFile = 512 * 1024,
    maxTotal = 2 * 1024 * 1024;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const local = 0x04034b50,
    central = 0x02014b50,
    end = 0x06054b50;
  const table = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let k = 0; k < 8; k++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });

  function crc32(bytes) {
    let crc = ~0;
    for (const byte of bytes) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
    return ~crc >>> 0;
  }
  function ensure(valid, message = 'Damaged or incomplete ZIP project.') {
    if (!valid) throw Error(message);
  }
  function decode(bytes, what) {
    try {
      return decoder.decode(bytes);
    } catch {
      throw Error('Invalid UTF-8 in ' + what + '.');
    }
  }

  // Check paths and sizes before allocating any output. An implicit directory
  // may have its own record, but cannot also be a file.
  function inventory() {
    const seen = new Set(),
      folders = new Set();
    let count = 0,
      total = 0;
    return (path, size) => {
      const folder = path.endsWith('/');
      const name = folder ? path.slice(0, -1) : path;
      const parts = name.split('/');
      ensure(
        path.length <= 1024 &&
          encoder.encode(path).length <= 1024 &&
          !/[\x00-\x1f\x7f\\:?#\ud800-\udfff]/u.test(path) &&
          parts.every((part) => part && !/[. ]$/.test(part)),
        'Unsafe or invalid ZIP project path.'
      );
      ensure(!seen.has(path), 'Duplicate ZIP path · ' + path);
      seen.add(path);
      let parent = '';
      for (const part of parts.slice(0, folder ? parts.length : -1)) {
        parent += (parent ? '/' : '') + part;
        ensure(!seen.has(parent), 'ZIP directory conflicts with a file.');
        folders.add(parent);
      }
      if (folder) return ensure(size === 0, 'Nonempty ZIP directory record.');
      ensure(!folders.has(path), 'ZIP file conflicts with a directory.');
      ensure(path.endsWith('.mleko'), 'A project ZIP may only contain .mleko files.');
      ensure(++count <= 32, 'A project can contain up to 32 files.');
      ensure(size <= maxFile, path + ' exceeds 512 KiB.');
      total += size;
      ensure(total <= maxTotal, 'The project exceeds 2 MiB.');
    };
  }

  // Store the exact UTF-8 sources once. Fixed dates and insertion order make
  // repeated saves of the same snapshot identical, with no compression API.
  function pack(files) {
    const check = inventory();
    let start = 0,
      directorySize = 0;
    const entries = Object.entries(files).map(([path, text]) => {
      ensure(!path.endsWith('/') && typeof text === 'string', 'Expected a .mleko text file.');
      ensure(text.length <= maxFile, path + ' exceeds 512 KiB.');
      ensure(!/[\ud800-\udfff]/u.test(text), 'Invalid Unicode in ' + path + '.');
      const data = encoder.encode(text);
      check(path, data.length);
      const name = encoder.encode(path);
      start += 30 + name.length + data.length;
      directorySize += 46 + name.length;
      return { data, name };
    });
    ensure(entries.length, 'No .mleko files in this project.');
    const bytes = new Uint8Array(start + directorySize + 22);
    const view = new DataView(bytes.buffer);
    const u16 = (offset, number) => view.setUint16(offset, number, true);
    const u32 = (offset, number) => view.setUint32(offset, number, true);
    let offset = 0,
      cursor = start;
    for (const { name, data } of entries) {
      const crc = crc32(data);
      u32(offset, local);
      u32(cursor, central);
      u16(cursor + 4, 20);
      for (const base of [offset + 4, cursor + 6]) {
        u16(base, 20);
        u16(base + 2, 0x800); // UTF-8
        u16(base + 8, 33); // 1980-01-01
        u32(base + 10, crc);
        u32(base + 14, data.length);
        u32(base + 18, data.length);
        u16(base + 22, name.length);
      }
      u32(cursor + 42, offset);
      bytes.set(name, cursor + 46);
      cursor += 46 + name.length;
      bytes.set(name, offset + 30);
      offset += 30 + name.length;
      bytes.set(data, offset);
      offset += data.length;
    }
    u32(cursor, end);
    u16(cursor + 8, entries.length);
    u16(cursor + 10, entries.length);
    u32(cursor + 12, directorySize);
    u32(cursor + 16, start);
    return bytes;
  }

  // Restrict both the bytes fed into a native inflate step and the output
  // retained. A forged size must not let a small archive expand without limit.
  async function inflate(data, size) {
    let stream;
    try {
      stream = new DecompressionStream('deflate-raw');
    } catch {
      throw Error('This browser cannot decompress this ZIP. Open the unzipped files together.');
    }
    let at = 0;
    const reader = new ReadableStream({
      pull(controller) {
        if (at >= data.length) return controller.close();
        controller.enqueue(data.subarray(at, at + 1024));
        at += 1024;
      },
    })
      .pipeThrough(stream)
      .getReader();
    const out = new Uint8Array(size);
    let written = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        ensure(written + value.length <= size);
        out.set(value, written);
        written += value.length;
      }
      ensure(written === size);
    } catch {
      await reader.cancel().catch(() => {});
      throw Error('Invalid compressed data or size in ZIP project.');
    }
    return out;
  }

  async function unpack(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    ensure(bytes.length <= 4 * 1024 * 1024, 'Project ZIP exceeds 4 MiB.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (at) => view.getUint16(at, true);
    const u32 = (at) => view.getUint32(at, true);
    // End of central directory and optional comment. Only classic single-disk
    // ZIP is needed for small projects.
    let stop = bytes.length - 22;
    const earliest = Math.max(0, stop - 65535);
    while (stop >= earliest && (u32(stop) !== end || stop + 22 + u16(stop + 20) !== bytes.length))
      stop--;
    ensure(stop >= earliest, 'Expected a complete ZIP project.');
    const count = u16(stop + 10),
      start = u32(stop + 16);
    ensure(!u32(stop + 4) && count === u16(stop + 8) && start + u32(stop + 12) === stop);
    ensure(count <= 128, 'Too many ZIP records.');
    let cursor = start;
    const check = inventory(),
      entries = [];
    for (let i = 0; i < count; i++) {
      ensure(cursor + 46 <= stop && u32(cursor) === central && !u16(cursor + 34));
      const flags = u16(cursor + 8),
        method = u16(cursor + 10);
      ensure(
        (flags & ~0x80e) === 0 && (method === 0 || method === 8),
        'Use an unencrypted stored or deflated project ZIP.'
      );
      const crc = u32(cursor + 16),
        packed = u32(cursor + 20),
        size = u32(cursor + 24);
      const length = u16(cursor + 28),
        offset = u32(cursor + 42);
      const mode = u32(cursor + 38) >>> 28;
      const next = cursor + 46 + length + u16(cursor + 30) + u16(cursor + 32);
      ensure(next <= stop && length <= 1024);
      const path = decode(bytes.subarray(cursor + 46, cursor + 46 + length), 'ZIP filename');
      check(path, size);
      ensure(
        !mode || mode === (path.endsWith('/') ? 4 : 8),
        'ZIP projects cannot include links or special files.'
      );

      // The local filename, method and flags must agree with the directory.
      ensure(offset + 30 <= start && u32(offset) === local);
      ensure(
        u16(offset + 6) === flags && u16(offset + 8) === method && u16(offset + 26) === length
      );
      const from = offset + 30 + length + u16(offset + 28);
      let to = from + packed;
      ensure(to <= start && (method !== 0 || size === packed));
      ensure(decode(bytes.subarray(offset + 30, offset + 30 + length), 'ZIP filename') === path);
      // A stream writer may append the checksum and lengths after the payload.
      let meta = offset + 14;
      if (flags & 8) {
        ensure(to + 12 <= start);
        meta = to + (u32(to) === 0x08074b50 && u32(to) !== crc ? 4 : 0);
        to = meta + 12;
        ensure(to <= start);
      }
      ensure(u32(meta) === crc && u32(meta + 4) === packed && u32(meta + 8) === size);
      entries.push({
        offset,
        to,
        path,
        method,
        size,
        crc,
        data: bytes.subarray(from, from + packed),
      });
      cursor = next;
    }
    ensure(cursor === stop);
    const files = Object.create(null);
    let last = 0;
    for (const entry of entries.sort((a, b) => a.offset - b.offset)) {
      ensure(entry.offset >= last, 'Overlapping ZIP entries.');
      last = entry.to;
      const { path, method, data, size, crc } = entry;
      const content = method === 8 ? await inflate(data, size) : data;
      ensure(crc32(content) === crc, 'ZIP checksum mismatch · ' + path);
      if (!path.endsWith('/')) files[path] = decode(content, path);
    }
    ensure(Object.keys(files).length, 'No .mleko files in this ZIP project.');
    return files;
  }
  return { pack, unpack };
}
