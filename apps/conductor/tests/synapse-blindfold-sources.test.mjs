import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Blindfold} from '../synapse/blindfold/session.mjs';
import {sources,pinMaster} from '../synapse/blindfold/sources.mjs';
import agents from '../synapse/correction/rules.mjs';

const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const score=String(read('blindfold/Blindfold.mleko'));
const compile=await compiler(read('synapse.wasm'),...Array(16).fill(true));
const rate=24000;
function song(offset,length=rate*2){
  const left=Float32Array.from({length},(_,i)=>i+offset);
  return {rate,left,right:left.map(n=>-n)};
}
const pair={songs:[song(0)],profiles:[[{at:0,duration:1},{at:1,duration:1}]]};
const cues=[{start:0,frames:rate},{start:rate,frames:rate}];
const results={cues,rows:[2,0].map(index=>({
  index,name:'Proposal '+index,agent:'Tone',fit:index+5,clips:cues.map(c=>song(c.start+10+index,rate))
}))};

test('Blindfold shares frame boundaries between dry audio, proposals and masters without publishing their rank',()=>{
  const bank=sources(pair,results,song(20));
  assert.deepEqual(bank.items.map(i=>i.id),['mix','master','pass-0','pass-2']);
  assert.ok(bank.items.every(i=>!('fit' in i)));
  for(const [a,b,dx] of [['mix','master',20],['pass-0','master',10],['pass-0','pass-2',2],['mix','pass-2',12]]){
    const shared=bank.common(a,b);
    assert.equal(shared.length,2);
    const {clips:[one,two]}=bank.select(a,b,bank.key(shared[1]));
    for(const at of [0,rate/2,rate-1]){
      assert.equal(two.left[at]-one.left[at],dx);
      assert.equal(two.right[at]-one.right[at],-dx);
    }
  }
  assert.throws(()=>bank.select('mix','mix',bank.key(cues[0])),/different sources/);
  assert.throws(()=>bank.select('mix','pass-0','123-100'),/shared passage/);
  assert.throws(()=>sources(pair,null,song(4,3)),/sample clocks/);
});

test('The pinned master owns only its excerpt and cannot be paired with a different cue or sample clock',()=>{
  const first=song(3),saved=pinMaster(first,cues[1]);
  first.left.fill(0);
  const bank=sources(pair,results,song(9),saved);
  assert.equal(saved.clip.left.buffer.byteLength,rate*4);
  assert.equal(saved.clip.left[3],rate+6);
  assert.equal(bank.common('pin','master').length,1);
  assert.throws(()=>bank.select('pin','master',bank.key(cues[0])),/shared passage/);
  assert.throws(()=>pinMaster(first,{start:0,frames:9*rate}),/passage/);
  const noJudgement=sources(pair,null,song(4));
  assert.equal(noJudgement.common('mix','master').length,2);
  assert.throws(()=>sources(pair,null,{...first,rate:22050}),/sample clocks/);
});

test('ABX sessions are explicitly authorized and enforce the same count and laboratory budget on both sides',()=>{
  const session=new Blindfold(agents,compile,{});
  const command={action:'blindfold',revision:0,score,trials:12,confirm:true};
  for(const change of [{confirm:false},{revision:2},{trials:13},{trials:'12'},
    {score:score.replace('match loudness','match off')},{score:score.replace('compare permit','compare off')}]){
    assert.throws(()=>session.command({...command,...change}));
  }
  assert.equal(session.runs,0);
  session.command(command);
  assert.equal(session.runs,1);
  assert.throws(()=>session.command(command));
  for(const state of ['Paused','Running']){
    session.state=state;
    assert.throws(()=>session.command({...command,revision:1}));
  }
  session.state='Ready';
  session.pendingTest={};
  assert.throws(()=>session.command({...command,revision:1}));
  session.pendingTest=null;
  session.runs=compile(score,5).memory.laboratory.runs;
  assert.throws(()=>session.command({...command,revision:1}));
  assert.equal(session.revision,1);
});
