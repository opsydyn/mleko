import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blindKernel} from '../synapse/blindfold/kernel.mjs';
import {trials} from '../synapse/blindfold/trials.mjs';

const policy={trials:4,listen:250,fade:12,confidence:95};
function setup(words=[0,1,2,3],rules=policy){
  const routes=[],verdicts=[];
  const kernel={
    route(word){
      routes.push(word);
      return {a:word&1,b:1-(word&1),x:word>>>1&1};
    },
    verdict(p,correct,completed){
      verdicts.push({p,correct,completed});
      return {probability:.3125,significant:false};
    }
  };
  return {trial:trials(rules,kernel,()=>words[routes.length]),routes,verdicts};
}
function hear(trial,at){
  const switched=[];
  for(const [i,label] of ['a','b','x'].entries()){
    trial.listen(label,at+i*.3,index=>{switched.push(index);return .05});
  }
  assert.equal(trial.status(at+.899).ready,false);
  assert.equal(trial.status(at+.9).ready,true);
  return switched;
}

test('Blindfold counts only completed audio intervals per label and excludes switches, pauses and stalls',()=>{
  const {trial}=setup();
  assert.deepEqual(trial.status(0),{trial:1,active:null,heard:{a:0,b:0,x:0},ready:false,complete:false,aborted:false});
  trial.listen('a',0,()=>.05);
  trial.listen('b',.04,()=>.01);
  assert.equal(trial.status(.05).heard.a,0);
  assert.deepEqual(trial.status(.30).heard,{a:0,b:250,x:0});
  trial.pause(.30);
  assert.equal(trial.status(8).heard.b,250);
  trial.listen('x',8,()=>.05);
  assert.equal(trial.status(8.15).heard.x,100);
  assert.equal(trial.status(8.15).heard.x,100);
  trial.listen('a',8.15,()=>.01);
  trial.pause(8.41);
  const partial=trial.status(9);
  assert.deepEqual(partial.heard,{a:250,b:250,x:100});
  partial.heard.x=99999;
  assert.throws(()=>trial.answer('a','b',9),/minimum/);
  trial.listen('x',9,()=>.04);
  assert.equal(trial.status(9.1899).ready,false);
  trial.pause(9.19);
  assert.equal(trial.status(10).ready,true);
  trial.answer('a','b',10);
  assert.deepEqual(trial.status(11),{trial:2,active:null,heard:{a:0,b:0,x:0},ready:false,complete:false,aborted:false});
  assert.throws(()=>trial.answer('a','b',11),/minimum/);
});

test('Blindfold discloses identity and correctness only after the fixed trial count, independent of preference',()=>{
  const {trial,routes,verdicts}=setup([0,1,2,0xffffffff]);
  const mappings=[[0,1,0],[1,0,0],[0,1,1],[1,0,1]];
  const answers=['a','b','b','b'],likes=['a','b',null,'a'];
  for(let i=0;i<4;i++){
    assert.equal(routes.length,i+1);
    assert.deepEqual(hear(trial,i),mappings[i]);
    assert.deepEqual(trial.status(i+.9),{trial:i+1,active:'x',heard:{a:250,b:250,x:250},
      ready:true,complete:false,aborted:false});
    assert.equal(trial.result(),null);
    assert.deepEqual(verdicts,[]);
    assert.equal(trial.answer(answers[i],likes[i],i+.9),undefined);
  }
  assert.deepEqual(routes,[0,1,2,0xffffffff]);
  assert.deepEqual(verdicts,[{p:policy,correct:3,completed:4}]);
  assert.equal(trial.status(4).complete,true);
  assert.equal(trial.status(4).ready,false);
  const result=trial.result();
  assert.deepEqual(result,{correct:3,total:4,probability:.3125,significant:false,preferences:[2,1],neutral:1,
    rounds:mappings.map(([a,b,x],i)=>({a,b,x,answer:answers[i],preference:likes[i],correct:i!==3}))});
  result.rounds[0].correct=false;result.preferences.fill(0);
  assert.equal(trial.result().rounds[0].correct,true);
  assert.deepEqual(trial.result().preferences,[2,1]);
  assert.throws(()=>trial.answer('b',null,4),/ended/);
  assert.throws(()=>trial.listen('b',4,()=>0),/ended/);
});

