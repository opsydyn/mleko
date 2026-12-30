import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {proposals} from '../synapse/correction/patch.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';

const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),score=String(read('correction/Correction.mleko'));
const compile=await compiler(wasm,...Array(10).fill(true));
const limits=compile(score,5).memory.correction;
test('Blood enforces human approval and hard ceilings',async()=>{
  assert.deepEqual(limits,{eq:4,ratio:3,width:25});
  for(const [a,b] of [['eq 4','eq 7'],['ratio 3','ratio 5'],['width 25','width 51'],['approval human','approval agent']])
    assert.throws(()=>compile(score.replace(a,b),5));
  const translation=await compiler(wasm,...Array(9).fill(true));
  assert.throws(()=>translation(score,5));
});
test('Reject stale, ambiguous, malformed, out-of-policy and neutral agent output',()=>{
  const line='PATCH [abcdef01-F1] eq 800 -2 comp -18 2 width 110';
  const parse=s=>proposals(s,[{id:'abcdef01-F1'}],limits);
  assert.equal(parse('Advice\n'+line)[0].gain,-2);
  for(const bad of [line+'\n'+line,line+' approve',line.replace('01-F','02-F'),line.replace('-2','NaN'),
    line.replace('-2','5'),line.replace('110','130'),line.replace('2 width','4 width'),line.replace('-18','-64'),
    line.replace('800','20000'),line.replace('-2 comp -18 2 width 110','0 comp -18 1 width 100')])
    assert.deepEqual(parse(bad),[]);
});
const base={hz:1000,gain:0,threshold:-18,ratio:1,width:100};
function cue(sign=1){
  const left=Float32Array.from({length:48000},(_,i)=>.5*Math.sin(2*Math.PI*i/48));
  const right=left.map(x=>x*sign);
  return {left,right,length:left.length,sampleRate:48000,getChannelData:i=>i?right:left};
}
test('Bell measures +4 dB at centre, with unity bypass and cancellation',async()=>{
  const c=cue(),copy=c.left.slice();
  await processCue(c,base);
  assert.deepEqual(c.left,copy);
  assert.equal(await processCue(c,base,()=>true),null);
  await processCue(c,{...base,gain:4});
  assert.ok(Math.abs(20*Math.log10(c.left[47964]/.5)-4)<.001);
  await assert.rejects(processCue(c,{...base,hz:24000,gain:2}));
});
test('Linked compressor maintains stereo balance and expected steady gain',async()=>{
  const c=cue(.5);c.left.fill(.5);c.right.fill(.25);
  await processCue(c,{...base,ratio:2});
  assert.equal(c.left.at(-1),2*c.right.at(-1));
  assert.ok(Math.abs(20*Math.log10(c.left.at(-1))-(-18+(-6.0206+18)/2))<.01);
});
test('Width scales only side and preserves mono sum',async()=>{
  const c=cue(.25),L=c.left.slice(),R=c.right.slice();
  await processCue(c,{...base,width:125});
  for(let i=0;i<c.length;i++){
    assert.ok(Math.abs(c.left[i]+c.right[i]-L[i]-R[i])<1e-6);
    assert.ok(Math.abs(c.left[i]-c.right[i]-1.25*(L[i]-R[i]))<1e-6);
  }
});
import rules from '../synapse/correction/rules.mjs';
import {instructions} from '../synapse/correction/patch.mjs';
test('Offline team returns bounded patches only for supported measurements',()=>{
  const rows=[2,3,4].map(i=>({id:'abcd1234-F'+i}));
  const report='Reference v1 · test\n'+rows.map(({id},i)=>'['+id+'] '+['Crest','Stereo','Low band'][i]+' A 00:01 / B 00:04 · A−B 5.00').join('\n');
  const prompt=JSON.stringify(report)+instructions(limits);
  const reply=rules[4].step({phase:'Final',prompt});
  const patches=proposals(reply,rows,limits);
  assert.deepEqual(patches.map(p=>[p.gain,p.ratio,p.width]),[[0,1.5,100],[0,1,95],[-1,1,100]]);
  assert.equal(proposals(rules[4].step({phase:'Draft',prompt:''}),rows,limits).length,0);
});
