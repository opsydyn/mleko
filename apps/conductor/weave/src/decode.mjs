// Self-contained so the offline player can embed this function directly.
// PCM goes straight to the analysis buffers at the file rate. For codecs,
// ask Web Audio to decode at the indicated rate if the browser accepts it.
export async function decodeAudio(bytes) {
  // The shared recording can come from the Stage frame's global object.
  if (Object.prototype.toString.call(bytes) !== '[object ArrayBuffer]' || bytes.byteLength < 12)
    throw Error('Empty or incomplete audio file.');
  const d = new DataView(bytes),
    data = new Uint8Array(bytes),
    length = data.length;
  const tag = (p) => String.fromCharCode(data[p], data[p + 1], data[p + 2], data[p + 3]);
  const validRate = (hz) => Number.isInteger(hz) && hz >= 3000 && hz <= 384000;
  const container = tag(0);

  function wave() {
    const little = container !== 'RIFX',
      rf64 = container === 'RF64' || container === 'BW64';
    const u16 = (p) => d.getUint16(p, little),
      u32 = (p) => d.getUint32(p, little);
    let end = 8 + u32(4),
      largeSize;
    if (rf64) {
      if (length < 48 || tag(12) !== 'ds64' || u32(16) < 28)
        throw Error('Missing RF64 size record.');
      end = 8 + Number(d.getBigUint64(20, true));
      largeSize = Number(d.getBigUint64(28, true));
    }
    if (end > length) throw Error('Truncated WAV file.');
    let start, size, channels, rate, bits, width, stride, format, mask;
    for (let i = 12; i + 8 <= end; ) {
      const id = tag(i),
        p = i + 8;
      let n = u32(i + 4);
      if (rf64 && id === 'data' && n === 0xffffffff) n = largeSize;
      if (p + n > end) throw Error('Truncated WAV chunk.');
      if (id === 'fmt ') {
        if (n < 16) throw Error('Incomplete WAV format.');
        format = u16(p);
        channels = u16(p + 2);
        rate = u32(p + 4);
        stride = u16(p + 12);
        bits = u16(p + 14);
        if (format === 0xfffe) {
          if (n < 40 || u16(p + 16) < 22) throw Error('Incomplete extensible WAV header.');
          const valid = u16(p + 18);
          if (valid > bits) throw Error('Invalid WAV bit depth.');
          mask = u32(p + 20);
          const base = [0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
          format = base.every((b, j) => data[p + 28 + j] === b) ? u32(p + 24) : 0;
        }
      } else if (id === 'data') {
        if (start !== undefined) throw Error('Multiple WAV data chunks are unsupported.');
        start = p;
        size = n;
      }
      i = p + n + (n & 1);
    }
    if (format === undefined || !size) throw Error('WAV has no usable sample data.');
    if (format !== 1 && format !== 3) return { label: 'WAV', rate };
    width = bits / 8;
    if (!stride || stride !== channels * width || size % stride !== 0)
      throw Error('Invalid WAV frame size.');
    return {
      start,
      frames: size / stride,
      channels,
      rate,
      bits,
      little,
      float: format === 3,
      unsigned: true,
      mask,
      label: 'WAV',
    };
  }

  function aiff() {
    const end = 8 + d.getUint32(4);
    if (end > length) throw Error('Truncated AIFF file.');
    let start,
      available,
      frames,
      channels,
      rate,
      bits,
      encoding = 'NONE';
    for (let i = 12; i + 8 <= end; ) {
      const id = tag(i),
        n = d.getUint32(i + 4),
        p = i + 8;
      if (p + n > end) throw Error('Truncated AIFF chunk.');
      if (id === 'COMM') {
        if (n < (tag(8) === 'AIFC' ? 22 : 18)) throw Error('Incomplete AIFF format.');
        channels = d.getUint16(p);
        frames = d.getUint32(p + 2);
        bits = d.getUint16(p + 6);
        const exponent = d.getUint16(p + 8) - 16383;
        const mantissa = d.getUint32(p + 10) * 2 ** -31 + d.getUint32(p + 14) * 2 ** -63;
        rate = Math.round(mantissa * 2 ** exponent);
        if (tag(8) === 'AIFC') encoding = tag(p + 18);
      } else if (id === 'SSND') {
        if (n < 8) throw Error('Incomplete AIFF sound block.');
        const offset = d.getUint32(p);
        start = p + 8 + offset;
        available = n - 8 - offset;
      }
      i = p + n + (n & 1);
    }
    if (!frames || !start || !channels) throw Error('AIFF has no usable sample data.');
    const float = /^fl(32|64)$/i.test(encoding);
    if (!float && !['NONE', 'sowt', 'twos', 'in24', 'in32'].includes(encoding))
      return { label: 'AIFF', rate };
    if (float && bits !== Number(encoding.slice(2))) throw Error('Invalid AIFF float width.');
    if (frames * channels * (bits / 8) > available) throw Error('Truncated AIFF samples.');
    return {
      start,
      frames,
      channels,
      rate,
      bits,
      little: encoding === 'sowt',
      float,
      label: 'AIFF',
    };
  }

  function codec() {
    // Hints only. The browser remains the authority on codec support.
    let p = 0;
    if (tag(0).startsWith('ID3')) {
      for (let j = 6; j < 10; j++) p = p * 128 + (data[j] & 127);
      p += 10;
    }
    if (p + 42 <= length && tag(p) === 'fLaC' && (data[p + 4] & 127) === 0)
      return { label: 'FLAC', rate: d.getUint32(p + 18) >>> 12 };
    if (p + 4 <= length && data[p] === 255 && (data[p + 1] & 0xe0) === 0xe0) {
      const version = (data[p + 1] >> 3) & 3,
        layer = data[p + 1] & 6;
      if (!layer) {
        const rates = [
          96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
        ];
        return { label: 'AAC', rate: rates[(data[p + 2] >> 2) & 15] };
      }
      const rate = [44100, 48000, 32000][(data[p + 2] >> 2) & 3] / [4, 0, 2, 1][version];
      return { label: layer === 2 ? 'MP3' : 'MPEG', rate };
    }
    if (container === 'OggS' || d.getUint32(0) === 0x1a45dfa3) {
      for (let j = 0; j < Math.min(length - 15, 65536); j++) {
        if (data[j] === 79 && tag(j) === 'Opus' && tag(j + 4) === 'Head')
          return { label: 'Opus', rate: 48000 };
        if (data[j] === 1 && tag(j + 1) === 'vorb' && data[j + 5] === 105 && data[j + 6] === 115)
          return { label: 'Vorbis', rate: d.getUint32(j + 12, true) };
      }
    }
    if (tag(4) === 'ftyp') {
      // mp4a/ALAC AudioSampleEntry, inside the movie metadata box.
      for (let i = 0; i + 8 <= length; ) {
        const n = d.getUint32(i);
        if (n < 8 || i + n > length) break;
        if (tag(i + 4) === 'moov') {
          for (let j = i + 8; j + 32 <= i + n; j++) {
            if (![109, 97].includes(data[j])) continue;
            const key = tag(j);
            if ((key === 'mp4a' || key === 'alac') && d.getUint32(j - 4) >= 36)
              return { label: key === 'alac' ? 'ALAC' : 'M4A', rate: d.getUint16(j + 28) };
          }
        }
        i += n;
      }
    }
    return { label: 'Web Audio' };
  }

  function pcm(desc) {
    const { channels, frames, start, little, bits, float, unsigned } = desc;
    if (!validRate(desc.rate) || !frames || !channels || channels > 32)
      throw Error('Unsupported channel count or sample rate.');
    if (!(float ? [32, 64] : [8, 16, 24, 32]).includes(bits))
      throw Error('Unsupported PCM sample width.');
    const width = bits / 8;
    if (start + frames * channels * width > length) throw Error('Truncated PCM data.');
    let read;
    if (float) read = bits === 32 ? (p) => d.getFloat32(p, little) : (p) => d.getFloat64(p, little);
    else if (bits === 8) read = unsigned ? (p) => (data[p] - 128) / 128 : (p) => d.getInt8(p) / 128;
    else if (bits === 16) read = (p) => d.getInt16(p, little) / 32768;
    else if (bits === 24)
      read = little
        ? (p) => (d.getInt16(p + 1, true) * 256 + data[p]) / 8388608
        : (p) => (d.getInt16(p) * 256 + data[p + 2]) / 8388608;
    else read = (p) => d.getInt32(p, little) / 2147483648;
    // Keep samples above full scale. A floating-point master may exceed 0 dBFS.
    const planes = Array.from({ length: channels }, () => new Float32Array(frames));
    for (let c = 0; c < channels; c++) {
      const channel = planes[c],
        stride = width * channels;
      for (let i = 0, p = start + c * width; i < frames; i++, p += stride) channel[i] = read(p);
    }
    return planes;
  }

  const desc =
    ['RIFF', 'RIFX', 'RF64', 'BW64'].includes(container) && tag(8) === 'WAVE'
      ? wave()
      : container === 'FORM' && ['AIFF', 'AIFC'].includes(tag(8))
        ? aiff()
        : codec();
  const sourceRate = validRate(desc.rate) ? desc.rate : null;
  let planes,
    rate = sourceRate,
    method = desc.label;
  if (desc.start !== undefined) {
    planes = pcm(desc);
    method += ' · ' + desc.bits + '-bit ' + (desc.float ? 'float' : 'PCM');
  } else {
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Offline) throw Error('This format needs browser audio decoding.');
    let ctx, buffer;
    try {
      try {
        ctx = new Offline(2, 1, sourceRate || 48000);
      } catch {
        ctx = new Offline(2, 1, 48000);
      }
      buffer = await ctx.decodeAudioData(bytes);
    } catch {
      throw Error('Cannot decode this recording. Try an unprotected WAV, AIFF, FLAC or MP3.');
    }
    rate = buffer.sampleRate;
    if (
      !buffer.length ||
      !validRate(rate) ||
      !buffer.numberOfChannels ||
      buffer.numberOfChannels > 32
    )
      throw Error('Unsupported or empty decoded recording.');
    planes = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    if (method !== 'Web Audio') method += ' · Web Audio';
    if (!sourceRate) method += ' · source rate unknown';
    else if (rate !== sourceRate) method += ' · resampled from ' + sourceRate + ' Hz';
  }
  const channels = planes.length,
    frames = planes[0].length;
  for (const a of planes)
    for (let i = 0; i < frames; i++)
      if (!Number.isFinite(a[i])) throw Error('Audio contains non-finite samples.');
  let left = planes[0],
    right = planes[1] || left;
  if (channels === 1) method += ' · mono mirrored';
  if (channels > 2) {
    // WAVE speaker order or the conventional browser layout. No LFE is
    // folded into the mains. Unknown layouts fall back to channels 1 and 2.
    const conventional = { 3: 7, 4: 51, 5: 55, 6: 63, 7: 1807, 8: 1599 };
    const mask = desc.mask || (desc.label === 'AIFF' ? 0 : conventional[channels]);
    const q = Math.SQRT1_2;
    const weight = {
      1: [1, 0],
      2: [0, 1],
      4: [q, q],
      8: [0, 0],
      16: [q, 0],
      32: [0, q],
      64: [q, 0],
      128: [0, q],
      256: [0.5, 0.5],
      512: [q, 0],
      1024: [0, q],
    };
    const matrix = Object.entries(weight)
      .filter(([bit]) => mask & bit)
      .map(([, pair]) => pair);
    if (matrix.length === channels) {
      const norm = Math.max(...[0, 1].map((side) => matrix.reduce((s, w) => s + w[side], 0)));
      const mix = (side) => {
        const out = new Float32Array(frames);
        for (let i = 0; i < frames; i++) {
          let value = 0;
          for (let c = 0; c < channels; c++) value += planes[c][i] * matrix[c][side];
          out[i] = value / norm;
        }
        return out;
      };
      left = mix(0);
      right = mix(1);
      method += ' · ' + channels + 'ch stereo fold (LFE omitted)';
    } else method += ' · channels 1–2 of ' + channels;
  }
  return { left, right, rate, frames, channels, sourceRate, method };
}
