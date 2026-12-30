import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import { createScoreArchive } from '../src/archive.mjs';

const { pack, unpack } = createScoreArchive();
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const sample = { 'A.mleko': 'abc' };
const directory = (zip) => zip.readUInt32LE(zip.length - 6);

// Feed arbitrary bytes through the decoder. Make a structurally valid,
// one-file ZIP, independently computing checksums and compression in Node.
function payload(bytes, size = bytes.length, method = 8) {
  const zip = Buffer.from(pack(sample));
  const compressed = method === 8 ? deflateRawSync(bytes) : bytes;
  const original = directory(zip);
  const position = original - 3 + compressed.length;
  for (const base of [4, original + 6]) {
    zip.writeUInt16LE(method, base + 4);
    zip.writeUInt32LE(crc32(bytes), base + 10);
    zip.writeUInt32LE(compressed.length, base + 14);
    zip.writeUInt32LE(size, base + 18);
  }
  zip.writeUInt32LE(position, zip.length - 6);
  return Buffer.concat([zip.subarray(0, original - 3), compressed, zip.subarray(original)]);
}

test('the four Moiré sources survive a deterministic, uncompressed project download', async () => {
  const files = Object.fromEntries(
    ['Moire.mleko', 'Taffeta.mleko', 'Midway.mleko', 'Ice.mleko'].map((path) => [path, read(path)])
  );
  const zip = pack(files);
  assert.deepEqual(zip, pack(files));
  const header = new DataView(zip.buffer);
  assert.equal(header.getUint16(8, true), 0);
  assert.equal(header.getUint32(14, true), crc32(files['Moire.mleko']));
  assert.deepEqual({ ...(await unpack(zip.buffer)) }, files);
});

test('UTF-8 paths, BOM, empty files, CRLF and nonzero byte offsets round-trip', async () => {
  const files = { 'Café/🪩.mleko': '\ufeff# ✨\r\n', 'A.mleko': '', '__proto__/B.mleko': 'b' };
  const zip = pack(files);
  const padded = new Uint8Array(zip.length + 18);
  padded.set(zip, 7);
  const copy = await unpack(padded.subarray(7, 7 + zip.length));
  assert.equal(Object.getPrototypeOf(copy), null);
  assert.deepEqual({ ...copy }, files);
});

test('a deflated Python stream with data descriptors, a directory and an archive comment', async () => {
  // Python zipfile.ZipFile(nonseekable, 'w', ZIP_DEFLATED).
  const zip = Buffer.from(
    'UEsDBBQACAAIAKJomF0AAAAAAAAAAAAAAAAGAAAAc3RhZ2UvAwBQSwcIAAAAAAIAAAAAAAAAUEsDBBQACAgIAKJomF0AAAAAAAAAAAAAAAARAAAAc3RhZ2Uvw4ljaG8ubWxla297v3u/ssKjOSt4uYqT84tSFZRckzPylRSqa3m5AFBLBwgdJwlPHQAAABsAAABQSwECFAMUAAgACACiaJhdAAAAAAIAAAAAAAAABgAAAAAAAAAAABAA/UEAAAAAc3RhZ2UvUEsBAhQDFAAICAgAomiYXR0nCU8dAAAAGwAAABEAAAAAAAAAAAAAAIABNgAAAHN0YWdlL8OJY2hvLm1sZWtvUEsFBgAAAAACAAIAcwAAAJIAAAAWAE1sZWtvIHdpdGggZGlyZWN0b3JpZXM=',
    'base64'
  );
  assert.deepEqual(
    { ...(await unpack(zip)) },
    { 'stage/Écho.mleko': '\ufeff# ✨\r\nscore "Echo" {}\r\n' }
  );
  zip[44] ^= 1;
  await assert.rejects(unpack(zip), /Damaged/);
});

test('both directions enforce project limits in UTF-8 bytes', async () => {
  const page = 'é'.repeat(256 * 1024);
  const files = Object.fromEntries(
    Array.from({ length: 32 }, (_, i) => [i + '.mleko', i < 4 ? page : ''])
  );
  assert.deepEqual({ ...(await unpack(pack(files))) }, files);
  assert.throws(() => pack({}), /No .mleko/);
  assert.throws(() => pack({ ...files, 'extra.mleko': '' }), /32 files/);
  assert.throws(() => pack({ ...files, '4.mleko': 'x' }), /2 MiB/);
  assert.throws(() => pack({ 'A.mleko': page + 'x' }), /512 KiB/);
  await assert.rejects(unpack(new Uint8Array(4 * 1024 * 1024 + 1)), /4 MiB/);
  await assert.rejects(unpack(payload(Buffer.from('a'), 524289)), /512 KiB/);
});

test('actual inflate length and text validity are checked even with forged metadata', async () => {
  await assert.rejects(unpack(payload(Buffer.alloc(2 * 1024 * 1024), 100)), /compressed/);
  await assert.rejects(unpack(payload(Buffer.from('abc'), 4)), /compressed/);
  await assert.rejects(unpack(payload(Buffer.from([0xff]))), /UTF-8/);
  await assert.rejects(unpack(payload(Buffer.from([0xff]), 1, 0)), /UTF-8/);
  assert.throws(() => pack({ 'Bad.mleko': '\ud800' }), /Unicode/);
});

test('paths must designate unique, local score files and regular directories', async () => {
  for (const path of [
    '../A.mleko',
    '/A.mleko',
    'a//b.mleko',
    'a/./b.mleko',
    'C:\\b.mleko',
    'B\0.mleko',
    'a/.. /B.mleko',
    'b.txt',
  ]) {
    assert.throws(() => pack({ [path]: '' }), /path|.mleko/);
  }
  assert.throws(() => pack({ 'd.mleko': '', 'd.mleko/B.mleko': '' }), /conflicts/);
  assert.throws(() => pack({ 'd.mleko/B.mleko': '', 'd.mleko': '' }), /conflicts/);
  const change = (files, from, to) =>
    Buffer.from(Buffer.from(pack(files)).toString('latin1').replaceAll(from, to), 'latin1');
  await assert.rejects(unpack(change({ 'aa/B.mleko': '' }, 'aa/', '../')), /path/);
  await assert.rejects(
    unpack(change({ ...sample, 'B.mleko': '' }, 'B.mleko', 'A.mleko')),
    /Duplicate/
  );
  const link = Buffer.from(pack(sample));
  link.writeUInt16LE(0o120777, directory(link) + 40);
  await assert.rejects(unpack(link), /links/);
});

test('damaged payload, header mismatches, unknown methods and truncated input fail closed', async () => {
  const zip = Buffer.from(pack(sample));
  for (const n of [0, 1, 20, 22, zip.length - 1]) {
    await assert.rejects(unpack(zip.subarray(0, n)), /ZIP/);
  }
  for (const [at, message] of [
    [directory(zip) - 1, /checksum/],
    [30, /Damaged/],
    [directory(zip) + 10, /deflated/],
    [directory(zip) + 8, /unencrypted/],
    [directory(zip) + 42, /Damaged/],
    [zip.length - 6, /Damaged/],
  ]) {
    const bad = Buffer.from(zip);
    bad[at] ^= 1;
    await assert.rejects(unpack(bad), message);
  }
});
