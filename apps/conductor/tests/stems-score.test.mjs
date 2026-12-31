import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const score=name=>read(name+'.mleko').toString();
const engine=await makeEngine(read('dist/mleko.wasm'),{kicks:[],events:[]});
const core=engine.carbon;
const levels=[.5,.25,.75,.1,.9,.5,0,1];
const vocal='stem(dawn.vocals, gain: 0.5, motion: veil, depth: 0.6, mute: false, solo: false)';
const drum='stem(dusk.drums, gain: 0.8, motion: sparks, depth: 0.9, mute: false, solo: false)';
const route='sidechain(dusk.drums, by: dawn.vocals, depth: 0.5)';
const reverse='sidechain(dawn.vocals, by: dusk.drums, depth: 1)';
const extend=(rows,base=score('Lock'))=>base.replace('cycle: 16beat) {','$&\n    '+rows.join('\n    '));
const check=source=>{
  const result=core.check(source);
  assert(result.ok,result.message);
  return result;
};

test('Stems overlays the Timbre score with eight immutable rows, leaving the deck clock and mix untouched',()=>{
  const live=engine.compile(score('Stems'));
  assert(live.ok,live.message);
  assert(Object.isFrozen(live.stems));
  assert.equal(live.stems.length,8);
  assert.throws(()=>live.stems[0].mute=true,TypeError);
  for(const [i,row] of live.stems.entries()){
    assert.deepEqual(row,{
      deck:i<4?0:1,role:['vocals','drums','bass','harmony'][i%4],declared:true,gain:1,
      motion:['veil','sparks','rings','threads'][i%4],depth:[.85,.9,.8,.7][i%4],
      mute:false,solo:false,by:i===3?4:i===7?0:-1,duck:i%4===3?.35:0,
    });
  }
  const base=check(score('Timbre'));
  assert.deepEqual({...live,stems:undefined},base);
  const state={a:{beat:1},b:{beat:22},handoff:{leader:1,mix:.7,tension:.6,resolve:.4}};
  assert.deepEqual(core.frame(state,live),core.frame(state,base));
  const values=core.stemFrame(levels);
  assert.deepEqual(values.gains,[1,1,1,1-.9*.35,1,1,1,1-.5*.35]);
  const saved=structuredClone(values);
  for(const id of ['Carbon','Lock','Phrase','Harmony','Handoff','Timbre']){
    const old=check(score(id));
    assert.equal(old.stems,undefined);
    assert.deepEqual(core.stemFrame(levels,old),{gains:Array(8).fill(1),lights:Array(8).fill(0)});
    engine.wasm.memory.grow(1);
    assert.deepEqual(core.stemFrame(levels),saved);
    assert.deepEqual(values,saved);
    assert.equal(core.current,live);
  }
});

test('Partial scores pass undeclared stems at unity. Solo and mute are applied separately on each deck',()=>{
  const quiet=drum.replace('sparks','none');
  const solo=vocal.replace('solo: false','solo: true');
  const plan=check(extend([route,quiet,solo]).replace('enabled: true','enabled: false'));
  assert.equal(plan.lock.enabled,false);
  assert.equal(plan.harmony,undefined);
  assert.deepEqual(plan.stems[1],{deck:0,role:'drums',declared:false,gain:1,motion:'none',depth:0,
    mute:false,solo:false,by:-1,duck:0});
  const frame=core.stemFrame(levels,plan);
  assert.deepEqual(frame.gains,[.5,0,0,0,1,.8*(1-.5*.5*.5),1,1]);
  assert.deepEqual(frame.lights,[.15,0,0,0,0,0,0,0]);
  const muted=check(extend([solo.replace('mute: false','mute: true'),quiet,route]));
  assert.deepEqual(core.stemFrame(levels,muted),{gains:[0,0,0,0,1,.8,1,1],lights:Array(8).fill(0)});
  const both=check(extend([solo,solo.replace('vocals','bass'),drum]));
  assert.deepEqual(core.stemFrame(levels,both).gains,[.5,0,.5,0,1,.8,1,1]);
});

test('Forward references and reciprocal sidechains sample static levels before ducking, independent of source order',()=>{
  const rows=[route,reverse,vocal,drum];
  const a=check(extend(rows));
  const b=check(extend([...rows].reverse()).replaceAll('dusk','sidechain').replaceAll('dawn','stem'));
  assert.deepEqual(a.stems,b.stems);
  for(let n=0;n<=512;n++){
    const x=n/512,y=1-x;
    const signals=new Float64Array([x,0,0,0,0,y,0,0]);
    const frame=core.stemFrame(signals,a);
    assert.deepEqual(frame,core.stemFrame(signals,b));
    const voice=.5*(1-y*.8),percussion=.8*(1-.5*x*.5);
    assert.deepEqual(frame.gains,[voice,1,1,1,1,percussion,1,1]);
    assert.deepEqual(frame.lights,[x*voice*.6,0,0,0,0,y*percussion*.9,0,0]);
  }
  const local=check(extend([route,drum,vocal].map(row=>row.replaceAll('dusk','dawn'))));
  assert.equal(core.stemFrame(levels,local).gains[1],.8*(1-.5*.5*.5));
});

test('Invalid stems, incomplete routes and bad levels preserve the last valid performance',()=>{
  const live=engine.compile(score('Stems')),expected=core.stemFrame(levels);
  const invalid=[extend([vocal],score('Carbon')),
    ...[[vocal,vocal],[route],[route,vocal],[route,drum],[route,vocal,drum,route],
      [vocal,route.replace('dusk.drums','dawn.vocals')],
      [vocal,drum,route.replace('0.5','1beat')],[vocal,drum,route.replace('0.5','2')]]
      .map(rows=>extend(rows)),
    ...[['dawn','missing'],['vocals','air'],['veil','ray'],['gain','level'],
      ['0.5','-0.1'],['0.5','2'],['0.6','1st'],['0.6','1.01'],['false','0'],
      [', mute: false',''],[', solo: false',''],['solo: false','mute: false']]
      .map(([a,b])=>extend([vocal.replace(a,b)]))];
  for(const source of invalid){
    const bad=engine.compile(source);
    assert(!bad.ok&&bad.message&&bad.line>0&&bad.column>0,source);
    assert.equal(engine.current,live);
    assert.equal(core.current,live);
    assert.deepEqual(core.stemFrame(levels),expected);
  }
  for(const v of [null,[],levels.slice(1),[...levels,1],
      ...[-1,1.1,Infinity,NaN,null,'1'].map(x=>[x,...levels.slice(1)])]){
    assert.throws(()=>core.stemFrame(v),RangeError);
  }
  assert.throws(()=>core.stemFrame(levels,{...live}),/checked Carbon score/);
  assert.deepEqual(core.stemFrame(levels),expected);
});
