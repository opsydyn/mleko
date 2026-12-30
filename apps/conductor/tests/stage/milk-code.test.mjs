import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { milkCore as milk } from '../../src/milk/core.mjs';

const score = readFileSync(new URL('../../Ibiza.mleko', import.meta.url), 'utf8');
const read = (text) => milk.readScore(text).preset;
const bytes = (text, original = false) => Buffer.from(milk.exportMilk(read(text), original));
const attach = (raw) => milk.importScore(Buffer.from(raw), 'New.milk', score, { programs: true });
const before = '    original : Milk.Source';
const add = (text, body) => text.replace(before, body + '\n' + before);

test('Ibiza exposes its complete program and preserves the exact original source', () => {
  const { preset: p, code } = milk.readScore(score);
  assert.equal(p.changed, 0);
  assert.equal(Object.keys(p.properties).length, 212);
  assert.equal(p.blocks.length, 107);
  assert.equal(new Set(p.blocks.map((b) => b.name)).size, 12);
  for (const b of p.blocks) {
    assert.ok(Object.isFrozen(b) && Number.isInteger(b.offset));
    assert.ok(score.slice(b.offset).startsWith(b.text.replace(/^\x60/, '')));
  }
  assert.equal(
    createHash('sha256').update(bytes(score)).digest('hex'),
    '1a7b3f20e334198368ddd9ca34e07d9acbbf1ad5b9731df9df4182c85d5803f5'
  );
  assert.equal(milk.importScore(bytes(score), p.filename, code, { programs: true }), score);
  const authored = read(score.replace(/^    original : .*\n/m, ''));
  assert.equal(authored.originalLength, 0);
  const programs = (p) => p.blocks.map(({ key, text }) => [key, text]);
  assert.deepEqual(programs(authored), programs(p));
});

test('typed edits become runtime blocks and change only matching source spans', () => {
  const edits = [
    ['0.87*eb', '0.64*eb'],
    ['float3 top = float3(0.015', 'float3 top = float3(0.231'],
    ['rad=0.149', 'rad=0.081'],
  ];
  const change = (text) => edits.reduce((out, pair) => out.replace(...pair), text);
  const text = change(score);
  const p = read(text);
  assert.equal(p.changed, 3);
  assert.deepEqual(bytes(text, true), bytes(score));
  assert.equal(bytes(text).toString(), change(bytes(score).toString()));
  for (const [, replacement] of edits) {
    const line = p.blocks.find((b) => b.text.includes(replacement));
    assert.ok(line && text.slice(line.offset).startsWith(line.text.replace(/^\x60/, '')));
  }
});

test('new stages, additional lines, empty overrides and reverting all preserve unrelated bytes', () => {
  const raw = '[preset00]\r\nPER_FRAME_1 = x=2;\n# retain\r\ncomp_1=`ret=float3(1,1,1);';
  const base = attach(raw);
  assert.deepEqual(bytes(base), Buffer.from(raw));
  const body = '    waves[1].point : Milk.WaveProgram = """\n      x=sample;\n    """';
  const extended = add(base.replace('x=2;', 'x=3;\n      y=4;'), body);
  assert.equal(
    bytes(extended).toString(),
    '[preset00]\r\nwave_1_per_point1=x=sample;\r\nPER_FRAME_1 = x=3;\r\nper_frame_2=y=4;\n# retain\r\ncomp_1=`ret=float3(1,1,1);'
  );
  const cleared = base.replace('      x=2;\n', '');
  assert.equal(bytes(cleared).toString(), raw.replace('PER_FRAME_1 = x=2;\n', ''));
  assert.deepEqual(
    read(cleared).blocks.map((b) => b.name),
    ['comp']
  );
  assert.equal(bytes(cleared.replace(/    frame : .*\n    """\n/, '')).toString(), raw);
  const warp = '    warp.shader : Milk.WarpShader = """\n      ret=GetMain(uv);\n    """';
  assert.equal(
    bytes(add(attach('[preset00]'), warp)).toString(),
    '[preset00]\nwarp_1=`ret=GetMain(uv);'
  );
});

test('program bodies are isolated from native bindings, braces and comments', () => {
  const raw = '[preset00]\r\ncomp_2=`source hidden : Milk.Preset = xxx\ncomp_1=`# line\ncomp_3=`}';
  const visible = attach(raw);
  assert.deepEqual(bytes(visible), Buffer.from(raw));
  assert.equal(read(visible).blocks[0].text, '`# line');
  assert.equal(
    bytes(visible.replace('# line', '// début 💫')).toString(),
    raw.replace('# line', '// début 💫')
  );
  assert.equal(bytes(visible.replaceAll('\n', '\r\n')).toString(), raw);
  assert.throws(() => read(visible + '\nsource bad : Milk.Preset'), /one Milk.Preset/);
});

test('invalid program declarations fail with a score location', () => {
  for (const [body, message] of [
    ['pixel : Milk.Frame = """\n"""', /expects Milk.Pixel/],
    ['waves[4].point : Milk.WaveProgram = """\n"""', /Unknown Milk program/],
    ['init : Milk.Init = """\n"""\ninit : Milk.Init = """\n"""', /Duplicate Milk program/],
    ['warp.shader : Milk.WarpShader = """\n{', /Missing closing/],
    ['frame : Milk.Frame = """\nfoo\0\n"""', /Invalid Milk/],
  ]) {
    assert.throws(
      () => read(add(attach('[preset00]'), body)),
      (err) => message.test(err.message) && err.offset > 0
    );
  }
});

test('irregular, ambiguous and over-budget visible bodies fall back to the lossless archive', () => {
  const raw = '[preset00]\nper_frame_2=x=1;\ncomp_1=`"""\nwarp_1=`a\nwarp_1=`b';
  const packed = attach(raw);
  assert.deepEqual(bytes(packed), Buffer.from(raw));
  assert.ok(!packed.includes('"""'));
  assert.throws(() => read(add(packed, 'frame : Milk.Frame = """\n"""')), /gaps or duplicate/);
  const large = '[preset00]\nper_frame_1=//'.padEnd(260000, 'x');
  const valid = attach(large);
  assert.ok(!valid.includes('"""'));
  assert.deepEqual(bytes(valid), Buffer.from(large));
});
