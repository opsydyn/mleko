import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromaHarness} from '../tools/check-chroma.mjs';

const {analyse, wasm, blocks} = chromaHarness();

test('pitch frames cover fractional final hops and preserve digital silence', () => {
  for (const rate of [3000,4499,4500,11025,44100,48000,96000,384000]) {
    const channel = new Float32Array(rate+1);
    const out = analyse(channel,null,rate);
    assert.equal(out.length,21*12);
    assert(out.every(x => x === 0));
    assert.equal(analyse(channel.subarray(1),channel.subarray(1),rate).length,20*12);
  }
});

test('pitch analysis reuses bounded scratch after memory growth and shorter input', () => {
  const input = new Float32Array(48000*4);
  const out = analyse(input,null,48000);
  const count = blocks.length;
  wasm.memory.grow(1);
  assert.deepEqual(analyse(input,null,48000),out);
  assert.equal(analyse(input.subarray(0,1),null,48000).length,12);
  assert.equal(analyse(input.subarray(0,0),null,48000).length,0);
  assert.equal(blocks.length,count);
});

test('invalid rates, unequal channels and nonfinite pitch input fail closed', () => {
  const channel = new Float32Array(48000);
  for (const rate of [2999,48000.1,384001,Infinity,NaN])
    assert.throws(() => analyse(channel,null,rate),RangeError);
  assert.throws(() => analyse(channel,channel.subarray(1),48000),RangeError);
  for (const invalid of [Infinity,-Infinity,NaN]) {
    channel[24000] = invalid;
    assert.throws(() => analyse(channel,null,48000),/pitch analysis/);
  }
});
