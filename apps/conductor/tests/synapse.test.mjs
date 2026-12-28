import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adapter} from '../synapse/codex.mjs';
import {makeSynapse,Timeline,readTrace,kinds} from '../synapse/model.mjs';
const read=name=>readFileSync(new URL('../synapse/'+name,import.meta.url));
const engine=await makeSynapse(read('synapse.wasm')),score=String(read('Synapse.mleko'));
const plan=engine.compile(score);
test('Synapse typed event routes are keyed by event',()=>{
  assert.deepEqual(Object.keys(plan),kinds);
  const lines=score.split('\n');
  [lines[4],lines[7]]=[lines[7],lines[4]];
  assert.deepEqual(engine.compile(lines.join('\n').replaceAll('agent','run')),plan);
  for(const [a,b] of [['agent.spawn','other.spawn'],['.think','.tool'],['.tool','.banana'],
    ['2200ms','20ms'],['2200ms','2200s'],['420Hz','4200Hz'],['ice','red'],['split','foo'],
    ['AgentStream','Stream'],['0.95','1.1'],[/on agent.spawn.*$/m,'']])
    assert.throws(()=>engine.compile(score.replace(a,b)),/Line /);
  assert.throws(()=>engine.compile(score.replace('Synapse','Moiré').replace('split','oops')),/Line 5 /);
  assert.deepEqual(engine.compile(score),plan);
});
test('Synapse WASM motion is time based, reversible and load sensitive',()=>{
  const pose=engine.pose(plan.tool,310,.45);
  for(const r of Object.values(plan))assert.equal(engine.pose(r,r.ms,1).energy,0);
  assert.deepEqual(engine.pose(plan.tool,310,.45),pose);
  assert.ok(engine.pose(plan.result,310,.45).flow>pose.flow);
  assert.ok(engine.pose(plan.tool,310,1).density>pose.density);
  assert.throws(()=>engine.pose(plan.spawn,-1,0));
});
test('Synapse timeline snapshots retain hierarchy and context across seeks',()=>{
  const log=readTrace(String(read('demo.jsonl')));
  assert.equal(log.snapshot(10600).length,6);
  assert.deepEqual(readTrace(log.serialize()).snapshot(log.end),log.snapshot(log.end));
  const l=new Timeline(),add=(type,at,extra={})=>l.add({agent:'a',at,type,...extra});
  add('spawn',0,{prompt:'secret'});add('context',20,{load:.8});add('tool',20);
  add('spawn',25,{agent:'b',parent:'a'});add('complete',30);
  assert.equal(l.snapshot(26)[1].parent,'a');
  assert.equal(l.snapshot(20)[0].load,.8);
  assert.equal(l.snapshot(19)[0].load,0);
  assert.ok(!l.serialize().includes('secret'));
  for(const bad of [()=>add('think',31),()=>add('spawn',31,{agent:'c',parent:'a'}),
    ()=>add('context',32,{agent:'b',load:2}),()=>add('spawn',31),()=>add('tool',0,{agent:'b'})])assert.throws(bad);
  assert.equal(l.rows.length,5);
  assert.throws(()=>readTrace(l.serialize()+'!'),/Line 6/);
});
test('Synapse accepts the full event budget and enforces limits',()=>{
  const log=new Timeline();
  for(let i=0;i<32;i++)log.add({agent:String(i),type:'spawn',at:0,parent:i?'0':undefined});
  assert.throws(()=>log.add({agent:'32',type:'spawn',at:0,parent:'0'}));
  for(let i=32;i<20000;i++)log.add({agent:'0',type:'think',at:i});
  assert.equal(log.snapshot(19999)[0].count,19969);
  assert.throws(()=>log.add({agent:'0',type:'think',at:20000}));
});
test('Synapse Codex adapter discards content and emits one public turn',()=>{
  const log=new Timeline(),accept=adapter(e=>log.add({...e,at:log.rows.length}));
  accept({type:'turn.started'});
  for(const type of ['item.started','item.completed']){
    for(const kind of ['reasoning','agent_message','command_execution'])
      accept({type,item:{type:kind,command:'secret',text:'secret',exit_code:1}});
  }
  accept({type:'turn.completed'});accept({type:'turn.started'});
  assert.deepEqual(log.rows.map(r=>r.type),['spawn','think','tool','error','complete']);
  assert.ok(!log.serialize().includes('secret'));
});
