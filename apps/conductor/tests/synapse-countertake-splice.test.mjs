import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {splice} from '../synapse/countertake/splice.mjs';
import {score,sessionCompiler} from '../synapse/session/score.mjs';
import {sessionReader,stage} from '../synapse/session/timeline.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';

const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const policy={eq:4,ratio:3,width:25};
const rate=48000,frames=48000;
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const move=(frame,key,value)=>({frame,key,value});
const source=(id,settings={},events=[],end=frames)=>({id,end,take:{rate,frames,base:{...base,...settings},events}});
const pick=(source,fade=0)=>({source,fade});
const part=(start,end,changes={})=>({start,end,lanes:{
  hz:pick('A'),gain:pick('A'),threshold:pick('A'),ratio:pick('A'),spread:pick('A'),...changes
}});
function reader(take){
  const read=sessionReader({take,sections:[]});
  return frame=>({...read(frame).direct});
}

test('Countertake combines three heads in one passage without moving simultaneous controls or changing a source',()=>{
  const a=source('A',{hz:550,gain:1,ratio:2},[
    move(17,'gain',-1),move(17,'hz',400),move(17,'gain',-2),move(17,'spread',99)
  ]);
  const b=source('B',{threshold:-24,ratio:1.2,gain:3},[
    move(17,'ratio',1.4),move(17,'ratio',1.6),move(17,'threshold',-26),move(18,'gain',4)
  ]);
  const c=source('C',{spread:95,threshold:-45},[move(17,'spread',117)]);
  const sources=[a,b,c],plan=[part(0,frames,{threshold:pick('B'),ratio:pick('B'),spread:pick('C')})];
  const before=structuredClone({sources,plan});
  const result=splice(sources,plan);
  assert.deepEqual(result.base,{hz:550,gain:1,threshold:-24,ratio:1.2,spread:95});
  assert.deepEqual(result.events,[...a.take.events.slice(0,3),...b.take.events.slice(0,3),...c.take.events]);
  assert.deepEqual(parse(score(result),policy),result);
  result.base.gain=-4;result.events[0].frame=1;
  assert.deepEqual({sources,plan},before);
});

test('Independent fade lengths follow their own incoming moves and ignore unrelated events',()=>{
  const a=source('A',{hz:500,gain:-2},[move(12222,'spread',115),move(12222,'spread',116)]);
  const b=source('B',{hz:2000,gain:2},[
    move(12221,'ratio',2),move(14401,'gain',4),move(16800,'gain',1),move(16800,'gain',.25)
  ]);
  const c=source('C',{threshold:-28},[move(13999,'hz',700)]);
  const plan=[part(0,12000),part(12000,frames,{hz:pick('B',50),gain:pick('B',100),threshold:pick('C')})];
  const result=splice([a,b,c],plan),at=reader(result);
  assert.deepEqual(at(12000),{...a.take.base,threshold:-28});
  assert.equal(at(13200).hz,1000);
  assert.deepEqual(at(14400),{...base,hz:2000,spread:116,threshold:-28});
  assert.equal(at(14401).gain,1);
  assert.equal(at(16800).gain,.25);
  assert.deepEqual(result.events.filter(e=>e.frame===16800),b.take.events.slice(-2));
  assert.deepEqual(result.events.filter(e=>e.key==='spread'),a.take.events);
  assert.equal(result.events.some(e=>[12221,13999].includes(e.frame)),false);
  assert.deepEqual(result.events.filter(e=>e.frame===12222),a.take.events);
  assert.deepEqual(parse(score(result),policy),result);
});

test('Returning lanes inherit the last skipped move, even when the rest of the take stayed active',()=>{
  const a=source('A',{},[move(85,'gain',3),move(95,'ratio',2),move(100,'gain',-1)]);
  const b=source('B',{gain:-4,ratio:1.25},[move(90,'threshold',-25)]);
  const plan=[part(0,50),part(50,99,{gain:pick('B'),ratio:pick('B')}),
    part(99,100,{threshold:pick('B',150),ratio:pick('A',100)}),part(100,frames)];
  const result=splice([a,b],plan),at=reader(result);
  assert.equal(at(85).gain,-4);
  assert.deepEqual(at(99),{...base,gain:3,ratio:2,threshold:-25});
  assert.deepEqual(at(100),{...base,gain:-1,ratio:2});
  assert.equal(result.events.some(e=>e.frame===85),false);
  assert.deepEqual(splice([a],[part(0,50),part(50,frames,{gain:pick('A',30)})]),a.take);
});

test('Blood/WASM score and stereo rendering agree through an isolated width transition',async()=>{
  const a=source('A',{ratio:2,spread:110});
  const b=source('B',{ratio:1,gain:-3});
  const c=source('C',{spread:90},[move(16900,'spread',115)]);
  const plan=[part(0,12000,{ratio:pick('B')}),part(12000,frames,{ratio:pick('B'),spread:pick('C',100)})];
  const result=splice([a,b,c],plan),take=parse(score(result),policy);
  const left=new Float32Array(frames).fill(.25),right=left.map(v=>-v);
  await processCue({length:frames,sampleRate:rate,getChannelData:c=>c?right:left},stage(take,[]));
  for(const [frame,level] of [[11999,.275],[12000,.275],[14400,.25],[16800,.225],[16900,.2875],[47999,.2875]]){
    assert.equal(left[frame],Math.fround(level));
    assert.equal(right[frame],Math.fround(-level));
  }
});

test('Countertake rejects malformed lanes, clocks, coverage, frames and settings',()=>{
  const a=source('A'),b=source('B');
  const plan=[part(0,frames,{ratio:pick('B')})];
  for(const changes of [{hz:pick('Z')},{gain:pick('A',251)},{spread:pick('A',.1)},
    {ratio:{source:'A'}},{freq:pick('B')},{threshold:pick('A',-1)}])
    assert.throws(()=>splice([a,b],[part(0,frames,changes)]));
  for(const bad of [a,{...b,end:frames-1},{...b,take:{...b.take,rate:44100}},
    source('B',{},[move(10,'hz',800),move(9,'gain',2)]),source('B',{threshold:-60}),
    source('B',{},[move(0,'width',90)]),source('B',{},[move(0,'spread',80.995)]),
    source('B',{},[move(frames,'gain',1)]),source('B',{hz:NaN})])
    assert.throws(()=>splice([a,bad],plan));
  for(const bad of [[],[part(0,frames-1)],[part(1,frames)],[part(0,8),part(7,frames)],
    [part(0,0),part(0,frames)],[{...part(0,frames),lanes:{gain:pick('A')}}]])
    assert.throws(()=>splice([a,b],bad));
});

test('Dense simultaneous moves retain source order across 1,000 alternating lane selections',()=>{
  const a=source('A'),b=source('B'),plan=[];
  for(let i=0;i<1000;i++){
    const frame=i*48,src=i%2?b:a;
    plan.push(part(frame,frame+48,{spread:pick(src.id)}));
    for(let j=0;j<100;j++)src.take.events.push(move(frame+Math.floor(j*48/100),'spread',90+j%21));
  }
  const result=splice([a,b],plan);
  assert.equal(result.events.length,100000);
  for(let i=0;i<1000;i++){
    const src=i%2?b:a,offset=Math.floor(i/2)*100;
    assert.deepEqual(result.events.slice(i*100,i*100+100),src.take.events.slice(offset,offset+100));
  }
});
