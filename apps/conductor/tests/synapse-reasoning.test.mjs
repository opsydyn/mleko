import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,rmSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setImmediate as flush} from 'node:timers/promises';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Reasoning,Knowledge} from '../synapse/reasoning/session.mjs';
import {history} from '../synapse/reasoning/model.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true,true,true);
const score=String(read('reasoning/Reasoning.mleko')).replace('iterations 2','iterations 1').replace('access local','access approved');
const policy=compile(score,5).memory;
const note={title:'Translation',body:'Keep sub bass in mono.',share:true};
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'reasoning-'));
  let clock=1700000000000;
  const library=new Knowledge(dir,()=>clock);
  t.after(()=>{library.close();rmSync(dir,{recursive:true,force:true})});
  const target=library.save(note,'Manual',policy);
  const add=(kind,ref=target)=>library.save({title:'Finding',body:'Test results',share:false,kind,target:ref},'Manual',policy);
  return {library,target,add,tick:()=>clock+=86400000,dir};
}
test('Reasoning score requires explicit limits and cannot execute experiments',async()=>{
  assert.deepEqual(policy.reasoning,{questions:true,challenges:true,experiments:true,evidence:2,hold:true});
  for(const [a,b] of [['experiments propose','experiments execute'],['evidence 2','evidence 0'],['contested hold','contested ignore'],['approval human','approval automatic']])
    assert.throws(()=>compile(score.replace(a,b),5),/Line/);
  const disabled=compile(score.replaceAll(' on\n',' off\n').replace('propose\n','off\n').replace('hold','allow'),5);
  assert.deepEqual(disabled.memory.reasoning,{questions:false,challenges:false,experiments:false,evidence:2,hold:false});
  const old=await compiler(wasm,true,true,true);
  assert.throws(()=>old(score,5));
});
test('Timeline recomputes balance and holds recall until counterevidence arrives',t=>{
  const {library,target,add}=fixture(t);
  const trail=()=>history({id:target},library.list(),policy.reasoning);
  add('question');add('experiment');add('challenge');
  assert.equal(trail().status,'Contested');
  assert.throws(()=>library.recall([target],policy),/held/);
  assert.equal(library.recall([target],compile(score.replace('hold','allow'),5).memory).length,1);
  add('support');assert.equal(trail().status,'Open');
  add('support');const last=add('support');
  assert.equal(trail().status,'Supported');
  assert.deepEqual(trail().points.map(p=>p.balance),[0,0,-1,0,1,2]);
  library.forget(last);assert.equal(trail().status,'Open');
  assert.deepEqual({...library.recall([target],policy)[0]},{title:note.title,body:note.body});
  library.forget(target);assert.deepEqual(library.list(),[]);
});
test('Invalid links roll back and expired conclusions purge younger evidence',t=>{
  const {library,target,add,tick}=fixture(t);
  tick();const id=add('question');
  for(const [kind,ref] of [['support',null],['challenge',id],['conclusion',target],['question','missing'],['execute',target]])
    assert.throws(()=>add(kind,ref));
  assert.throws(()=>library.save({...note,kind:'support',target},'Manual',policy));
  assert.throws(()=>library.save({...note,kind:'challenge',share:false,target},'Manual',compile(score.replace('challenges on','challenges off'),5).memory));
  assert.equal(library.list().length,2);
  for(let i=0;i<29;i++)tick();
  assert.deepEqual(library.list(),[]);
});
test('Agents can only address attached references, with human approval and no downstream metadata',async t=>{
  const {library,target}=fixture(t);
  const calls=[];
  const agents=Array.from({length:5},(_,i)=>({name:'Agent'+i,label:'Test',async step(job){
    calls.push(job);
    if(job.phase==='Plan')return JSON.stringify({tasks:[{slot:2,after:[],instruction:'Test'}]});
    const quote='Measure phase before mixing.';
    return quote+'\nDISCOVERY '+JSON.stringify({kind:'challenge',target:job.phase==='Review'?2:1,title:'Phase check',body:'Check sub cancellation.',quote});
  }}));
  const session=new Reasoning(agents,compile,library);
  const send=(action,fields={})=>session.command({revision:session.revision,action,score,objective:'Test objective',...fields});
  send('start',{memories:[target]});await flush();
  assert.equal(session.state,'Done');
  assert.equal(library.list().length,1);
  assert.deepEqual(session.proposals.map(p=>p.id),[2,4]);
  assert.ok(calls.every(c=>!c.prompt.includes('Phase check')&&!c.prompt.includes(target)));
  send('approve',{id:2,target:'tampered',kind:'support'});
  assert.equal(library.list()[0].target,target);
  assert.equal(library.list()[0].kind,'challenge');
  send('forget',{id:target});
  assert.throws(()=>send('approve',{id:4}));
  assert.equal(library.list().length,0);
  assert.doesNotMatch(session.trace.serialize(),/Phase check/);
});
test('A forgotten reference cannot redirect an in-flight challenge',async t=>{
  const {library,target}=fixture(t);
  const second=library.save({...note,title:'Second record'},'Manual',policy);
  const gate=Promise.withResolvers();
  const agents=Array.from({length:5},(_,i)=>({name:'Agent'+i,label:'Test',async step(job){
    if(job.phase==='Plan')return JSON.stringify({tasks:[{slot:2,after:[],instruction:'Test'}]});
    if(job.phase!=='Draft')return 'No change.';
    await gate.promise;
    const quote='Measure phase first.';
    return quote+'\nDISCOVERY '+JSON.stringify({kind:'challenge',target:1,title:'First record',body:quote,quote});
  }}));
  const session=new Reasoning(agents,compile,library);
  session.command({revision:0,action:'start',score,objective:'Test',memories:[target,second]});
  await flush();
  assert.equal(session.tasks[1].state,'Running');
  session.command({revision:session.revision,action:'forget',id:target});
  gate.resolve();await flush();
  assert.equal(session.state,'Done');
  assert.deepEqual(session.proposals,[]);
  assert.deepEqual(session.ids,[second]);
});
