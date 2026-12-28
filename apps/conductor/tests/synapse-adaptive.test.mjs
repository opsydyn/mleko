import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {proposals} from '../synapse/correction/patch.mjs';
import {suggest} from '../synapse/correction/rules.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';
import {renderMaster,encodeWav} from '../synapse/mastering/render.mjs';
import {automation,layoutFor,envelope,source} from '../synapse/adaptive/envelope.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),score=String(read('adaptive/Adaptive.mleko'));
const compile=await compiler(wasm,...Array(12).fill(true));
const {automation:caps,correction,mastering}=compile(score,5).memory;
const levels={fade:100,intro:0,buildup:50,drop:100,breakdown:0,verse:0,chorus:0,cue:0};
const layout=['intro','buildup','drop','breakdown','drop'].map((role,at)=>({at,duration:1,role}));
const lane=automation(levels,caps,layout,'drop');
test('Blood score limits, isolated grammar and standalone envelope round trip',async()=>{
  assert.deepEqual(compile.envelope(source(levels)),levels);
  assert.equal(caps.fade,250);
  for(const bad of ['fade 0 ms','fade 2001 ms','fade 1 s','fade 10.5 ms']){
    assert.throws(()=>compile(score.replace('fade 250 ms',bad),5));
  }
  assert.throws(()=>compile.envelope(source({...levels,drop:101})));
  assert.throws(()=>compile.envelope(source(levels)+' approve'));
  assert.throws(()=>automation(levels,{...caps,drop:80},layout,'drop'));
  assert.throws(()=>automation(levels,caps,layout,'intro'));
  assert.throws(()=>automation({...levels,chorus:1},caps,layout,'drop'));
  const old=await compiler(wasm,...Array(11).fill(true));
  assert.throws(()=>old(score,5));
});
test('Agent can only target the cited mix role within the score',()=>{
  const id='aaaabbbb-F3',role='drop';
  const parse=output=>proposals(output,[{id,role}],correction,{...caps,drop:80});
  const line='PATCH ['+id+'] eq 800 0 comp -18 1 width 110';
  assert.equal(parse(line).length,0);
  assert.equal(parse(line+' section intro amount 80').length,0);
  assert.equal(parse(line+' section drop amount 81').length,0);
  const offline=suggest('['+id+'] Stereo A 00:04 / B 00:08 · A−B 5.00 · section drop',{...correction,automation:caps});
  assert.equal(parse(offline)[0].amount,80);
});
test('Ramps stay smooth across active boundaries, gaps and clipped cue starts',()=>{
  const read=envelope(lane,1000);
  assert.deepEqual([999,1000,1050,1100,1950,2000,2050,2900,2950,3000,3999,4100].map(read),
    [0,0,.25,.5,.5,.75,1,1,.5,0,0,1]);
  const cue=envelope(lane,1000,1950);
  assert.equal(cue(50),.75);
  const gap=envelope({...lane,spans:[{start:0,end:.01,amount:1},{start:.02,end:.03,amount:.5}]},1000);
  assert.deepEqual([0,5,10,15,20,25,30].map(gap),[0,1,0,0,0,.5,0]);
});
test('Fallback never extends outside the cited window',()=>{
  const row={role:'cue',mix:{at:3,duration:2}};
  const values={...levels,buildup:0,drop:0,cue:80};
  const read=envelope(automation(values,caps,layoutFor({},row),'cue'),1000);
  assert.deepEqual([0,2999,3200,5000,7000].map(read),[0,0,.8,0,0]);
});
test('Section-dependent wet mix survives cue offsets, mastering and 24-bit export',async()=>{
  const rate=8000,left=new Float32Array(rate*5).fill(.25),right=left.map(x=>-x);
  const mix={rate,left,right};
  const patch={hz:800,gain:0,threshold:-18,ratio:1,width:125,automation:lane};
  const {song,trim}=await renderMaster([mix,mix],[patch],mastering);
  assert.equal(trim,0);
  const cue=[left.slice(2*rate),right.slice(2*rate)];
  await processCue({sampleRate:rate,length:cue[0].length,getChannelData:i=>cue[i]},patch,()=>false,2*rate);
  for(let i=0;i<cue[0].length;i++)assert.equal(Math.round(cue[0][i]*8388608)/8388608,song.left[2*rate+i]);
  const wav=Buffer.from(await (await encodeWav(song)).arrayBuffer());
  for(const [sec,value] of [[.5,.25],[1.5,.28125],[2.5,.3125],[3.5,.25],[4.5,.3125]]){
    assert.equal(wav.readIntLE(44+sec*rate*6,3)/8388608,value);
    assert.equal(left[sec*rate],.25);
  }
});
