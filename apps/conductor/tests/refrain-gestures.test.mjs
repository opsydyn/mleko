import test from 'node:test';
import assert from 'node:assert/strict';
import { createTakeModel } from '../src/takes.mjs';

const model = createTakeModel();
// A 250 ms downbeat offset and a tempo change separate source and return.
const grid = {
  beatAt: t => t < 4.25 ? (t - 0.25) * 2 : 8 + t - 4.25,
  secondsAt: b => b < 8 ? b / 2 + 0.25 : b - 8 + 4.25,
};
const length = 20;
const match = (from,at,beats=4) => ({
  from, at, beats, start: grid.secondsAt(at), end: grid.secondsAt(at+beats)
});
const matches = [match(0,8),match(4,12),match(0,16)];

test('recall keeps source offsets in beats and applies gain on each returning phrase', () => {
  const events = [model.tap(0,2,0.5), model.tap(1,6,0.7), model.tap(3.5,4,0.9)];
  const saved = model.write(events);
  const a = model.recalls(events,matches,grid,length,{time:0.5},0.5);
  assert.equal(a.count,5);
  assert.equal(a.returns,3);
  assert.deepEqual(a.window(0,length),[
    {at:4.75,beat:8.5,key:2,pressure:0.25},
    {at:5.75,beat:9.5,key:6,pressure:0.35},
    {at:8.25,beat:12,key:4,pressure:0.45},
    {at:12.75,beat:16.5,key:2,pressure:0.25},
    {at:13.75,beat:17.5,key:6,pressure:0.35},
  ]);
  assert.equal(model.write(events),saved);
});

test('manual attachment aligns the first tap to one selected source only', () => {
  const taps = [model.tap(2,2,1),model.tap(6,7,0.7)];
  const attached = model.recalls(taps,matches,grid,length,{from:4}, 0.8);
  assert.deepEqual(attached.window(0,20),[{key:2,pressure:0.8,beat:12,at:8.25}]);
  for (const [e,m,p,g] of [
    [[],matches,{from:4},1], [taps,[],{from:4},1], [taps,matches,null,1],
    [taps,matches,{from:4},0], [taps,matches,{from:7},1]
  ]) {
    const inactive = model.recalls(e,m,grid,length,p,g);
    assert.equal(inactive.count,0);
    assert.deepEqual(inactive.window(0,30),[]);
  }
});

test('looped recordings wrap in song beats and half-open scheduling windows never duplicate a tap', () => {
  const taps = [model.tap(0,9,1),model.tap(1.5,1,1),model.tap(1.5,1,0.8),model.tap(1.5,2,1)];
  const linked = model.recalls(taps,matches,grid,length,{time:19},1);
  assert.equal(linked.count,4);
  const all=linked.window(0,48);
  const chunks=[];
  for(let i=0;i<48*4;i++) chunks.push(...linked.window(i/4,(i+1)/4));
  assert.deepEqual(chunks,all);
  assert.deepEqual(all.map(a=>a.at),[4.25,4.25,12.25,12.25,24.25,24.25,32.25,32.25,44.25,44.25]);
  assert.equal(all[0].pressure,0.8);
  assert.deepEqual(linked.window(4.26,12.25),[]);
  assert.deepEqual(linked.window(12.25,12.26),all.slice(2,4));
});

test('bounded recall lookup converts only upcoming hits at the end of a long track', () => {
  let queries = 0;
  const linear = { beatAt: t => t, secondsAt:b=>{queries++;return b} };
  const repeats = Array.from({length:1024},(_,i) => {
    const at = (i+1)*4;
    return {from:0,at,beats:4,start:at,end:at+4};
  });
  const a = model.recalls([model.tap(1,5,0.5)],repeats,linear,4100,{from:0},1);
  assert.equal(a.count,1024);
  assert.deepEqual(a.window(4095.98,4096.1),[{key:5,pressure:0.5,beat:4096,at:4096}]);
  assert(queries <= 2);
});
