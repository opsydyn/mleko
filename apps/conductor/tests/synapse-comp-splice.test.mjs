import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {splice} from '../synapse/comp/splice.mjs';
import {score,sessionCompiler} from '../synapse/session/score.mjs';
import {sessionReader,stage} from '../synapse/session/timeline.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';

const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const policy={eq:4,ratio:3,width:25};
const rate=48000,frames=48000;
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const move=(frame,key,value)=>({frame,key,value});
const source=(id,settings={},events=[],end=frames)=>({id,end,take:{rate,frames,base:{...base,...settings},events}});
const part=(start,end,source,fade=0)=>({start,end,source,fade});
const two=fade=>[part(0,12000,'A'),part(12000,frames,'B',fade)];
function read(take){
  const reader=sessionReader({take,sections:[]});
  return frame=>({...reader(frame).direct});
}

test('Hard cuts restore inherited values and retain same-frame order when a source returns',()=>{
  const a=source('A',{},[move(11999,'gain',2),move(12000,'gain',-1),move(23999,'gain',1),
    move(24000,'ratio',2),move(24000,'ratio',1.5),move(frames-1,'hz',500)]);
  const b=source('B',{threshold:-24},[move(33,'hz',800),move(12000,'gain',-3),move(12000,'gain',-2)]);
  const sources=[a,b],before=structuredClone(sources);
  const t=splice(sources,[part(0,12000,'A'),part(12000,24000,'B'),part(24000,frames,'A')]);
  assert.deepEqual(parse(score(t),policy),t);
  const at=read(t);
  assert.equal(at(11999).gain,2);
  assert.deepEqual(at(12000),{...base,hz:800,threshold:-24,gain:-2});
  assert.deepEqual(at(24000),{...base,gain:1,ratio:1.5});
  assert.equal(at(frames-1).hz,500);
  assert.deepEqual(t.events.filter(e=>e.key==='gain'&&e.frame===12000),b.take.events.slice(1));
  assert.deepEqual(t.events.filter(e=>e.key==='ratio'),a.take.events.slice(3,5));
  t.events[0].value=3;t.base.gain=4;
  assert.deepEqual(sources,before);
});

test('The transition uses log frequency, follows incoming moves between grid ticks and lands exactly',()=>{
  const a=source('A',{hz:500,gain:-2}),b=source('B',{hz:2000,gain:2},[
    move(14401,'gain',4),move(16800,'gain',1),move(16800,'gain',.25)]);
  const t=splice([a,b],two(100)),at=read(t);
  assert.deepEqual(at(12000),a.take.base);
  assert.deepEqual(at(14400),{...base,hz:1000});
  assert.equal(at(14401).gain,1);
  assert.deepEqual(at(16800),{...b.take.base,gain:.25});
  assert.deepEqual(t.events.filter(e=>e.key==='gain'&&e.frame===16800),b.take.events.slice(1));
  assert.deepEqual(parse(score(t),policy),t);
});

test('A clipped fade finishes inside even a tiny passage. Contiguous same-take edits are transparent',()=>{
  const a=source('A'),b=source('B',{spread:120},[move(12007,'spread',105)]);
  const t=splice([a,b],[part(0,12000,'A'),part(12000,12005,'B',250),
    part(12005,12009,'B',200),part(12009,12010,'A',50),part(12010,frames,'B')]);
  const at=read(t);
  assert.equal(at(12000).spread,100);
  assert.equal(at(12002).spread,110);
  assert.equal(at(12004).spread,120);
  assert.equal(at(12007).spread,105);
  assert.equal(at(12009).spread,100);
  assert.equal(at(12010).spread,105);
  assert.deepEqual(splice([b],[part(0,50,'B'),part(50,frames,'B',250)]),b.take);
});

test('A compiled Session renders the intended sample on either side of a width transition',async()=>{
  const t=splice([source('A'),source('B',{spread:120})],two(100));
  const take=parse(score(t),policy);
  const left=new Float32Array(frames).fill(.25),right=left.map(v=>-v);
  await processCue({length:frames,sampleRate:rate,getChannelData:c=>c?right:left},stage(take,[]));
  for(const [frame,level] of [[11999,.25],[12000,.25],[14400,.275],[16800,.3],[frames-1,.3]]){
    assert.equal(left[frame],Math.fround(level));
    assert.equal(right[frame],Math.fround(-level));
  }
});

test('Comp refuses missing coverage, incompatible clocks, invalid moves, IDs and times',()=>{
  const a=source('A'),b=source('B');
  for(const plan of [[],[part(1,frames,'A')],[part(0,12,'B')],[part(0,12,'C'),part(12,frames,'B')],
    [part(0,12,'A'),part(11,frames,'B')],[part(0,12,'A'),part(13,frames,'B')],
    [part(0,0,'A'),part(0,frames,'B')],[part(0,.5,'A'),part(.5,frames,'B')],
    two(251),two(1.2),two(-1)])assert.throws(()=>splice([a,b],plan));
  for(const bad of [a,{...b,end:frames-1},{...b,take:{...b.take,rate:44100}},
    {...b,take:{...b.take,frames:frames+1}},source('B',{gain:NaN}),
    source('B',{},[move(20,'ratio',2),move(10,'ratio',1)]),source('B',{},[move(10,'gain',.001)]),
    source('B',{},[move(frames,'hz',1000)])])assert.throws(()=>splice([a,bad],two(20)));
  assert.doesNotThrow(()=>splice([{...a,end:12000},b],two(20)));
});

test('Dense edits across 1,000 alternating passages preserve every original move and tie',()=>{
  const sources=[source('A'),source('B')],segments=[];
  for(let i=0;i<1000;i++){
    const s=sources[i%2];
    segments.push(part(i*48,(i+1)*48,s.id));
    for(let n=0;n<100;n++)
      s.take.events.push(move(i*48+Math.floor(n*48/100),'gain',(n%17-8)*.5));
  }
  const t=splice(sources,segments);
  assert.equal(t.events.length,100000);
  for(let i=0;i<1000;i++){
    const source=sources[i%2],offset=Math.floor(i/2)*100;
    assert.deepEqual(t.events.slice(i*100,i*100+100),source.take.events.slice(offset,offset+100));
  }
});
