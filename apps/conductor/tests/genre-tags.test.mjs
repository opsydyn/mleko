import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenreTags } from '../src/genre-tags.mjs';

const { read, classify } = createGenreTags();
const none = { genres: [], format: '' };
// Header-only fixtures. No audio is required to exercise the metadata path.
const blob = (...parts) => new Blob(parts);
const join = (...parts) => Buffer.concat(parts.map((p) => Buffer.from(p)));
function uint(n, little = false) {
  const b = Buffer.alloc(4);
  if (little) b.writeUInt32LE(n);
  else b.writeUInt32BE(n);
  return b;
}
const le = (n) => uint(n, true);
const sync = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
function id3(version, body, flags = 0) {
  return join('ID3', [version, 0, flags], sync(body.length), body);
}
function frame(version, body, flags = 0, kind = 'TCON') {
  if (version === 2) return join('TCO', uint(body.length).subarray(1), body);
  return join(kind, version === 4 ? sync(body.length) : uint(body.length), [0, flags], body);
}
const v1 = (genre) => join('TAG', Buffer.alloc(124), [genre]);

test('Genre family uses the first recognized explicit value, with bounded word matches', () => {
  for (const name of [
    '31',
    '(31)',
    'Psytrance',
    'Goa-Trance',
    'Progressive Trance',
    'DARKPSYTRANCE',
    'Tránce',
  ])
    assert.equal(classify([name]), 'trance', name);
  for (const name of [
    '(18)Minimal',
    '18',
    'Minimal Techno',
    'deeptechno',
    'Techno-Industrial',
    'Melodic Techno',
  ])
    assert.equal(classify([name]), 'techno', name);
  for (const name of [
    '9',
    '22',
    'Death Metal',
    'Thrashmetal',
    'Black Metal',
    'METALCORE',
    'Heavy.Metal',
  ])
    assert.equal(classify([name]), 'metal', name);
  for (const name of [
    null,
    undefined,
    '',
    'Electronic',
    'Experimental',
    'Entranced',
    'Technology',
    'Metallica',
    'Nonmetal',
    'Technopolis',
    '319',
    '19',
  ])
    assert.equal(classify([name]), 'other', String(name));
  assert.equal(classify(['Dance', 'melodic techno / trance', 'Death Metal']), 'techno');
  assert.equal(classify(['metal;trance']), 'metal');
});

test('ID3 TCO and TCON decode genre lists, numeric references and major encodings', async () => {
  for (const [version, body, expected] of [
    [2, join([0], '(31)(9)Psytrance'), ['Trance', 'Metal', 'Psytrance']],
    [3, join([1, 255, 254], Buffer.from('Death Metal\0', 'utf16le')), ['Death Metal']],
    [3, join([1, 254, 255], Buffer.from('Hard Techno', 'utf16le').swap16()), ['Hard Techno']],
    [4, join([2], Buffer.from('Trance', 'utf16le').swap16()), ['Trance']],
    [4, join([3], '18\0Black Metal\0Tránce'), ['Techno', 'Black Metal', 'Tránce']],
    [4, join([3], 'x'.repeat(150), ';Techno'), ['x'.repeat(150), 'Techno']],
  ])
    assert.deepEqual(await read(blob(id3(version, frame(version, body)))), {
      genres: expected,
      format: 'ID3v2.' + version,
    });
});

test('ID3 extension headers, grouping, data length indicators and unsynchronisation', async () => {
  const text = join([1, 255, 254], Buffer.from('Techno', 'utf16le'));
  const stuffed = join([1, 255, 0, 254], text.subarray(3));
  const tag3 = id3(3, join(uint(6), Buffer.alloc(6), frame(3, join([42], text), 32)), 64);
  const tag4 = id3(
    4,
    join(sync(6), [1, 0], frame(4, join([42], sync(text.length), stuffed), 67)),
    64
  );
  const unsynced = id3(3, join(frame(3, text).subarray(0, 10), stuffed), 128);
  for (const tag of [tag3, tag4, unsynced])
    assert.deepEqual((await read(blob(tag))).genres, ['Techno']);
});

test('ID3v1 fallback never replaces an explicit unsupported genre or uses a title', async () => {
  const tag = id3(3, join(frame(3, join([0], 'Trance'), 0, 'TIT2'), frame(3, join([0], 'Folk'))));
  assert.deepEqual(await read(blob(tag, v1(9))), { genres: ['Folk'], format: 'ID3v2.3' });
  assert.deepEqual(await read(blob(v1(9))), { genres: ['Metal'], format: 'ID3v1' });
  assert.deepEqual(await read(blob(v1(255))), none);
  assert.deepEqual(
    await read(
      Object.assign(blob(id3(4, frame(4, join([3], 'Metal'), 0, 'TIT2'))), {
        name: 'trance_techno.mp3',
      })
    ),
    none
  );
});

