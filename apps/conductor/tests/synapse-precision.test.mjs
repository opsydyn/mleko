import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {score,validate,reader,initial,valueAt} from '../synapse/precision/curves.mjs';
import {windows,advise} from '../synapse/precision/advice.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';
import {renderMaster,encodeWav} from '../synapse/mastering/render.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),text=String(read('precision/Precision.mleko'));
const compile=await compiler(wasm,...Array(13).fill(true));
const policy=compile(text,5).memory;
const base={hz:1000,gain:4,threshold:-18,ratio:2,width:125};
const c=initial(1,80,base);
const win={phrase:1,at:0,duration:1,role:'drop'};
const clip=(v,w=win)=>validate(compile.curve(score(v)),w,90,policy.precision.points);
test('Blood compiles typed phrase lanes, isolates the old policy and enforces ordering',async()=>{
  const old=await compiler(wasm,...Array(12).fill(true));
  assert.throws(()=>old(text,5));
  assert.equal(policy.precision.points,12);
  assert.throws(()=>compile(text.replace('points 12','points 17'),5));
  assert.deepEqual(compile.curve(score(c)),c);
  for(const bad of [[[1,5],[100,6]],[[0,5],[80,5]],[[0,0],[50,10],[50,30],[100,90]],[[0,101],[100,10]],[[0,10],[20.5,30],[100,80]]])
    assert.throws(()=>compile.curve(score({...c,eq:bad})));
  assert.throws(()=>clip({...c,phrase:2}));
  assert.throws(()=>clip(initial(1,91,base)));
  for(const n of [13,16,17]){
    const line=Array.from({length:n},(_,i)=>[Math.round(i*100/(n-1)),60]);
    const v={...c,eq:line,dynamics:line,width:line};
    if(n<=16)assert.deepEqual(compile.curve(score(v)),v);
    assert.throws(()=>clip(v));
  }
  assert.throws(()=>compile.curve(score(c)+' approve'));
});
test('Reader keeps duplicate section names separate and applies cue offsets',()=>{
  const first=clip({...c,eq:[[0,0],[50,60],[100,0]]});
  const second=clip(initial(2,25,base),{...win,phrase:2,at:1});
  const curves={clips:[first,second],fade:100};
  const read=reader(curves,1000);
  assert.deepEqual([...read(500)],[.6,.8,.8]);
  assert.deepEqual([...read(1000)],[0,0,0]);
  assert.deepEqual([...read(1500)],[.25,.25,.25]);
  assert.deepEqual([...reader(curves,1000,1300)(200)],[.25,.25,.25]);
  assert.equal(valueAt(first.eq,25),30);
  assert.deepEqual([...read(2000)],[0,0,0]);
});
test('Dry lanes and unselected phrases survive the full 24-bit export',async()=>{
  const rate=48000,left=new Float32Array(rate*2).fill(.25),right=left.map(x=>-x);
  const mix={rate,left,right};
  const widthOnly={...initial(1,0,base),width:[[0,0],[50,80],[100,0]]};
  const patch={...base,precision:{clips:[clip(widthOnly)],fade:100}};
  const {song,trim}=await renderMaster([mix,mix],[patch],policy.mastering);
  assert.equal(trim,0);
  const pcm=Buffer.from(await (await encodeWav(song)).arrayBuffer());
  for(const [at,amount] of [[.25,.4],[.5,.8],[.75,.4],[1.5,0]]){
    const sample=Math.fround(.25*(1+.25*amount))*8388608;
    assert.equal(pcm.readIntLE(44+at*rate*6,3),Math.round(sample));
    assert.equal(pcm.readIntLE(47+at*rate*6,3),Math.round(-sample));
  }
  assert.deepEqual(song.left.subarray(rate),left.subarray(rate));
});
test('EQ and compression can independently reach full target or bypass',async()=>{
  const rate=48000;
  const levels=async(eq,dynamics)=>{
    const left=Float32Array.from({length:rate},(_,i)=>.5*Math.sin(2*Math.PI*i/48));
    const right=left.slice();
    const clip={...win,eq:[[0,eq],[100,eq]],dynamics:[[0,dynamics],[100,dynamics]],width:[[0,0],[100,0]]};
    await processCue({sampleRate:rate,length:rate,getChannelData:i=>i?right:left},{...base,precision:{clips:[clip],fade:20}});
    return left[36012];
  };
  assert.equal(await levels(0,0),.5);
  assert.ok(Math.abs(20*Math.log10(await levels(100,0)/.5)-4)<.001);
  assert.ok(await levels(0,100)<.35);
});
test('Local recommendations use each matched pair independently',()=>{
  const row={at:0,duration:2,level:-12,crest:10,side:5,bands:[40,20,40],attacks:2};
  const list=windows({alignment:{pairs:[0,1].map(i=>({i,mix:{...row,at:i*2,side:5+i*7},ref:row,a:'drop',b:'drop'}))}});
  assert.equal(advise(list[0],policy).patch,undefined);
  assert.equal(advise(list[1],policy).patch.width,93);
  assert.equal(list[1].phrase,2);
});
import {proposedCurve} from '../synapse/precision/curves.mjs';
test('Agent curves bind to one finding and the permitted mix phrase',()=>{
  const row={id:'abcd1234-F1',phrase:1,role:'drop'};
  const line='CURVE [abcd1234-F1] '+score(c).replaceAll('\n',' ');
  const parse=txt=>proposedCurve(txt,row,compile.curve,policy);
  assert.deepEqual(parse(line),c);
  assert.equal(parse('No curve'),null);
  assert.throws(()=>parse(line.replace('phrase 1','phrase 2')));
  assert.throws(()=>parse(line.replace('wet 80','wet 101')));
  assert.throws(()=>parse(line+'\n'+line));
});
