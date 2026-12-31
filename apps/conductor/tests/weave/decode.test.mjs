import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { decodeAudio } from '../../weave/src/decode.mjs';

const asBuffer = (b) => Uint8Array.from(b).buffer;
const label = (s) => Buffer.from(s, 'ascii');
function chunk(name, body, little = true) {
  const size = Buffer.alloc(4);
  size[little ? 'writeUInt32LE' : 'writeUInt32BE'](body.length);
  return Buffer.concat([label(name), size, body, Buffer.alloc(body.length & 1)]);
}
function wave(samples, { rate = 96000, bits = 16, channels = 2, float = false, mask } = {}) {
  const extended = mask !== undefined;
  const fmt = Buffer.alloc(extended ? 40 : 16),
    code = float ? 3 : 1;
  fmt.writeUInt16LE(extended ? 65534 : code, 0);
  fmt.writeUInt16LE(channels, 2);
  fmt.writeUInt32LE(rate, 4);
  fmt.writeUInt32LE((rate * channels * bits) / 8, 8);
  fmt.writeUInt16LE((channels * bits) / 8, 12);
  fmt.writeUInt16LE(bits, 14);
  if (extended) {
    fmt.writeUInt16LE(22, 16);
    fmt.writeUInt16LE(bits, 18);
    fmt.writeUInt32LE(mask, 20);
    fmt.writeUInt32LE(code, 24);
    Buffer.from('00001000800000aa00389b71', 'hex').copy(fmt, 28);
  }
  const bytes = Buffer.alloc((samples.length * bits) / 8);
  samples.forEach((v, i) => {
    const p = (i * bits) / 8;
    if (float && bits === 32) bytes.writeFloatLE(v, p);
    else if (float && bits === 64) bytes.writeDoubleLE(v, p);
    else if (bits === 8) bytes.writeUInt8(v, p);
    else bytes.writeIntLE(v, p, bits / 8);
  });
  return asBuffer(
    chunk(
      'RIFF',
      Buffer.concat([
        label('WAVE'),
        chunk('JUNK', Buffer.of(1)),
        chunk('fmt ', fmt),
        chunk('data', bytes),
      ])
    )
  );
}

test('standalone WAV reader handles chunk padding, channel order and 24-bit precision', async () => {
  const read = Function('return (' + decodeAudio.toString() + ')')();
  const r = await read(wave([-8388608, 8388607, -1, 1, 0, 0], { bits: 24, mask: 3 }));
  assert.deepEqual([...r.left], [-1, -1 / 8388608, 0]);
  assert.deepEqual([...r.right], [8388607 / 8388608, 1 / 8388608, 0]);
  assert.equal(r.sourceRate, 96000);
  assert.equal(r.rate, 96000);
  assert.equal(r.frames, 3);
  assert.equal(r.channels, 2);
});
test('native unsigned WAV mono is mirrored without a level change', async () => {
  const r = await decodeAudio(wave([0, 128, 255], { channels: 1, rate: 44100, bits: 8 }));
  assert.deepEqual([...r.left], [-1, 0, 127 / 128]);
  assert.deepEqual([...r.right], [...r.left]);
  assert.equal(r.channels, 1);
  assert.match(r.method, /mono/);
});
test('Weave accepts a recording read by the Stage frame in another realm', async () => {
  const bytes = new Uint8Array(wave([-32768, 16384, -8192, 4096]));
  const fromStage = runInNewContext('new Uint8Array(bytes).buffer', { bytes });
  assert.equal(fromStage instanceof ArrayBuffer, false);
  const decoded = await decodeAudio(fromStage);
  assert.deepEqual([...decoded.left], [-1, -0.25]);
  assert.deepEqual([...decoded.right], [0.5, 0.125]);
});
test('32-bit integer endpoints round to float32 and float masters retain overs', async () => {
  const i = await decodeAudio(wave([-2147483648, 2147483647], { bits: 32 }));
  assert.equal(i.left[0], -1);
  assert.equal(i.right[0], 1);
  for (const bits of [32, 64]) {
    const f = await decodeAudio(wave([1.25, -2, 0.5, -0.25], { bits, float: true, rate: 192000 }));
    assert.deepEqual([...f.left], [1.25, 0.5]);
    assert.deepEqual([...f.right], [-2, -0.25]);
    assert.equal(f.rate, 192000);
    await assert.rejects(decodeAudio(wave([0, NaN], { bits, float: true })), /non-finite/i);
  }
});
test('5.1 fold maps centre equally, preserves left location and omits LFE', async () => {
  const r = await decodeAudio(
    wave([1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0], {
      bits: 32,
      channels: 6,
      mask: 63,
      float: true,
    })
  );
  assert.equal(r.channels, 6);
  assert.match(r.method, /LFE omitted/);
  assert.ok(Math.abs(r.left[0] - 1 / (1 + Math.SQRT2)) < 1e-6);
  assert.equal(r.right[0], 0);
  assert.equal(r.left[1], r.right[1]);
  assert.ok(r.left[1] > 0);
  assert.equal(r.left[2], 0);
  assert.equal(r.right[2], 0);
});
test('big-endian AIFF and little-endian AIFC read nonzero SSND offsets', async () => {
  for (const little of [false, true]) {
    const common = Buffer.alloc(little ? 22 : 18);
    common.writeUInt16BE(2, 0);
    common.writeUInt32BE(1, 2);
    common.writeUInt16BE(16, 6);
    Buffer.from('400eac44000000000000', 'hex').copy(common, 8);
    if (little) common.write('sowt', 18);
    const sound = Buffer.alloc(14);
    sound.writeUInt32BE(2, 0);
    sound[little ? 'writeInt16LE' : 'writeInt16BE'](-32768, 10);
    sound[little ? 'writeInt16LE' : 'writeInt16BE'](16384, 12);
    const input = asBuffer(
      chunk(
        'FORM',
        Buffer.concat([
          label(little ? 'AIFC' : 'AIFF'),
          chunk('COMM', common, false),
          chunk('SSND', sound, false),
        ]),
        false
      )
    );
    const r = await decodeAudio(input);
    assert.equal(r.rate, 44100);
    assert.equal(r.frames, 1);
    assert.equal(r.left[0], -1);
    assert.equal(r.right[0], 0.5);
  }
});
test('rejects empty, inconsistent, truncated and invalid sample data', async () => {
  await assert.rejects(decodeAudio(new ArrayBuffer(0)), /incomplete/i);
  await assert.rejects(decodeAudio(wave([])), /sample data/i);
  await assert.rejects(decodeAudio(wave([10])), /frame size/i);
  await assert.rejects(decodeAudio(wave([1, -1], { rate: 0 })), /sample rate/i);
  await assert.rejects(decodeAudio(wave([1, 2]).slice(0, -1)), /truncated/i);
  await assert.rejects(decodeAudio(wave([1, Infinity], { bits: 32, float: true })), /non-finite/i);
});

