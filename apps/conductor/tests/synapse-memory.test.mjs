import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {readFileSync,rmSync,mkdtempSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Memory} from '../synapse/memory/session.mjs';
import {Library} from '../synapse/memory/store.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true);
const score=String(read('memory/Memory.mleko')),approved=score.replace('access local','access approved');
const day=86400000;
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'memory-test-'));
  let library,clock=5000;
  const now=()=>clock;
  function restart(){
    library?.close();library=new Library(directory,now);
    return library;
  }
  const calls=[];
  function session(){
    return new Memory(Array.from({length:5},(_,i)=>({name:'Agent'+i,label:'Example',step(job){
      return new Promise(resolve=>calls.push({...job,resolve}));
    }})),compile,library);
  }
  t.after(()=>{library.close();rmSync(directory,{recursive:true,force:true})});
  return {directory,db:restart(),restart,session,calls,advance:ms=>clock+=ms};
}
const note={title:'Mix',body:'Private observation',share:true};
const start=(s,ids,source=approved)=>s.command({revision:s.revision,action:'start',objective:'Build a mix',score:source,memories:ids});
const proposal=JSON.stringify({tasks:[{slot:2,instruction:'Check mix',after:[]}]});
test('Blood Memory grammar requires explicit bounded permissions',async()=>{
  assert.deepEqual(compile(score,5).memory,{days:30,capacity:100,approved:false,recall:3});
  for(const [a,b] of [['30 days','0 days'],['local','open'],['recall 3','recall 6'],['capacity 100','capacity 201']])
    assert.throws(()=>compile(score.replace(a,b),5),/Line/);
  assert.throws(()=>compile(String(read('autonomy/Autonomy.mleko')),5));
  assert.throws(()=>compile(score,4));
  const autonomous=await compiler(wasm,true);
  assert.throws(()=>autonomous(score,5));
});
test('SQLite preserves expiry across restart and rejects over-capacity saves',t=>{
  const f=fixture(t),policy=compile(approved,5).memory;
  const id=f.db.save(note,'Manual',policy);
  assert.equal(statSync(join(f.directory,'discoveries.sqlite')).mode&0o777,0o600);
  const db=f.restart();
  assert.equal(db.list()[0].id,id);
  assert.throws(()=>db.save(note,'Manual',{...policy,capacity:1}));
  assert.equal(db.list().length,1);
  f.advance(day);
  assert.throws(()=>db.recall([id],{...policy,days:1}));
  f.advance(29*day);
  assert.deepEqual(db.list(),[]);
  assert.deepEqual(f.restart().list(),[]);
});
test('Changing scores never upgrades a private record. No default recall',async t=>{
  const f=fixture(t),s=f.session();
  const remember={revision:0,action:'remember',score,...note};
  assert.throws(()=>s.command(remember));
  s.command({...remember,share:false});
  const id=f.db.list()[0].id;
  assert.throws(()=>start(s,[id]));
  const shared=f.db.save(note,'Manual',compile(approved,5).memory);
  assert.throws(()=>start(s,[shared],score));
  assert.throws(()=>start(s,[shared],approved.replace('recall 3','recall 0')));
  assert.throws(()=>start(s,[shared,shared]));
  assert.throws(()=>start(s,['missing']));
  assert.equal(f.calls.length,0);
  start(s,[]);await flush();
  assert.doesNotMatch(f.calls[0].prompt,/Private observation/);
  s.stop('Cancelled');
});
test('Selected memory is available across sessions and removed before the next dispatch',async t=>{
  const f=fixture(t),s=f.session();
  s.command({action:'remember',revision:0,score:approved,...note});
  const id=f.restart().list()[0].id,run=f.session();
  start(run,[id]);await flush();
  assert.match(f.calls[0].prompt,/Private observation/);
  assert.doesNotMatch(JSON.stringify(run.snapshot()),/Private observation/);
  run.command({action:'forget',id,revision:run.revision});
  f.calls[0].resolve(proposal);await flush();
  assert.doesNotMatch(f.calls[1].prompt,/Private observation/);
  assert.equal(run.trace.serialize().includes(note.body),false);
  run.stop('Cancelled');
  assert.deepEqual(f.restart().list(),[]);
});
test('Expiration between calls prevents dispatch and does not charge another attempt',async t=>{
  const f=fixture(t),s=f.session();
  const id=f.db.save(note,'Manual',compile(approved,5).memory);
  start(s,[id]);await flush();
  f.advance(30*day);f.calls[0].resolve(proposal);await flush();
  assert.equal(s.state,'Failed');assert.equal(s.calls,1);assert.equal(s.spent,2);
});