test('Blindfold trial progress cannot reveal whether X repeated the same input or an answer was correct',()=>{
  const left=setup([0,0,0,0]),right=setup([2,2,2,2]);
  for(let i=0;i<3;i++){
    assert.notDeepEqual(hear(left.trial,i),hear(right.trial,i));
    assert.deepEqual(left.trial.status(i+.9),right.trial.status(i+.9));
    for(const {trial} of [left,right])trial.answer('a',null,i+.9);
    assert.deepEqual(left.trial.status(i+.9),right.trial.status(i+.9));
  }
  for(const {trial,verdicts} of [left,right]){
    trial.abort();
    trial.abort();
    assert.equal(trial.result(),null);
    assert.equal(trial.status(4).aborted,true);
    assert.deepEqual(verdicts,[]);
    assert.throws(()=>trial.answer('a',null,4),/ended/);
    assert.throws(()=>trial.listen('a',4,()=>0),/ended/);
  }
});

test('Blindfold validates timing, switches, labels and policy and freezes settings for the session',()=>{
  for(const changed of [{trials:3},{trials:33},{trials:5.2},{listen:99},{listen:5001},{fade:4},{fade:51},{confidence:89},{confidence:100}])
    assert.throws(()=>setup([0],{...policy,...changed}),/policy/);
  const rules={...policy};
  const {trial}=setup([0,1,2,3],rules);
  rules.trials=1;rules.listen=0;
  trial.status(1);
  for(const time of [0,NaN,Infinity,'2',undefined])assert.throws(()=>trial.status(time),/clock/);
  assert.throws(()=>trial.listen('X',1,()=>0),/Select/);
  assert.throws(()=>trial.listen('a',1,()=>-1),/switch/);
  assert.throws(()=>trial.listen('x',1,()=>NaN),/switch/);
  assert.throws(()=>trial.listen('b',1,()=>{throw Error('Audio stopped')}),/Audio stopped/);
  assert.equal(trial.status(2).active,null);
  assert.throws(()=>trial.answer('a',null,2),/minimum/);
  hear(trial,2);
  assert.throws(()=>trial.answer('x','a',3),/Choose A or B/);
  assert.throws(()=>trial.answer('b','x',3),/preference/);
  assert.throws(()=>trial.answer('a',null,2),/clock/);
  trial.answer('a',null,3);
  assert.equal(trial.result(),null);
  assert.equal(trial.status(3).trial,2);
});

test('Blindfold stops if the next route cannot be drawn and provides no partial report',()=>{
  for(const n of [-1,NaN,0x100000000])assert.throws(()=>setup([n]),/random/);
  assert.throws(()=>trials(policy,{route:()=>({a:1,b:1,x:0})},()=>0),/routing/);
  const {trial}=setup([1]);
  hear(trial,0);
  assert.throws(()=>trial.answer('b',null,1),/random/);
  assert.equal(trial.status(1).aborted,true);
  assert.equal(trial.result(),null);
});

test('Fresh Web Crypto routes and the real Blood verdict agree across a 32-trial simulated perfect listener',async()=>{
  const wasm=readFileSync(new URL('../synapse/synapse.wasm',import.meta.url));
  const kernel=await blindKernel(wasm);
  const trial=trials({...policy,trials:32},kernel);
  for(let i=0;i<32;i++){
    const [a,b,x]=hear(trial,i);
    assert.notEqual(a,b);
    assert.equal(trial.result(),null);
    // Simulate a listener who hears the physical source exactly and always
    // prefers source 1, independent of the A/B assignment or the X match.
    trial.answer(x===a?'a':'b',a===1?'a':'b',i+.91);
  }
  const result=trial.result();
  assert.equal(result.correct,32);
  assert.equal(result.probability,2**-32);
  assert.equal(result.significant,true);
  assert.deepEqual(result.preferences,[0,32]);
});
