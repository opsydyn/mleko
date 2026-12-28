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
test('Synapse keeps pre-orchestration scores and rejects duplicate collaboration routes',()=>{
  const legacy=engine.compile(score.replace(/^.*agent\.(wait|handoff).*$/gm,''));
  assert.deepEqual(legacy.wait,plan.context);
  assert.deepEqual(legacy.handoff,plan.result);
  assert.throws(()=>engine.compile(score.replace('agent.wait','agent.handoff')),/Duplicate/);
});
test('Synapse WASM counts indirect waits across handoffs, rewinds and replay',()=>{
  const log=readTrace(String(read('demo.jsonl')));
  for(const trace of [log,readTrace(log.serialize())]){
    for(const [at,n] of [[10600,2],[15800,1],[22400,2],[28600,1],[34000,0],[10600,2]]){
      const nodes=trace.snapshot(at),flow=engine.analyse(nodes);
      assert.equal(flow.blocked,n);
      assert.equal(flow.running+flow.blocked,nodes.filter(r=>r.type!=='complete').length);
      assert.equal(flow.bottleneck?.agent,n===2?'Builder':n===1?'Verifier':undefined);
      assert.equal(flow.bottleneck?.impact??0,n);
    }
  }
});
test('Synapse rejects invalid edges atomically and releases matching waits only',()=>{
  const l=new Timeline();
  const add=(agent,type,target)=>l.add({agent,type,target,at:l.rows.length,...(type==='context'?{load:.6}:{})});
  add('a','spawn');
  for(const agent of ['b','c'])l.add({agent,type:'spawn',parent:'a',at:1});
  add('a','wait','b');add('b','wait','c');add('a','context');
  for(const target of ['a','b','c','unknown'])assert.throws(()=>add('c','wait',target));
  assert.throws(()=>add('a','handoff','a'));
  assert.throws(()=>add('a','think','b'));
  assert.equal(l.rows.length,6);
  add('c','handoff','a');
  assert.equal(engine.analyse(l.snapshot(l.end)).blocked,2);
  add('c','complete');
  assert.equal(engine.analyse(l.snapshot(l.end)).blocked,1);
  assert.throws(()=>add('a','wait','c'));
  add('a','think');
  assert.equal(engine.analyse(l.snapshot(l.end)).blocked,0);
  assert.equal(l.snapshot(5)[0].waitMs,2);
  assert.throws(()=>engine.analyse([{agent:'a',waiting:'b'},{agent:'b',waiting:'a'}]));
});

import {Command} from '../synapse/command.mjs';
test('Command moves a checkpoint without repeating input, including a chain of waiting reviews',()=>{
  const source=readTrace(String(read('demo.jsonl'))),before=source.serialize();
  const c=new Command(source,engine);
  c.assign('Builder','load');
  c.assign('Verifier','review','Builder');
  c.assign('Scribe','review','Verifier');
  c.tick(250);c.tick(250);
  const task=c.worker('Builder').task;
  assert.equal(task.cursor,2);
  c.pause('Builder',true);
  c.tick(250);assert.equal(task.cursor,2);
  assert.throws(()=>c.redirect('Builder','Verifier'));
  c.redirect('Builder','Scout');
  assert.equal(c.worker('Scout').task,task);
  assert.equal(c.worker('Builder').paused,true);
  assert.equal(c.analyse().bottleneck.agent,'Scout');
  assert.equal(c.analyse().bottleneck.impact,2);
  c.redirect('Verifier','Architect');
  c.pause('Architect',true);
  assert.equal(c.resolve(),'Scout');
  for(let i=0;i<5;i++)c.tick(250);
  assert.equal(c.reports.length,1);
  assert.equal(c.worker('Architect').task.cursor,0);
  assert.equal(c.resolve(),'Architect');
  for(let i=0;i<10;i++)c.tick(250);
  assert.equal(c.analyse().blocked,0);
  assert.deepEqual(c.reports.map(r=>r.worker),['Scout','Architect','Scribe']);
  assert.equal(c.reports[2].total,source.rows.length);
  assert.equal(c.reports[2].reviewOf,2);
  assert.equal(source.serialize(),before);
  assert.deepEqual(readTrace(c.log.serialize()).snapshot(c.at),c.log.snapshot(c.at));
});
test('Command computes independent results, validates assignments and handles empty reviews',()=>{
  const source=readTrace(String(read('demo.jsonl')));
  const c=new Command(source,engine);
  assert.throws(()=>c.assign('Builder','shell'));
  assert.throws(()=>c.assign('Builder','review','Scout'));
  c.assign('Builder','flow');
  c.assign('Scout','errors');
  assert.throws(()=>c.assign('Scout','load'));
  assert.throws(()=>c.resolve());
  c.tick(250);
  assert.equal(c.worker('Builder').task.cursor,c.worker('Scout').task.cursor);
  for(let i=0;i<80;i++)c.tick(250);
  assert.deepEqual(c.reports.find(r=>r.kind==='errors').entries,[['Verifier',1]]);
  assert.deepEqual(c.reports.find(r=>r.kind==='flow').entries,[['Builder',31100],['Verifier',26200]]);
  const empty=new Command(readTrace('{"agent":"Only","at":0,"type":"spawn"}'),engine);
  empty.assign('Scout','errors');empty.assign('Scribe','review','Scout');empty.tick(250);
  assert.equal(empty.reports[1].total,0);
});
