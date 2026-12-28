import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Autonomy} from '../synapse/autonomy/session.mjs';
import {readTrace} from '../synapse/model.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const compile=await compiler(read('synapse.wasm'),true),score=String(read('autonomy/Autonomy.mleko'));
const draft=(slot=2,after=[])=>({slot,after,instruction:'Write a private note'});
const batch=(...tasks)=>JSON.stringify({tasks});
function setup(source=score){
  const calls=[];
  const workers=Array.from({length:6},(_,i)=>({name:'Worker'+(i+1),label:'local',step(job){
    return new Promise((resolve,reject)=>calls.push({...job,slot:i+1,resolve,reject}));
  }}));
  const run=new Autonomy(workers,compile);
  const send=action=>run.command({action,revision:run.revision,score:source,objective:'Private objective'});
  send('start');
  return {run,calls,send};
}
test('Autonomy Blood compiler and slot binding fail closed',()=>{
  const plan=compile(score,5);
  assert.equal(plan.credits,24);
  for(const [a,b] of [['24 credits','10 credits'],['24 credits','24 USD'],['calls 8','calls 10'],
    ['iterations 2','iterations 0'],['Draft','Admin'],['allow 3','allow 2'],['3 credits','0 credits'],
    ['team','all'],['Review','Draft']])assert.throws(()=>compile(score.replace(a,b),5));
  assert.throws(()=>compile(score,4));
  assert.deepEqual(compile(score,5),plan);
});
test('Autonomy adapts after an out-of-order team join and preserves independent review',async()=>{
  const {run,calls,send}=setup(score.replace('allow 1','allow 6 : Plan cost 2 credits\n  allow 1'));
  await flush();calls[0].resolve(batch(draft(),draft(3)));await flush();
  assert.equal(run.spent,8);
  calls[2].resolve('late index');await flush();assert.equal(run.state,'Running');assert.equal(calls.length,3);
  send('pause');calls[1].resolve('changed requirements');await flush();
  assert.equal(calls.length,3);
  send('resume');await flush();assert.equal(calls[3].slot,6);
  assert.match(calls[3].prompt,/changed requirements/);
  calls[3].resolve(batch(draft(3,[2]),draft(2,[5])));await flush();
  assert.equal(calls.length,5);assert.match(calls[4].prompt,/changed requirements/);
  assert.doesNotMatch(calls[4].prompt,/late index/);
  calls[4].resolve('adapted');await flush();assert.match(calls[5].prompt,/adapted/);
  calls[5].resolve('extra work');await flush();
  assert.equal(calls[6].phase,'Review');assert.equal(calls[6].slot,4);
  calls[6].resolve('reviewed');await flush();
  assert.match(calls[7].prompt,/reviewed/);calls[7].resolve('answer');await flush();
  assert.equal(run.state,'Done');assert.equal(run.calls,8);assert.equal(run.spent,23);
  assert.equal(run.round,2);assert.equal(run.tasks.at(-1).output,'answer');
  const log=run.trace.serialize();assert.doesNotMatch(log,/Private|answer|adapted|private note/);
  assert.equal(readTrace(log).rows.length,run.trace.rows.length);
  send('clear');assert.equal(run.spent,0);assert.equal(run.policy,null);
});
test('Autonomy never runs a partial proposal or accepts commands, cycles or unapproved slots',async()=>{
  for(const value of ['not json','{"finish":true}',batch(),batch(draft(),draft(4)),batch(draft(6)),
    batch({...draft(),action:'cancel'}),batch(draft(2,[2])),batch(draft(2,[1])),batch(draft(),draft(3,[2,2])),
    batch(...Array.from({length:6},()=>draft()))]){
    const {calls,run}=setup();await flush();calls[0].resolve(value);await flush();
    assert.equal(run.state,'Failed');assert.equal(calls.length,1);assert.equal(run.spent,2);
  }
});
test('Autonomy reserves review and final even at exact budget and enforces iteration caps',async()=>{
  for(const source of [score.replace('24 credits','12 credits'),score.replace('calls 8','calls 4'),score.replace('iterations 2','iterations 1')]){
    const {calls,run}=setup(source);await flush();calls[0].resolve(batch(draft()));await flush();
    calls[1].resolve('draft');await flush();calls[2].resolve('review');await flush();calls[3].resolve('answer');await flush();
    assert.equal(run.state,'Done');assert.equal(run.round,1);assert.equal(run.spent,12);
  }
  const {calls,run}=setup(score.replace('24 credits','12 credits'));
  await flush();calls[0].resolve(batch(draft(),draft(3)));await flush();
  assert.equal(run.state,'Failed');assert.equal(calls.length,1);assert.match(run.reason,/credit/);
});
test('Isolated mode withholds peer work and permits early finish',async()=>{
  const source=score.replace('sharing team','sharing isolated');
  const {calls,run,send}=setup(source);await flush();
  calls[0].resolve(batch(draft()));await flush();calls[1].resolve('private artifact');await flush();
  assert.doesNotMatch(calls[2].prompt,/private artifact|private note/);
  calls[2].resolve('{"finish":true}');await flush();
  assert.equal(calls[3].phase,'Review');assert.match(calls[3].prompt,/private artifact/);
  send('cancel');assert.ok(calls[3].signal.aborted);calls[3].resolve('late');await flush();
  assert.equal(run.state,'Cancelled');assert.equal(run.calls,4);
  const other=setup(source);await flush();other.calls[0].resolve(batch(draft(),draft(3,[2])));await flush();
  assert.equal(other.run.state,'Failed');assert.equal(other.calls.length,1);
});
