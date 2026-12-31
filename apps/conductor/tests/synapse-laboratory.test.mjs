import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,rmSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Laboratory,Knowledge} from '../synapse/laboratory/session.mjs';
import {measure,parse,example} from '../synapse/laboratory/stereo.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true,true,true,true);
const score=String(read('laboratory/Laboratory.mleko')).replace('iterations 2','iterations 1').replace('access local','access approved');
const policy=compile(score,5).memory;
const note={title:'Translation',body:'Keep sub bass in mono.',share:true};
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'lab-'));
  const library=new Knowledge(dir);
  t.after(()=>{library.close();rmSync(dir,{recursive:true,force:true})});
  const target=library.save(note,'Manual',policy);
  const id=library.save({title:'Phase test',body:example,kind:'experiment',share:false,target},'Manual',policy);
  const agents=Array.from({length:5},(_,i)=>({name:'Agent'+i,label:'Test',async step(){throw Error('Unexpected call')}}));
  const session=new Laboratory(agents,compile,library);
  const send=(action,extra={})=>session.command({action,id,revision:session.revision,score,confirm:true,recipe:example,...extra});
  return {library,target,id,session,send};
}
test('Blood isolates Laboratory and rejects automatic execution and excessive quotas',async()=>{
  assert.deepEqual(policy.laboratory,{stereo:true,runs:8,frames:96000});
  for(const [a,b] of [['stereo permit','stereo shell'],['runs 8','runs 0'],['runs 8','runs 101'],
    ['frames 96000','frames 196801'],['approval human\n  }\n\n  #','approval automatic\n  }\n\n  #']])
    assert.throws(()=>compile(score.replace(a,b),5),/Line/);
  const legacy=await compiler(wasm,true,true,true,true);
  assert.throws(()=>legacy(score,5));
});
test('Mono RMS matches the analytic equal-amplitude sum at every phase',()=>{
  for(const hz of [20,80,440,20000]){
    const body='stereo '+hz+' Hz sweep 180 deg steps 19 minimum 50%';
    const result=measure(body,policy,0);
    for(const p of result.points)assert.ok(Math.abs(p.percent-100*Math.cos(p.angle*Math.PI/360))<.000051);
    assert.equal(result.worst,0);
    assert.deepEqual(result,measure(body,policy,0));
  }
  assert.equal(measure(example.replace('70%','50%'),policy,0).passed,true);
  for(const body of [example+'; cmd',example.replace('80 Hz','81 Hz'),example.replace('9 minimum','42 minimum'),'https://example.org','{}'])
    assert.equal(parse(body),null);
});
test('Exact approval, current revision, quota and both permissions are required',t=>{
  const {session,send,target}=fixture(t);
  for(const extra of [{confirm:false},{revision:1},{recipe:'other'},{id:target},
    {score:score.replace('stereo permit','stereo off')},{score:score.replace('experiments propose','experiments off')},
    {score:score.replace('frames 96000','frames 9600')}])
    assert.throws(()=>send('execute',extra));
  assert.equal(session.runs,0);
  send('execute');
  assert.throws(()=>send('execute'));
  assert.throws(()=>send('publish',{kind:'conclusion'}));
  send('discard');
  assert.throws(()=>send('execute',{score:score.replace('runs 8','runs 1')}));
  assert.throws(()=>send('execute',{revision:0}));
  assert.equal(session.runs,1);
});
test('Server binds actual readings to the conclusion, blocks duplicate votes and deletes linked results',t=>{
  const {session,library,target,send}=fixture(t);
  send('execute');
  assert.equal(session.snapshot().lab.result.worst,50);
  assert.equal(library.list().length,2);
  send('publish',{kind:'challenge',body:'forged',target:'unknown',share:true});
  const result=library.list()[0];
  assert.equal(result.target,target);
  assert.equal(result.share,0);
  assert.match(result.body,/50% · FAIL/);
  assert.doesNotMatch(result.body,/forged/);
  assert.throws(()=>library.recall([target],policy));
  send('execute');
  assert.throws(()=>send('publish',{kind:'support'}));
  assert.equal(library.list().length,3);
  send('forget',{id:target});
  assert.equal(session.snapshot().lab.result,null);
  assert.deepEqual(library.list(),[]);
});
