import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const plain=read('Carbon.mleko').toString();
const withRules=(rules,base=plain)=>base.replace('    at(0beat',rules+'\n    at(0beat');
const rule=(target='ring.bend',by='dawn.energy',depth=1)=>
  'project('+target+', by: '+by+', depth: '+depth+')';
const check=code=>{
  const p=core.check(code);
  assert.equal(p.ok,true,p.message);
  return p;
};

test('Every visual inlet accepts every signal on an ordinary two-deck score',()=>{
  const targets=['silk.fold','silk.width','silk.opacity','ring.bend','ring.twist',
    'ring.ripple','ring.opacity','ring.morph','ring.scatter','ring.abstract','backdrop.q13'];
  const signals=[...['dawn','dusk'].flatMap(deck=>['energy','bass','air','hit','vocals','drums','sub',
    'harmony','buildup','drop','breakdown'].map(field=>deck+'.'+field)),
    'mix.position','mix.pull','mix.scatter','mix.flash','key.tension','key.change',
    'handoff.progress','handoff.vocals','handoff.drums','handoff.bass','handoff.harmony',
    'gesture.fader','gesture.cue','gesture.loop','gesture.jog'];
  assert.deepEqual(core.projectionTargets,targets);
  assert.deepEqual(core.projectionSources(check(plain)),signals);
  const input=Object.fromEntries(signals.map((key,i)=>[key,(i+1)/signals.length]));
  for(let j=0;j<signals.length;j++){
    const expected=targets.map((target,i)=>({target,by:signals[(j+i)%signals.length],depth:i/10}));
    const code=withRules(expected.map(p=>rule(p.target,p.by,p.depth)).reverse().join('\n'));
    const plan=check(code);
    for(const o of [plan,plan.projections,...plan.projections,core.projectionTargets,core.projectionSources(plan)])
      assert(Object.isFrozen(o));
    assert.deepEqual(plan.projections,expected);
    const values=Object.fromEntries(expected.map(p=>[p.target,input[p.by]*p.depth]));
    assert.deepEqual(core.project(plan,input),values);
  }
});

test('One source can feed several targets and disconnected ports differ from depth zero',()=>{
  const code=withRules(['silk.fold','ring.scatter','backdrop.q13']
    .map((target,i)=>rule(target,'dusk.drums',i/2)).join('\n'));
  const p=check(code);
  const expected=n=>({'silk.fold':0,'ring.scatter':n/2,'backdrop.q13':n});
  for(const [level,n] of [[0,0],[-1,0],[.3,.3],[1,1],[5,1]])
    assert.deepEqual(core.project(p,{'dusk.drums':level}),expected(n));
  assert.deepEqual(core.project(p),expected(0));
  for(const v of [NaN,Infinity,-Infinity,'1',false])
    assert.throws(()=>core.project(p,{'dusk.drums':v}),RangeError);
  assert.throws(()=>core.project({...p},{}),/checked Carbon/);
  engine.wasm.memory.grow(1);
  assert.deepEqual(core.project(p,{'dusk.drums':1}),expected(1));
});

test('Qualified deck references survive custom names and namespace overlap',()=>{
  for(const [a,b] of [['sunrise','north'],['key','mix'],['gesture','project']]){
    const code=withRules(rule('ring.ripple',a+'.hit')+' '+rule('silk.width',b+'.bass'),
      plain.replaceAll('dawn',a).replaceAll('dusk',b));
    const p=check(code.replace('    on ',rule('ring.abstract','gesture.cue')+'\n    on '));
    const signals={[a+'.hit']:.25,[b+'.bass']:.45,'gesture.cue':.75};
    assert.deepEqual(core.project(p,signals),{'ring.ripple':.25,'ring.abstract':.75,'silk.width':.45});
  }
  const legacy=plain.replaceAll('dawn','handoff');
  assert.equal(check(legacy).projections,undefined);
  assert.match(core.check(withRules(rule('ring.morph','handoff.bass'),legacy)).message,/Rename/);
});

