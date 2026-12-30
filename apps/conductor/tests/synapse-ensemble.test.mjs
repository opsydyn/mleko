import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Ensemble} from '../synapse/ensemble/session.mjs';
import {readTrace} from '../synapse/model.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const compile=await compiler(read('synapse.wasm')),score=String(read('ensemble/Ensemble.mleko'));

function setup(source=score){
  const calls=[];
  const workers=['Scout','Designer','Critic','Editor'].map(name=>({name,label:name,step(job){
    return new Promise((resolve,reject)=>calls.push({...job,name,resolve,reject}));
  }}));
  const run=new Ensemble(workers,compile);
  const send=action=>run.command({action,revision:run.revision,score:source,objective:'Private objective'});
  send('start');
  return {run,calls,send};
}
test('Ensemble Blood compiler checks typed plans and JS binds independent agents',()=>{
  const plan=compile(score,4);
  assert.equal(plan.budget,6);
  assert.deepEqual(plan.tasks.map(t=>t.impact),[2,2,1,0]);
  assert.match(compile(score.replace('Develop','Moiré'),4).tasks[0].instruction,/Moiré/);
  for(const [a,b] of [['90s','10ms'],['task 2','task 1'],['Draft','Build'],['1, 2)','1, 1)'],['1, 2)','1, 4)'],
    ['Review by 3','Review by 4'],['Review by 3','Review by 3 fallback 2'],['1, 2, 3','1, 2'],['Final','Review'],['fallback 4','fallback 1']])
    assert.throws(()=>compile(score.replace(a,b),4));
  assert.throws(()=>compile(score,3));
  assert.deepEqual(compile(score,4),plan);
});
test('Ensemble parallel delegation pauses at boundaries then joins independent review and final',async()=>{
  const {run,calls,send}=setup();await flush();
  assert.deepEqual(calls.map(c=>c.name),['Scout','Designer']);
  send('pause');
  calls[1].resolve('second');calls[0].resolve('first');await flush();
  assert.equal(calls.length,2);
  send('resume');await flush();
  assert.equal(calls[2].name,'Critic');
  assert.match(calls[2].prompt,/first.*second/);
  calls[2].resolve('findings');await flush();
  assert.match(calls[3].prompt,/findings/);
  calls[3].resolve('answer');await flush();
  assert.equal(run.state,'Done');
  assert.equal(run.snapshot().tasks.at(-1).output,'answer');
  const log=run.trace.serialize();
  assert.doesNotMatch(log,/Private|answer|findings/);
  assert.equal(readTrace(log).rows.length,run.trace.rows.length);
  assert.throws(()=>run.command({action:'clear',revision:0}));
  send('clear');assert.equal(run.tasks.length,0);
});
test('Ensemble timeout reassigns only to the scored fallback and ignores stale work',async()=>{
  const {run,calls,send}=setup(score.replace('90s','1s'));
  await flush();calls[1].resolve('second');
  await new Promise(resolve=>setTimeout(resolve,1100));
  assert.equal(calls[2].name,'Editor');
  assert.equal(calls[0].signal.aborted,true);
  calls[0].resolve('obsolete');calls[2].resolve('replacement');await flush();
  assert.doesNotMatch(calls[3].prompt,/obsolete/);
  assert.match(calls[3].prompt,/replacement/);
  send('cancel');assert.ok(calls[3].signal.aborted);
  calls[3].resolve('too late');await flush();
  assert.equal(run.state,'Cancelled');assert.equal(calls.length,4);
});
test('Ensemble serialises competing fallbacks and fails closed on exhaustion',async()=>{
  const {run,calls}=setup();await flush();
  calls[0].reject(Error('private'));calls[1].reject(Error('private'));await flush();
  assert.equal(calls.length,3);
  assert.equal(calls[2].name,'Editor');
  calls[2].reject(Error('private'));await flush();
  assert.equal(run.state,'Failed');
  assert.equal(calls.length,3);
  assert.doesNotMatch(run.trace.serialize(),/private/);
});
test('Ensemble prioritises work that unblocks more downstream tasks on a shared agent',async()=>{
  const {run,calls,send}=setup(`ensemble {
    timeout 2s
    task 1 : Draft by 1 "Lower"
    task 2 : Draft by 1 "Higher"
    task 3 : Review by 2 after (2) "Check"
    task 4 : Final by 3 after (1, 3) "Combine"
  }`);
  await flush();
  assert.equal(calls.length,1);
  assert.match(calls[0].prompt,/Higher/);
  calls[0].resolve('first result');await flush();
  assert.equal(calls.length,3);
  assert.ok(calls.some(c=>c.prompt.includes('Lower')));
  send('cancel');
  assert.equal(run.state,'Cancelled');
});
