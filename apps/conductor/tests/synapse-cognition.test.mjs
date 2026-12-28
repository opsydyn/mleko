import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,rmSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setImmediate as flush} from 'node:timers/promises';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Cognition,Knowledge} from '../synapse/cognition/session.mjs';
import {assess,indexNotes} from '../synapse/cognition/intelligence.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true,true);
const score=String(read('cognition/Cognition.mleko')).replace('iterations 2','iterations 1');
const settings=s=>compile(s,5).memory;
const note={title:'Translation',body:'Keep the bass in mono.',share:false};
const candidate={title:'New discovery',body:'Preserve low end in stereo.',quote:'Compare on several systems.'};
const deliverable='Compare on several systems. Report your findings.';
const response=deliverable+'\nDISCOVERY '+JSON.stringify(candidate);
function fixture(t,policy=score){
  const dir=mkdtempSync(join(tmpdir(),'cognition-'));
  const library=new Knowledge(dir);
  t.after(()=>{library.close();rmSync(dir,{recursive:true,force:true})});
  const calls=[];
  const agents=Array.from({length:5},(_,i)=>({name:'Agent'+i,label:'Test',async step(job){
    calls.push(job);
    if(job.phase==='Plan')return JSON.stringify({tasks:[{slot:2,after:[],instruction:'Test'}]});
    return response;
  }}));
  const session=new Cognition(agents,compile,library);
  const send=(action,fields={})=>session.command({revision:session.revision,action,score:policy,objective:'Test objective',...fields});
  return {calls,library,send,session};
}
test('Cognition Blood grammar isolates policy from Memory and resets all fields',async()=>{
  const rules=settings(score).cognition;
  assert.deepEqual(rules,{semantic:true,similarity:25,block:false,confidence:60,proposals:2});
  const strict=score.replace('warn','block').replace('semantic','literal').replace('team\n    approval','off\n    approval');
  assert.equal(settings(strict).cognition.proposals,0);
  assert.deepEqual(settings(score).cognition,rules);
  for(const [a,b] of [['semantic','remote'],['warn','ignore'],['confidence 60','confidence 101'],['25','0'],['human','automatic'],['proposals team','proposals plan']])
    assert.throws(()=>settings(score.replace(a,b)),/Line/);
  assert.throws(()=>settings(String(read('memory/Memory.mleko'))));
  const legacy=await compiler(wasm,true,true);
  assert.throws(()=>legacy(score,5));
});
test('Cognition context vectors find paraphrases without direct keyword overlap',()=>{
  const notes=[{...note,id:1},{id:2,title:'Mix',body:'Lower the vocal volume.'}];
  const semantic=indexNotes(notes,settings(score).cognition);
  assert.ok(semantic.query('reduce voice level')(notes[1])>70);
  assert.equal(semantic.query('reduce voice level')(notes[0]),0);
  assert.equal(indexNotes(notes,{semantic:false,similarity:25}).query('reduce voice level')(notes[1]),0);
  assert.ok(semantic.query('single channel subbass')(notes[0])>60);
  assert.equal(indexNotes(notes,{semantic:true,similarity:100}).query('subbass')(notes[0]),0);
});
test('Conflict clues include negation, opposite actions and comparable units',()=>{
  for(const [a,b] of [['Increase vocal gain','Reduce voice level'],['Enable compression','Do not enable compression'],
     ['Set delay to 300 ms','Set delay to 1 s'],[note.body,candidate.body]]){
    const check=assess({body:a},[{body:b}]);
    assert.equal(check.conflicts.length,1,a);
    assert.equal(check.confidence,45);
  }
  for(const [a,b] of [['Delay 1000ms','Delay 1s'],['Enable compression','Disable reverb']])
    assert.equal(assess({body:a},[{body:b}]).conflicts.length,0);
});
test('Agent proposals stay separate until explicit review and cannot grant sharing',async t=>{
  const {library,send,calls,session}=fixture(t);
  const conflict=library.save(note,'Manual',settings(score));
  send('start');await flush();
  assert.equal(session.state,'Done');
  assert.equal(library.list().length,1);
  assert.ok(calls.every(c=>!c.prompt.includes('New discovery')));
  assert.equal(session.proposals.length,3);
  assert.equal(session.tasks.at(-1).output,deliverable);
  assert.throws(()=>send('approve',{id:2}));
  assert.throws(()=>send('approve',{id:2,share:true,acknowledge:[conflict]}));
  send('reject',{id:3});
  send('approve',{id:2,body:'tampered',acknowledge:[conflict]});
  assert.throws(()=>send('approve',{id:2}));
  assert.equal(library.list()[0].body,candidate.body);
  assert.doesNotMatch(session.trace.serialize(),/discovery|Compare on/);
  send('clear');assert.equal(session.proposals.length,0);
  assert.equal(library.list().length,2);
});
test('Role restrictions, strict conflicts and quote checks hold at the server',async t=>{
  const strict=score.replace('warn','block').replace('proposals team','proposals final');
  const {library,send,session}=fixture(t,strict);
  const id=library.save(note,'Manual',settings(strict));
  send('start');await flush();
  assert.equal(session.proposals.length,1);
  assert.throws(()=>send('approve',{id:4,acknowledge:[id]}));
  for(const value of [response.replace('Compare on several systems.','No source'),response.replace('{"title"','{"action":"approve","title"'),deliverable+'\nDISCOVERY !'])
    session.acceptResult(session.tasks.at(-1),value);
  assert.equal(session.proposals.length,1);
  const disabled=fixture(t,score.replace('proposals team','proposals off'));
  disabled.send('start');await flush();
  assert.equal(disabled.session.proposals.length,0);
});
test('Previously permitted recall is rescored after contradictory evidence',t=>{
  const {library}=fixture(t);
  const policy=settings(score.replace('access local','access approved'));
  const id=library.save({...note,share:true},'Manual',policy);
  assert.equal(library.recall([id],policy).length,1);
  const opposite=library.save({...candidate,share:false},'Other',policy);
  assert.throws(()=>library.recall([id],policy));
  library.forget(opposite);assert.equal(library.recall([id],policy).length,1);
});