test('Invalid routes and previews retain the live score and byte-accurate diagnostics',()=>{
  const p=engine.compile(withRules(rule()));
  assert(p.ok,p.message);
  const prefix='\ufeff# 🪩  Projection\r\n';
  const preview=engine.compile(withRules(rule('silk.fold','dusk.hit')),{preview:true});
  assert.deepEqual(core.project(preview,{'dusk.hit':1}),{'silk.fold':1});
  assert.equal(engine.current,p);
  for(const bad of [rule('ring.attack'),rule('silk.hit'),rule('backdrop.q14'),rule('dawn.energy'),
    rule('silk.fold','ring.bend'),rule('silk.fold','unknown.hit'),rule('ring.twist','dusk.fold'),
    rule('ring.morph','key.drop'),rule('ring.morph','handoff.unknown'),rule('silk.fold','mix.energy'),
    rule('ring.abstract','gesture.seek'),rule('ring.ripple','dusk.unknown'),rule('silk.width','dusk.air',1.01),
    rule('silk.opacity','gesture.jog',-1),rule('silk.fold','key.tension','1beat'),rule()+' '+rule()]){
    const invalid=prefix+withRules(bad);
    const result=engine.compile(invalid);
    assert.equal(result.ok,false,bad);
    assert(result.line>1&&result.column>0&&result.message);
    if(bad===rule()+' '+rule()){
      assert.match(result.message,/one projection/);
      assert.equal(result.offset,invalid.lastIndexOf('ring.bend'));
    }
    assert.equal(engine.current,p);
    assert.deepEqual(core.project(p,{'dawn.energy':.6}),{'ring.bend':.6});
  }
});

test('Visual programs preserve mix, timing and stem output across legacy record sizes',()=>{
  for(const file of ['Carbon','Lock','Phrase','Harmony','Handoff','Timbre','Stems','Counterpoint',
    'Conductor','StemRelay','Cue','Take']){
    const code=read(file+'.mleko').toString();
    const source=withRules(rule('silk.fold','handoff.bass',.75),code);
    const active=check(source),legacy=check(code);
    const {projections,...audio}=active;
    assert.deepEqual(projections,[{target:'silk.fold',by:'handoff.bass',depth:.75}],file);
    assert.deepEqual(audio,legacy,file);
    assert.deepEqual(core.project(legacy,{}),{});
    for(const beat of [-.5,0,2.75,8,15.999,50.1]){
      const state={a:{playing:true,beat,bass:.2},b:{playing:true,beat,air:.5}};
      assert.deepEqual(core.frame(state,active),core.frame(state,legacy),file);
      assert.equal(core.pace(beat,active),core.pace(beat,legacy),file);
      assert.deepEqual(core.project(active,{'handoff.bass':.5}),{'silk.fold':.375});
      if(active.stems){
        const levels=Array(8).fill(.4);
        assert.deepEqual(core.stemFrame(levels,active,beat),core.stemFrame(levels,legacy,beat),file);
      }
    }
  }
});

test('Native frame rejects malformed records and nonfinite readings before publishing',()=>{
  const w=engine.wasm;
  const alloc=n=>w.blood_alloc(n*8,16);
  const plan=alloc(1119),signals=alloc(37),out=alloc(11);
  const view=(p,n)=>new Float64Array(w.memory.buffer,p,n);
  const data=view(plan,1119),input=view(signals,37),output=view(out,11);
  const frame=()=>w.mleko_carbon_visual_frame(plan,1119,signals,37,out,11);
  data.fill(0);
  data[0]=data[1096]=data[1097]=data[1098]=1;
  data[1117]=37;
  data[1118]=.5;
  input.fill(.8);
  assert.equal(frame(),11);
  assert.equal(output[10],.4);
  output.fill(42);
  for(const [k,v] of [[0,0],[1096,0],[1117,.5],[1117,38],[1117,NaN],[1117,-3],[1117,Infinity],
      [1118,1.1],[1118,-.2],[1118,NaN],[1118,Infinity]]){
    const old=data[k];
    data[k]=v;
    assert.equal(frame(),0);
    data[k]=old;
  }
  for(const value of [Infinity,NaN,-Infinity]){
    input[36]=value;
    assert.equal(frame(),0);
  }
  assert(output.every(n=>n===42));
});
