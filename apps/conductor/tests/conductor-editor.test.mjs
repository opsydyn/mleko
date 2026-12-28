import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const {carbon}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const score=read('Conductor.mleko').toString();
const check=text=>{
  const plan=carbon.check(text);
  assert(plan.ok,plan.message);
  return plan;
};

test('Conductor inserts a complete policy with comments and indentation intact',()=>{
  const cp=read('Counterpoint.mleko').toString()
    .replace('harmony: both)','harmony: both) # keep my rules').replaceAll('\n','\r\n');
  const s=carbonSyntax(cp);
  assert.equal(s.setConduct({enabled:false}),cp);
  const upgraded=s.setConduct({enabled:true});
  assert(upgraded.includes('# keep my rules\r\n    conduct(every: 2beat,'));
  assert(!upgraded.replaceAll('\r\n','').includes('\n'));
  assert.deepEqual(check(upgraded).conduct,check(score).conduct);
  assert.deepEqual(check(upgraded).counterpoint,check(cp).counterpoint);
  const custom=s.setConduct({enabled:true,every:3,confidence:.42,fade:.75});
  const plan=check(custom);
  assert.deepEqual(plan.conduct,{...check(score).conduct,every:3,confidence:.42,fade:.75});
  const off=carbonSyntax(custom).setConduct({enabled:false});
  assert.equal(carbonSyntax(off).setConduct({enabled:true}),custom);
  assert.deepEqual(check(off).conduct.rules,plan.conduct.rules);
  assert.deepEqual(check(carbonSyntax(custom).setCounterpoint(false)).conduct,plan.conduct);
  for(const name of ['Carbon','Stems','Handoff']){
    const src=read(name+'.mleko').toString();
    assert.equal(carbonSyntax(src).setConduct({enabled:true}),src);
  }
});

test('Arrangement selectors bind by section and deck identity after reordering and changing leader',()=>{
  const lines=score.split('\n');
  const rules=lines.filter(s=>s.includes('arrange('));
  const text=lines.map(s=>s.includes('arrange(')?rules.pop():s).join('\r\n')
    .replace('"Conductor"','"♫ conduct(every: 1beat) arrange(drop)"')
    .replaceAll('dawn','conduct').replaceAll('dusk','arrange')
    .replace('drums: focus, bass: focus','drums: # arrange(drop, priority: 0)\r\n        focus, bass: focus');
  const src=carbonSyntax(text).setMaster('arrange','conduct');
  const s=carbonSyntax(src),plan=check(src);
  assert.equal(plan.master,1);
  assert.equal(s.parts.map(t=>t.text).join(''),src);
  assert.deepEqual(s.routes.map(r=>r.kind),['duck','duck','echo','echo']);
  assert.deepEqual(s.arrangements.map(rule=>rule.section.text),['flow','buildup','breakdown','drop']);
  const changed=s.setArrange(3,{drums:0,bass:1,priority:.88});
  assert.equal(changed,src.replace('drop, priority: 1','drop, priority: 0.88')
    .replace('        focus, bass: focus','        conduct, bass: arrange'));
  for(const stmt of [s.conduct,...s.arrangements])
    assert.equal(s.parts.find(t=>t.start===stmt.start).kind,'command');
  assert.equal(carbonSyntax(s.setArrange(0,{harmony:7})).arrangements[0].harmony.kind,'value');
  for(const [i,role] of s.roles.entries())for(let v=0;v<8;v++){
    const changed=check(s.setArrange(i,{[role]:v}));
    const expected=structuredClone(plan.conduct);
    expected.rules[i].sources[i]=v;
    assert.deepEqual(changed.conduct,expected);
    for(const field of ['decks','stems','counterpoint','master','routes','reactions'])
      assert.deepEqual(changed[field],plan[field]);
  }
  assert.equal(s.setArrange(4,{vocals:0}),src);
  assert.equal(s.setArrange(0,{drums:8}),src);
  assert.equal(s.setArrange(3,{bass:2.5}),src);
});

test('Sparse edits preserve unrelated rules and invalid drafts leave the playing policy intact',()=>{
  const live=carbon.compile(score);
  assert(live.ok);
  const s=carbonSyntax(score);
  const changed=s.setConduct({every:1,fade:1e-8});
  assert.equal(changed,score.replace('every: 2beat, fade: 0.5beat','every: 1beat, fade: 0.00000001beat'));
  assert.equal(check(changed).conduct.fade,1e-8);
  assert.equal(check(s.setArrange(3,{priority:1e-8})).conduct.rules[3].priority,1e-8);
  for(const bad of [s.setConduct({every:0}),s.setConduct({confidence:1.1}),s.setConduct({fade:2.1}),
    s.setArrange(2,{priority:2}),score.slice(0,s.conduct.fade.end),score+'\narrange(']){
    assert(!carbon.check(bad).ok);
    assert.equal(carbonSyntax(bad).parts.map(t=>t.text).join(''),bad);
    assert.equal(carbon.current,live);
  }
});