test('RF64 and BW64 files honour the ds64 data and RIFF sizes', async () => {
  for (const name of ['RF64', 'BW64']) {
    const base = Buffer.from(wave([-32768, 16384]));
    const header = Buffer.alloc(28);
    header.writeBigUInt64LE(BigInt(base.length + 36 - 8), 0);
    header.writeBigUInt64LE(4n, 8);
    header.writeBigUInt64LE(1n, 16);
    const bytes = Buffer.concat([base.subarray(0, 12), chunk('ds64', header), base.subarray(12)]);
    bytes.write(name);
    bytes.writeUInt32LE(0xffffffff, 4);
    bytes.writeUInt32LE(0xffffffff, bytes.indexOf('data') + 4);
    const r = await decodeAudio(asBuffer(bytes));
    assert.deepEqual([...r.left, ...r.right], [-1, 0.5]);
    assert.equal(r.rate, 96000);
    await assert.rejects(decodeAudio(asBuffer(bytes.subarray(0, -1))), /truncated/i);
  }
});
test('unknown or unavailable codec rates are explicit in the browser fallback', async () => {
  const ctor = globalThis.OfflineAudioContext;
  class MockContext {
    constructor(_channels, _length, rate) {
      if (rate !== 48000) throw Error('Only 48000 available');
      this.sampleRate = rate;
    }
    async decodeAudioData() {
      return {
        sampleRate: this.sampleRate,
        length: 2,
        numberOfChannels: 1,
        getChannelData: () => Float32Array.of(0, 0.25),
      };
    }
  }
  try {
    globalThis.OfflineAudioContext = MockContext;
    const a = await decodeAudio(new ArrayBuffer(16));
    assert.equal(a.sourceRate, null);
    assert.match(a.method, /source rate unknown/);
    const f = Buffer.alloc(42);
    f.write('fLaC');
    f.writeUInt32BE(96000 * 4096, 18);
    const b = await decodeAudio(asBuffer(f));
    assert.equal(b.sourceRate, 96000);
    assert.equal(b.rate, 48000);
    assert.match(b.method, /resampled from 96000/);
  } finally {
    if (ctor === undefined) delete globalThis.OfflineAudioContext;
    else globalThis.OfflineAudioContext = ctor;
  }
});