function riff(kind, data) {
  return join(kind, le(data.length), data, Buffer.alloc(data.length % 2));
}
test('RIFF respects odd-length chunk padding, INFO IGNR, embedded ID3 and field names', async () => {
  const wave = (chunk) => blob(riff('RIFF', join('WAVE', riff('JUNK', 'abc'), chunk)));
  const list = riff('LIST', join('INFO', riff('INAM', 'Metal'), riff('IGNR', 'Goa Trance\0')));
  assert.deepEqual(await read(wave(list)), { genres: ['Goa Trance'], format: 'WAV INFO' });
  const embedded = riff('id3 ', id3(3, frame(3, join([0], '(18)'))));
  assert.deepEqual(await read(wave(embedded)), { genres: ['Techno'], format: 'ID3v2.3' });
  assert.deepEqual(await read(wave(riff('data', 'IGNR Trance'))), none);
});

function comments(...fields) {
  return join(
    le(3),
    'app',
    le(fields.length),
    ...fields.map((f) => join(le(Buffer.byteLength(f)), f))
  );
}
function flac(fields) {
  return join(
    'fLaC',
    [0, 0, 0, 34],
    Buffer.alloc(34),
    [132],
    uint(fields.length).subarray(1),
    fields
  );
}
test('FLAC reads repeated UTF-8 comments and ignores unrelated fields', async () => {
  const tag = flac(
    comments(
      'TITLE=Trance',
      'COMMENT=GENRE=Techno',
      'genre=Métal',
      'Genre=Métal',
      'GENRE=Ambient;Folk'
    )
  );
  assert.deepEqual(await read(blob(tag)), { genres: ['Métal', 'Ambient', 'Folk'], format: 'FLAC' });
  assert.deepEqual(await read(blob(flac(comments('MOOD=Trance')))), none);
});

function page(laces, data, flags = 0) {
  return join('OggS', [0, flags], Buffer.alloc(20), [laces.length], laces, data);
}
test('Ogg reconstructs Opus tags across pages and Vorbis packets on one page', async () => {
  const tag = join('OpusTags', comments('TITLE=' + 'x'.repeat(245), 'GENRE=Hard Techno'));
  const head = page([8, 255], join('OpusHead', tag.subarray(0, 255)), 2);
  const tail = page([tag.length - 255], tag.subarray(255), 1);
  assert.deepEqual(await read(blob(head, tail)), { genres: ['Hard Techno'], format: 'Opus' });
  const comment = join('\x03vorbis', comments('GENRE=Death Metal'), [1]);
  const ogg = page([7, comment.length], join('\x01vorbis', comment), 2);
  assert.deepEqual(await read(blob(ogg)), { genres: ['Death Metal'], format: 'Vorbis' });
  assert.deepEqual(await read(blob(head)), none);
});

function atom(name, data) {
  return join(uint(8 + data.length), Buffer.from(name, 'latin1'), data);
}
const ftyp = atom('ftyp', 'M4A ');
const moov = (name, data) =>
  atom(
    'moov',
    atom('udta', atom('meta', join(uint(0), atom('ilst', atom(name, atom('data', data))))))
  );
test('MP4 accepts iTunes text genre and one-based numeric gnre only', async () => {
  const text = join(uint(1), uint(0), 'Psytrance');
  assert.deepEqual(await read(blob(ftyp, moov('©gen', text))), {
    genres: ['Psytrance'],
    format: 'MP4',
  });
  assert.deepEqual(await read(blob(ftyp, moov('gnre', join(uint(0), uint(0), [0, 19])))), {
    genres: ['Techno'],
    format: 'MP4',
  });
  assert.deepEqual(await read(blob(ftyp, moov('©nam', text))), none);
});

test('MP4 random access skips a 5 GiB mdat without loading it', async () => {
  const prefix = join(ftyp, uint(1), 'mdat', uint(1), uint(1024 ** 3));
  const at = ftyp.length + 5 * 1024 ** 3;
  const suffix = moov('©gen', join(uint(1), uint(0), 'Black Metal'));
  let fetched = 0;
  const file = {
    size: at + suffix.length,
    slice(start, end) {
      fetched += end - start;
      return start >= at
        ? blob(suffix.subarray(start - at, end - at))
        : blob(prefix.subarray(start, end));
    },
  };
  assert.deepEqual(await read(file), { genres: ['Black Metal'], format: 'MP4' });
  assert.ok(fetched < 256);
});

test('Unreadable, malformed and oversized tag payloads leave playback possible', async () => {
  const bad = [
    blob('ID3', [3, 0, 0, 255, 255, 255, 255, 1, 1]),
    blob(id3(4, frame(4, join([3], 'Trance'), 4))),
    blob(id3(4, frame(4, join([3], 'Metal'.repeat(1000))))),
    blob('RIFF', le(12), 'WAVELIST', le(1000)),
    blob('OggS', Buffer.alloc(22), [255]),
    blob(flac(join(le(0), le(1), le(0xffffffff), 'GENRE=Metal'))),
    blob(ftyp, uint(1), 'moov', uint(0xffffffff), uint(0xffffffff)),
    {
      size: 400,
      slice() {
        throw Error('Unreadable');
      },
    },
    null,
  ];
  for (const file of bad) assert.deepEqual(await read(file), none);
  const untrusted = blob(ftyp, Buffer.concat(Array.from({ length: 500 }, () => atom('free', ''))));
  let reads = 0;
  assert.deepEqual(
    await read({
      size: untrusted.size,
      slice(start, end) {
        reads++;
        return untrusted.slice(start, end);
      },
    }),
    none
  );
  assert.ok(reads <= 256);
});
