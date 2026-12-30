import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createTakeModel } from '../src/takes.mjs';

const file = name => new URL('../' + name, import.meta.url);
const model = createTakeModel();
const { varyTap } = await makeEngine(readFileSync(file('dist/mleko.wasm')),
  JSON.parse(readFileSync(file('assets/track.json'))));
// Return 1 uses the original tempo. Return 2 is twice as slow.
const grid = {
  secondsAt: beat => beat < 8 ? beat/2 : beat-4,
  beatAt: t => t < 4 ? t*2 : t+4
};
const match = (visits, shift, swing, pressure) => ({
  from: 0, at: 4 * visits, beats: 4,
  start: grid.secondsAt(4 * visits), end: grid.secondsAt(4 * visits + 4),
  evolution: { inputs: { visits }, outputs: { shift, swing, pressure } }
});
const taps = [model.tap(0,9,1), model.tap(0.5,2,0.5)];
const matches = [match(1,1,0.125,-0.5), match(2,-2,-0.125,1)];

test('Blood variation is applied independently to each return before tempo conversion', () => {
  const saved = model.write(taps);
  const a = model.recalls(taps, matches, grid, 8, {from:0}, 0.75, varyTap);
  assert.equal(a.count, 4);
  const all = a.window(0,8);
  assert.deepEqual(all.map(({ key, pressure, beat, at }) => [key, pressure, beat, at]), [
    [1,0.375,4,2],
    [3,0.1875,4.625,2.3125],
    [7,1,8,4],
    [9,0.75,8.375,4.375]
  ]);
  assert.deepEqual(all[3].variation, { visit:2, original:2, swing:-0.125 });
  assert.equal(model.write(taps), saved);
  assert.deepEqual(a.window(4,8), all.slice(2));
  assert.deepEqual(a.window(2,4), all.slice(0,2));
  assert.deepEqual(a.window(10,12), all.slice(0,2).map(row=>({...row,at:row.at+8})));
});

test('recorded offsets, simultaneous taps and extreme swing stay ordered across tick boundaries', () => {
  const events = [model.tap(0,2,0.5),model.tap(0,5,0.7),model.tap(0,2,0.75),
    model.tap(0.49999,4,0.5),model.tap(0.5,4,0.6),model.tap(3.5,8,1)];
  const extreme = [match(1,5,0.24,0),match(2,-7,-0.24,0)];
  const a = model.recalls(events,extreme,grid,8,{time:0.25},1,varyTap);
  const all = a.window(0,8);
  // One duplicate and one event at the excluded source end.
  assert.equal(a.count,8);
  assert.equal(all.length,8);
  assert.deepEqual(all.map(e=>e.key),[7,1,9,9,4,7,6,6]);
  assert.equal(all[0].pressure,0.75);
  assert.equal(all[0].beat,4.74);
  assert.equal(all[4].beat,8.26);
  assert(all.every((e,i) => !i || e.at >= all[i-1].at));
  const split = [];
  for (let i=0; i<128; ++i) split.push(...a.window(i/16,(i+1)/16));
  assert.deepEqual(split,all);
});

test('silent returns neither schedule nor count events, and later returns use the original take', () => {
  const silent = match(1,0,0,-1);
  const a = model.recalls(taps,[silent,matches[1]],grid,8,{from:0},1,varyTap);
  assert.equal(a.count,2);
  assert.equal(a.returns,1);
  assert.deepEqual(a.window(0,4),[]);
  assert.deepEqual(a.window(4,8).map(e=>e.key),[7,9]);
  const b = model.recalls(taps,[silent],grid,8,{from:0},1,varyTap);
  assert.equal(b.count,0);
  assert.equal(b.returns,0);
  assert.equal(b.muted,2);
  assert.deepEqual(b.window(0,8),[]);
});

test('a long recording varies only the active return, once per tap across adjacent scheduler ticks', () => {
  const many = Array.from({length:1024},(_,i)=>match(i+1,i+1,0.01,0));
  const events = Array.from({length:256},(_,i)=>model.tap(i/128, i%9+1, 0.5));
  let calls = 0;
  const a = model.recalls(events,many,grid,4096,{from:0},1,(tap,m)=>{
    ++calls;
    return varyTap(tap,m);
  });
  assert.equal(a.count,256*1024);
  assert.equal(calls,0);
  assert(a.window(4092,4092.02).length > 0);
  assert.equal(calls,256);
  assert(a.window(4092.02,4092.04).length > 0);
  assert.equal(calls,256);
});
