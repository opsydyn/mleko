// WAV is used both for saved cuts and as a container for the uncompressed
// AIFF files that several browsers cannot open directly. Web Audio handles
// the conversion to 48 kHz, the same as for all other dropped files.
function waveFile(frames, channels, rate, bits, floating = false) {
  const stride = (channels * bits) / 8;
  const bytes = new ArrayBuffer(44 + frames * stride),
    wav = new DataView(bytes);
  const label = (at, s) => {
    for (let i = 0; i < s.length; i++) wav.setUint8(at + i, s.charCodeAt(i));
  };
  label(0, 'RIFF');
  wav.setUint32(4, bytes.byteLength - 8, true);
  label(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, floating ? 3 : 1, true);
  wav.setUint16(22, channels, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * stride, true);
  wav.setUint16(32, stride, true);
  wav.setUint16(34, bits, true);
  label(36, 'data');
  wav.setUint32(40, frames * stride, true);
  return wav;
}
function prepareAudio(bytes) {
  if (bytes.byteLength < 12) return bytes;
  const view = new DataView(bytes);
  const tag = (at) => String.fromCharCode(...new Uint8Array(bytes, at, 4));
  if (tag(0) !== 'FORM' || !['AIFF', 'AIFC'].includes(tag(8))) return bytes;
  const end = Math.min(view.byteLength, 8 + view.getUint32(4));
  let channels,
    frames,
    bits,
    rate,
    start,
    available,
    format = 'NONE';
  for (let offset = 12; offset + 8 <= end; ) {
    const kind = tag(offset),
      size = view.getUint32(offset + 4),
      p = offset + 8;
    if (p + size > end) throw Error('Truncated AIFF');
    if (kind === 'COMM' && size >= 18) {
      channels = view.getUint16(p);
      frames = view.getUint32(p + 2);
      bits = view.getUint16(p + 6);
      const exp = view.getUint16(p + 8) - 16383;
      const mantissa = view.getUint32(p + 10) * 2 ** -31 + view.getUint32(p + 14) * 2 ** -63;
      rate = Math.round(mantissa * 2 ** exp);
      if (tag(8) === 'AIFC') {
        if (size < 22) throw Error('Short AIFF-C header');
        format = tag(p + 18);
      }
    }
    if (kind === 'SSND' && size >= 8) {
      start = p + 8 + view.getUint32(p);
      available = p + size - start;
    }
    offset = p + size + (size & 1);
  }
  if (!['NONE', 'sowt', 'twos', 'FL32', 'fl32'].includes(format)) return bytes;
  const floating = format.toLowerCase() === 'fl32';
  const width = bits / 8,
    length = frames * channels * width;
  if (
    !frames ||
    !start ||
    channels < 1 ||
    channels > 32 ||
    !rate ||
    rate > 384000 ||
    ![8, 16, 24, 32].includes(bits) ||
    (floating && bits !== 32) ||
    length > available
  )
    throw Error('Invalid AIFF format');
  const result = waveFile(frames, channels, rate, bits, floating);
  const input = new Uint8Array(bytes, start, length),
    out = new Uint8Array(result.buffer, 44);
  if (width === 1) {
    for (let i = 0; i < length; i++) out[i] = input[i] ^ 128;
  } else if (format === 'sowt') out.set(input);
  else
    for (let i = 0; i < length; i += width)
      for (let j = 0; j < width; j++) out[i + j] = input[i + width - 1 - j];
  return result.buffer;
}
