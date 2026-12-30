// The offline packer embeds this factory directly. Inspect only a known genre
// field, never the filename, title, comments, artwork bytes or audio samples.
export function createGenreTags() {
  const maxBytes = 2 * 1024 * 1024;
  const maxField = 4096;
  // ID3v1 and Winamp genre numbers that correspond to a visual family.
  // Leave unsupported numbers visible in the inspector.
  const numbers = new Map([
    [9, 'Metal'],
    [18, 'Techno'],
    [22, 'Death Metal'],
    [31, 'Trance'],
    [51, 'Techno-Industrial'],
    [137, 'Heavy Metal'],
    [138, 'Black Metal'],
    [144, 'Thrash Metal'],
  ]);
  const empty = () => ({ genres: [], format: '' });
  function classify(genres) {
    // A word boundary prevents matches like "entrance" or "technology".
    // Joined subgenre spellings must be explicit, not substring guesses.
    if (!Array.isArray(genres)) genres = [genres];
    for (const tag of genres.slice(0, 32)) {
      if (typeof tag !== 'string') continue;
      const words = tag
        .slice(0, maxField)
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/\((\d{1,3})\)/g, ',$1,')
        .trim();
      for (let part of words.split(/[,;|\/\0]+/)) {
        part = part.trim();
        if (/^\d{1,3}$/.test(part)) part = numbers.get(+part)?.toLowerCase() || '';
        for (const word of part.split(/[^\p{L}\p{N}]+/u)) {
          if (
            /^(?:psy|goa|progressive|prog|tech|hard|euro|vocal|uplifting|darkpsy|fullon|neo|dream)?trance$/.test(
              word
            )
          )
            return 'trance';
          if (
            /^(?:hard|acid|minimal|industrial|dub|hypnotic|melodic|detroit|deep)?techno$/.test(word)
          )
            return 'techno';
          if (
            /^(?:black|death|speed|heavy|progressive|power|thrash|doom|folk|nu|post|groove|dark|symphonic|industrial|gothic|alternative)?metal$/.test(
              word
            ) ||
            /^(?:metalcore|deathcore|djent)$/.test(word)
          )
            return 'metal';
        }
      }
    }
    return 'other';
  }

  const ascii = (b, i, size) => String.fromCharCode(...b.subarray(i, i + size));
  const uint = (b, i, little = false) =>
    new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(i, little);
  const u24 = (b, i) => (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
  function sync(b, i) {
    let n = 0;
    for (let k = i; k < i + 4; k++) {
      if (!(b[k] < 128)) return -1;
      n = n * 128 + b[k];
    }
    return n;
  }
  function unsync(src) {
    const out = new Uint8Array(src.length);
    let at = 0;
    for (let i = 0; i < src.length; i++) {
      out[at++] = src[i];
      if (src[i] === 255 && src[i + 1] === 0) i++;
    }
    return out.subarray(0, at);
  }
  function decode(data, encoding = 3) {
    if (data.length > maxField) return '';
    const codec = [
      'windows-1252',
      data[0] === 254 && data[1] === 255 ? 'utf-16be' : 'utf-16le',
      'utf-16be',
      'utf-8',
    ][encoding];
    return codec ? new TextDecoder(codec).decode(data) : '';
  }
  async function read(file, permitted = () => true) {
    if (!Number.isSafeInteger(file?.size) || file.size < 8 || typeof file.slice !== 'function')
      return empty();
    const genres = [];
    let format = '';
    function add(label, text) {
      // Split actual multivalue separators. Retain descriptive genre names
      // for display, stripping control characters without joining words.
      for (const field of text.split(/[\0;\/|,]+/)) {
        if (genres.length >= 32) return;
        const clean = field
          .replace(/[\x01-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ')
          .trim()
          .slice(0, 160);
        if (!clean || genres.includes(clean)) continue;
        if (!format) format = label;
        genres.push(clean);
      }
    }
    function id3Genre(label, text) {
      for (let value of text.split(/[\0;/]+/)) {
        value = value.trim();
        // ID3v2.3 permits consecutive parenthesised references, followed
        // by a free-text refinement. ID3v2.4 permits a bare numeric value.
        for (const m of value.matchAll(/\((\d{1,3})\)/g)) {
          if (m.index !== 0 && value[m.index - 1] !== ')') break;
          add(label, numbers.get(+m[1]) ?? m[1]);
        }
        value = value.replace(/^(?:\(\d{1,3}\))+/, '').trim();
        if (value) add(label, /^\d{1,3}$/.test(value) ? (numbers.get(+value) ?? value) : value);
      }
    }
    // Random access skips large mdat, APIC, picture and PCM chunks. Limit
    // both I/O and work, even for an input with thousands of tiny chunks.
    let budget = maxBytes,
      reads = 256;
    async function bytes(at, n) {
      if (
        !permitted() ||
        --reads < 0 ||
        !Number.isSafeInteger(at) ||
        !Number.isSafeInteger(n) ||
        at < 0 ||
        n < 0 ||
        n > budget ||
        at + n > file.size
      )
        throw Error('Metadata bounds');
      budget -= n;
      const data = new Uint8Array(await file.slice(at, at + n).arrayBuffer());
      if (data.length !== n) throw Error('Short read');
      return data;
    }
    async function id3(start, end) {
      if (start + 10 > end) return;
      const h = await bytes(start, 10),
        version = h[3],
        size = sync(h, 6);
      if (
        ascii(h, 0, 3) !== 'ID3' ||
        ![2, 3, 4].includes(version) ||
        size < 0 ||
        start + 10 + size > end ||
        (version === 2 && h[5] & 64)
      )
        return;
      const label = 'ID3v2.' + version;
      const tag = start + 10;
      let limit = size,
        cursor = 0;
      // v2.2/v2.3 unsynchronise the entire tag before measuring frames.
      let unpacked;
      if (version < 4 && h[5] & 128) {
        if (size > budget - 128) return;
        unpacked = unsync(await bytes(tag, size));
        limit = unpacked.length;
      }
      const get = (at, n) => (unpacked ? unpacked.subarray(at, at + n) : bytes(tag + at, n));
      if (version >= 3 && h[5] & 64) {
        if (limit < 4) return;
        const ex = await get(0, 4);
        cursor = version === 4 ? sync(ex, 0) : uint(ex, 0) + 4;
        if (cursor < 6 || cursor > limit) return;
      }
      const header = version === 2 ? 6 : 10;
      for (let k = 0; k < 128 && cursor + header <= limit; k++) {
        const f = await get(cursor, header);
        const key = ascii(f, 0, version === 2 ? 3 : 4);
        if (!/^[A-Z0-9]+$/.test(key)) break;
        const length = version === 2 ? u24(f, 3) : version === 4 ? sync(f, 4) : uint(f, 4);
        cursor += header;
        if (length <= 0 || cursor + length > limit) break;
        const flags = f[9] || 0;
        const encoded = version === 4 ? flags & 12 : flags & 192;
        if (key === (version === 2 ? 'TCO' : 'TCON') && length <= maxField && !encoded) {
          let body = await get(cursor, length);
          if (version === 4 && (h[5] & 128 || flags & 2)) body = unsync(body);
          const prefix =
            version === 4 ? Number(!!(flags & 64)) + (flags & 1) * 4 : Number(!!(flags & 32));
          if (prefix + 1 < body.length)
            id3Genre(label, decode(body.subarray(prefix + 1), body[prefix]));
        }
        cursor += length;
      }
    }
    async function wav(limit) {
      for (let at = 12, k = 0; at + 8 <= limit && k < 96; k++) {
        const b = await bytes(at, 8);
        const kind = ascii(b, 0, 4),
          n = uint(b, 4, true);
        const end = at + 8 + n;
        if (end > limit) return;
        if (kind.toLowerCase() === 'id3 ') await id3(at + 8, end);
        if (kind === 'LIST' && n >= 4 && ascii(await bytes(at + 8, 4), 0, 4) === 'INFO') {
          for (let pos = at + 12; pos + 8 <= end; ) {
            const field = await bytes(pos, 8),
              length = uint(field, 4, true);
            if (pos + 8 + length > end) return;
            if (ascii(field, 0, 4) === 'IGNR' && length <= maxField)
              add('WAV INFO', decode(await bytes(pos + 8, length)));
            pos += 8 + length + (length & 1);
          }
        }
        at = end + (n & 1);
      }
    }
    function comments(data, label) {
      if (data.length < 8) return;
      const vendor = uint(data, 0, true);
      if (vendor + 8 > data.length) return;
      const count = uint(data, vendor + 4, true);
      let at = vendor + 8;
      for (let i = 0; i < count && i < 4096 && at + 4 <= data.length; i++) {
        const n = uint(data, at, true);
        at += 4;
        if (at + n > data.length) return;
        if (n >= 6 && n <= maxField && ascii(data, at, 6).toUpperCase() === 'GENRE=')
          add(label, decode(data.subarray(at + 6, at + n)));
        at += n;
      }
    }
    async function flac() {
      let at = 4;
      for (let i = 0; i < 96 && at + 4 <= file.size; i++) {
        const b = await bytes(at, 4),
          n = u24(b, 1);
        at += 4;
        if (at + n > file.size) return;
        if ((b[0] & 127) === 4 && n <= budget) comments(await bytes(at, n), 'FLAC');
        if (b[0] & 128) return;
        at += n;
      }
    }
    async function ogg() {
      // Reconstruct the comment packet across lacing segments and pages.
      let at = 0,
        stream,
        codec,
        parts = [],
        length = 0;
      for (let page = 0; page < 128 && at + 27 <= file.size; page++) {
        const header = await bytes(at, 27);
        if (ascii(header, 0, 4) !== 'OggS' || header[4] !== 0) return;
        const serial = uint(header, 14, true);
        stream ??= serial;
        const laces = await bytes(at + 27, header[26]);
        const size = laces.reduce((a, b) => a + b, 0);
        const start = at + 27 + laces.length;
        at = start + size;
        if (at > file.size) return;
        if (stream !== serial) continue;
        if (Boolean(header[5] & 1) !== Boolean(parts.length)) return;
        const body = await bytes(start, size);
        let cursor = 0;
        for (const count of laces) {
          parts.push(body.subarray(cursor, cursor + count));
          cursor += count;
          length += count;
          if (count === 255) continue;
          const data = new Uint8Array(length);
          let pos = 0;
          for (const part of parts) {
            data.set(part, pos);
            pos += part.length;
          }
          parts = [];
          length = 0;
          if (!codec) {
            if (ascii(data, 0, 8) === 'OpusHead') codec = 'Opus';
            else if (ascii(data, 0, 7) === '\x01vorbis') codec = 'Vorbis';
            else return;
          } else {
            if (codec === 'Opus' && ascii(data, 0, 8) === 'OpusTags')
              comments(data.subarray(8), 'Opus');
            if (codec === 'Vorbis' && ascii(data, 0, 7) === '\x03vorbis')
              comments(data.subarray(7), 'Vorbis');
            return;
          }
        }
      }
    }
    async function mp4(start, limit, parent) {
      for (let at = start; at + 8 <= limit; ) {
        const b = await bytes(at, 8),
          kind = ascii(b, 4, 4);
        let size = uint(b, 0),
          payload = at + 8;
        if (size === 1) {
          const ext = await bytes(payload, 8);
          size = uint(ext, 0) * 4294967296 + uint(ext, 4);
          payload += 8;
        } else if (!size) size = limit - at;
        const end = at + size;
        if (!Number.isSafeInteger(end) || end <= at || end > limit || end < payload) return;
        if (
          (kind === 'moov' && !parent) ||
          (kind === 'udta' && parent === 'moov') ||
          (kind === 'meta' && (parent === 'udta' || parent === 'moov')) ||
          (kind === 'ilst' && parent === 'meta') ||
          (['©gen', 'gnre'].includes(kind) && parent === 'ilst')
        ) {
          await mp4(payload + (kind === 'meta' ? 4 : 0), end, kind);
        } else if (
          kind === 'data' &&
          ['©gen', 'gnre'].includes(parent) &&
          end - payload >= (parent === 'gnre' ? 10 : 9) &&
          end - payload <= maxField
        ) {
          const data = await bytes(payload, end - payload);
          if (parent === 'gnre') {
            const code = ((data[8] << 8) | data[9]) - 1;
            if (code >= 0 && code < 255) id3Genre('MP4', String(code));
          } else add('MP4', decode(data.subarray(8), data[3] === 2 ? 2 : 3));
        }
        at = end;
      }
    }
    try {
      const head = await bytes(0, Math.min(12, file.size)),
        signature = ascii(head, 0, 4);
      if (signature === 'fLaC') await flac();
      else if (signature === 'OggS') await ogg();
      else if (signature === 'RIFF' && ascii(head, 8, 4) === 'WAVE')
        await wav(Math.min(file.size, 8 + uint(head, 4, true)));
      else if (ascii(head, 4, 4) === 'ftyp') await mp4(0, file.size, '');
      else {
        if (ascii(head, 0, 3) === 'ID3') await id3(0, file.size);
        if (!genres.length && file.size >= 128) {
          const tail = await bytes(file.size - 128, 128);
          if (ascii(tail, 0, 3) === 'TAG' && tail[127] !== 255)
            id3Genre('ID3v1', String(tail[127]));
        }
      }
    } catch {
      // A damaged or unreadable tag must never prevent audio playback.
    }
    return { genres, format };
  }
  return { read, classify };
}
