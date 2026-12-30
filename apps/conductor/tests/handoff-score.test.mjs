import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{kicks:[],events:[]});
const core=engine.carbon;
const score=name=>read(name+'.mleko').toString();
const harmony=score('Harmony');
const transition=`transition(dawn, to: dusk) {
  anticipate: 32beat
  duration: 16beat
  arrive: drop
  harmony: compatible
  tension: gradual
  bass: exchange
  resolve: native_key
}`;
const rising='on transition.tension { scatter: 0.85, pull: 0.92 }';
const release='on transition.resolve { flash: 1, merge: 0.98 }';
const add=(rule,source=harmony)=>source.replace('    at(0beat','    '+rule+'\n    at(0beat');
const check=text=>{
  const plan=core.check(text);
  assert(plan.ok,plan.message);
  return plan;
};
const defaults={from:0,to:1,anticipate:32,duration:16,arrive:'drop',harmony:'compatible',
  tension:'gradual',bass:'exchange',resolve:'native_key',enabled:true,onTension:{},onResolve:{}};

test('Handoff compiles the proposed transition and keeps both visual cues separate from deck reactions',()=>{
  const t=check(score('Handoff')),before=check(harmony);
  const expected={...defaults,onTension:{scatter:.85,pull:.92},onResolve:{flash:1,merge:.98}};
  assert.deepEqual(t.transition,expected);
  assert.deepEqual(check(add([rising,transition,release].join('\n'))).transition,expected);
  assert.deepEqual(check(add(transition)).transition,defaults);
  for(const key of ['decks','lock','pace','harmony','phrase','keys','routes','reactions'])
    assert.deepEqual(t[key],before[key]);
  assert.deepEqual(t.transition,expected);
  assert(Object.isFrozen(t.transition)&&Object.isFrozen(t.transition.onTension)&&Object.isFrozen(t.transition.onResolve));
  assert.throws(()=>t.transition.onResolve.merge=0,TypeError);
});

test('Handoff direction follows the declared master, limits and options survive edits in either order',()=>{
  const reverse=transition.replace('dawn, to: dusk','dusk, to: dawn')
    .replace('32beat','256beat').replace('16beat','64beat').replace('drop','breakdown')
    .replace('compatible','exact').replace('gradual','linear').replace('exchange','blend')
    .replace('native_key','matched_key\n  enabled: false');
  const base=harmony.replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk');
  const plan=check(add(reverse+' '+release,base));
  assert.deepEqual(plan.transition,{from:1,to:0,anticipate:256,duration:64,arrive:'breakdown',
    harmony:'exact',tension:'linear',bass:'blend',resolve:'matched_key',enabled:false,
    onTension:{},onResolve:{flash:1,merge:.98}});
  const first=transition.replace('drop','buildup').replace('32beat','1beat').replace('16beat','1beat');
  const text=harmony.replace('    lock(',first+'\n'+rising.replace('0.85','0')+'\n    lock(');
  assert.deepEqual(check(text).transition,{...defaults,anticipate:1,duration:1,arrive:'buildup',
    onTension:{scatter:0,pull:.92}});
});

test('Handoff cues coexist with a deck named transition, even through comments',()=>{
  const text=harmony.replaceAll('dawn','transition');
  assert.equal(check(text).transition,undefined);
  const rule=transition.replace('dawn','transition')+'\n'+rising+'\n'+release;
  const result=check(add(rule,text).replaceAll('transition.', 'transition # note\r\n . '));
  assert.equal(result.reactions.length,3);
  assert.equal(result.reactions[0].section,'buildup');
  assert.equal(result.transition.onTension.scatter,.85);
  assert.equal(result.transition.onResolve.merge,.98);
});

test('Malformed transitions and conflicting event cues do not replace the live score',()=>{
  const live=engine.compile(score('Handoff'));
  assert(live.ok,live.message);
  const sample={a:{beat:5},b:{beat:11}},frame=core.frame(sample);
  const edits=[
    ['dawn, to: dusk','dusk, to: dawn'],['dawn, to: dusk','dawn, to: dawn'],
    ['dawn, to: dusk','dawn, to: absent'],['32beat','16ms'],['32beat','0beat'],
    ['32beat','257beat'],['32beat','2.5beat'],['16beat','33beat'],['16beat','0beat'],
    ['16beat','1.5beat'],['16beat','2st'],['16beat','65beat'],['drop','flow'],
    ['compatible','chromatic'],['gradual','stepped'],['exchange','mono'],['native_key','root'],
    ['native_key','native_key enabled: on'],['native_key','native_key enabled: true enabled: false'],
    ['duration: 16beat',''],['duration: 16beat','duration: 16beat,'],['arrive: drop','easing: drop']
  ];
  const rules=[...edits.map(([a,b])=>transition.replace(a,b)),rising,release,transition+' '+transition,
    ...[rising+' '+rising,release+' '+release,rising.replace('0.85','1.01'),release.replace('0.98','1.5'),
      rising.replace('scatter','flash'),release.replace('1, merge','1beat, merge'),
      release.replace('resolve','end'),rising.replace(', pull: 0.92','')].map(x=>transition+' '+x)];
  for(const text of [...rules.map(x=>add(x)),...['Carbon','Lock','Phrase'].map(name=>add(transition,score(name))),
    add(transition,harmony.replace(/^    (phrase|pair)\(.*\)$/gm,''))]){
    const bad=engine.compile(text);
    assert(!bad.ok&&bad.line>0&&bad.column>0&&bad.message,text);
    assert.equal(core.current,live);
    assert.equal(engine.current,live);
    assert.deepEqual(frame,core.frame(sample));
  }
});

test('Handoff follows all 64 harmony markers and does not persist across shorter record previews',()=>{
  const rows=Array.from({length:64},(_,i)=>'key(dusk, at: '+i+'beat, value: Bb_minor)');
  const text=add([...rows,transition].join('\n'));
  const plan=engine.compile(text);
  assert(plan.ok,plan.message);
  assert.equal(plan.harmony.keys.length,64);
  assert.deepEqual(plan.harmony.keys[63],{deck:1,beat:63,key:22});
  assert.deepEqual(plan.transition,defaults);
  for(const small of [add(rows.join('\n')),harmony,score('Phrase'),score('Lock'),score('Carbon')]){
    assert.equal(check(small).transition,undefined);
    assert.equal(core.current,plan);
    engine.wasm.memory.grow(1);
    assert.equal(core.pace(0,plan),1);
    assert.deepEqual(plan.transition,defaults);
  }
});
