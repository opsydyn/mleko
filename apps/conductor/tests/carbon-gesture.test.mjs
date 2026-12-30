import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const port=read('Port.mleko').toString(),plain=read('Carbon.mleko').toString();
const add=(text,shell=port)=>shell.replace(/\bcarbon\([^)]*\)\s*\{/,match=>match+'\n'+text+'\n');
function checked(text){
  const plan=core.check(text);
  assert(plan.ok,plan.message);
  return plan;
}
const row=({target,beat,value,curve})=>'gesture('+target+', '+beat+'beat, '+value+', '+curve+')';
const targets=(a,b)=>['mix.position','mix.volume',
  ...[a,b].flatMap(d=>['vocals','drums','sub','harmony'].map(r=>d+'.'+r)),
  'silk.fold','silk.width','silk.opacity','ring.bend','ring.twist',
  'ring.ripple','ring.opacity','ring.morph','ring.scatter','ring.abstract','backdrop.q13'];

test('Trace accepts all 21 continuous destinations and preserves the written order of interleaved lanes',()=>{
  const shell=port.replaceAll('dawn','ring').replaceAll('dusk','silk');
  const names=targets('ring','silk');
  const records=[...names].reverse().map((target,i)=>({target,beat:3.25,value:i/32,curve:'hold'}));
  const compiled=checked(add(records.map(row).join('\n'),shell));
  assert.deepEqual(core.gestureTargets(compiled),names);
  assert.deepEqual(core.gestureTargets(checked(plain)),targets('dawn','dusk'));
  assert(Object.isFrozen(core.gestureTargets(compiled)));
  assert(Object.isFrozen(compiled.gestures)&&compiled.gestures.every(Object.isFrozen));
  assert.deepEqual(compiled.gestures,records);
  assert.deepEqual(core.gestureFrame(compiled,3.2499999),{});
  const result=Object.fromEntries(records.map(r=>[r.target,r.value]));
  assert.deepEqual(core.gestureFrame(compiled,3.25),result);
  assert.deepEqual(core.gestureFrame(compiled,65536),result);
  assert.deepEqual(core.gestureFrame(compiled,-1),{});
  assert.equal(compiled.controls.length,35);
  assert.equal(compiled.projections.length,9);
  assert.equal(core.control(compiled,0,.4).target,'mix.position');
});

test('Trace evaluates outgoing linear, smooth and hold segments and relinquishes released lanes exactly on the beat',()=>{
  const p=checked(add(`
    gesture(mix.position, 6beat, 1, release)
    gesture(silk.fold, 10beat, 0.75, hold)
    gesture(mix.position, 1beat, 0.25, linear)
    gesture(mix.position, 4beat, 0, smooth)
    gesture(mix.position, 3beat, 0.75, hold)
    gesture(silk.fold, 3beat, 0.375, hold)
    gesture(mix.position, 9.125beat, 1, linear)
    gesture(silk.fold, 17beat, 0, release)
    gesture(mix.volume, 65535beat, 0, hold)
  `,plain));
  const sample=beat=>core.gestureFrame(p,beat);
  assert.deepEqual(sample(.999999),{});
  assert.deepEqual(sample(1),{'mix.position':.25});
  assert.deepEqual(sample(2),{'mix.position':.5});
  assert.deepEqual(sample(3.99999),{'mix.position':.75,'silk.fold':.375});
  assert.deepEqual(sample(4),{'mix.position':0,'silk.fold':.375});
  assert.deepEqual(sample(4.5),{'mix.position':.15625,'silk.fold':.375});
  assert.deepEqual(sample(5.5),{'mix.position':.84375,'silk.fold':.375});
  assert.deepEqual(sample(6),{'silk.fold':.375});
  assert.deepEqual(sample(9.12499),{'silk.fold':.375});
  assert.deepEqual(sample(9.125),{'mix.position':1,'silk.fold':.375});
  assert.deepEqual(sample(16.99999),{'mix.position':1,'silk.fold':.75});
  assert.deepEqual(sample(17),{'mix.position':1});
  assert.deepEqual(sample(65535),{'mix.position':1,'mix.volume':0});
  assert.deepEqual(sample(2),{'mix.position':.5});
  for(const beat of [NaN,Infinity,-Infinity,'2',null])assert.throws(()=>sample(beat),RangeError);
  assert.throws(()=>core.gestureFrame({...p},2),/checked Carbon/);
});

test('Trace compiler diagnoses discrete controls, unsupported units, conflicts and missing stem banks atomically',()=>{
  const live=engine.compile(add('gesture(mix.position, 0beat, 1, hold)'));
  assert(live.ok);
  function reject(statement,shell=port){
    const src='\ufeff# 🎛\r\n'+add(statement,shell).replaceAll('\n','\r\n');
    const invalid=engine.compile(src);
    assert.equal(invalid.ok,false,statement);
    assert(invalid.line>1&&invalid.column>0&&invalid.message);
    assert.equal(engine.current,live);
    assert.equal(core.current,live);
    assert.deepEqual(core.gestureFrame(live,0),{'mix.position':1});
    return {src,invalid};
  }
  for(const target of core.controlTargets(live).filter(t=>!targets('dawn','dusk').includes(t))
      .concat(['dawn.bass','mix.gain','dusk.unknown','gesture.fader','unknown.vocals','ring.fold']))
    reject('gesture('+target+', 0beat, 1, linear)');
  for(const args of ['0s, 1, linear','16bar, 1, hold','2, 1, linear','2beat, 1beat, smooth',
      '1000000.1beat, 1, hold','-1beat, 1, linear','1beat, -1, linear','2beat, 1.01, linear',
      '2beat, 1, fade','2beat, 1','2beat, 1, linear, hold','at: 2beat, 1, hold'])
    reject('gesture(mix.position, '+args+')');
  const {src,invalid}=reject('gesture(mix.volume, 4beat, 0, hold)\ngesture(mix.volume, 4.0beat, 1, linear)');
  assert.equal(invalid.offset,src.indexOf('4.0beat'));
  assert.match(invalid.message,/one gesture/);
  assert.match(reject('gesture(dawn.sub, 1beat, 1, linear)',plain).invalid.message,/stems/);
  assert.match(reject('gesture(mix.volume, 1beat, 1, linear)',plain.replaceAll('dawn','mix')).invalid.message,/Rename/);
});

test('A multi-page native schedule coexists with the original Port bindings and survives preview switches',()=>{
  const records=Array.from({length:128},(_,i)=>({target:'mix.volume',beat:(127-i)/4,value:i/128,curve:'linear'}));
  const src=add(records.map(row).join('\n'));
  const current=engine.compile(src);
  assert(current.ok,current.message);
  assert.deepEqual(current.gestures,records);
  const extended=checked(add('gesture(silk.opacity, 0beat, 1, linear)',src));
  assert.equal(extended.gestures.length,129);
  assert.equal(core.gestureFrame(extended,0)['silk.opacity'],1);
  const legacy=checked(port);
  assert.equal(legacy.gestures,undefined);
  assert.deepEqual(core.gestureFrame(legacy,1),{});
  const draft=engine.compile(add('gesture(ring.morph, 1beat, 0.5, hold)',plain),{preview:true});
  assert.equal(engine.current,current);
  engine.wasm.memory.grow(1);
  for(let i=0;i<127;i++){
    assert.deepEqual(core.gestureFrame(current,i/4+.125),{'mix.volume':(126.5-i)/128});
    assert.deepEqual(core.gestureFrame(draft,2),{'ring.morph':.5});
    assert.deepEqual(core.control(legacy,18,.2),core.control(current,18,.2));
  }
});

test('Stem gestures are absolute before sidechains and Conductor fades, then restore the live wire even after errors',()=>{
  const levels=Array(8).fill(.7);
  const stemNames=targets('dawn','dusk').slice(2,10);
  const overrides=Object.fromEntries(stemNames.map((name,i)=>[name,i/8]));
  const plan=checked(add(stemNames.map(target=>row({target,value:overrides[target],beat:0,curve:'hold'})).join('\n')));
  let i=0;
  const expected=checked(port.replaceAll('gain: 1',()=> 'gain: '+(i++/8)));
  const values=core.gestureFrame(plan,1);
  assert.deepEqual(values,overrides);
  const decision={from:[0,0,2,1],to:[1,0,3,1],elapsed:.25};
  for(const [paired,change] of [[false,null],[true,null],[true,decision]]){
    const sample=(p,v)=>core.stemFrame(levels,p,1,paired,change,v);
    const base=sample(plan);
    const altered=sample(expected);
    assert.notDeepEqual(base,altered);
    assert.deepEqual(sample(plan,values),altered);
    assert.deepEqual(sample(plan),base);
    assert.throws(()=>sample(plan,{...values,'dusk.harmony':NaN}),RangeError);
    assert.deepEqual(sample(plan),base);
    assert.throws(()=>core.stemFrame(Array(8).fill(2),plan,1,paired,change,values),RangeError);
    assert.deepEqual(sample(plan),base);
    assert.deepEqual(sample(plan,{'ring.morph':0,'mix.volume':0}),base);
  }
  const muted=checked(port.replace('mute: false','mute: true'));
  assert.equal(core.stemFrame(levels,muted,1,false,null,{'dawn.vocals':1}).gains[0],0);
});

test('Relay frames accept absolute gestures without changing schedule ownership, release or the following frame',()=>{
  const src=read('StemRelay.mleko').toString();
  const p=checked(add('gesture(dawn.sub, 0beat, 0.25, hold) gesture(dawn.sub, 4beat, 1, release)',src));
  const levels=Array(8).fill(.5),tape=new Float64Array((p.transition.duration*8+1)*8);
  const schedule=core.relayPlan(p,tape);
  const original=core.relayFrame(p,levels,schedule,0);
  assert.equal(original.gains[2],1);
  const sample=beat=>core.relayFrame(p,levels,schedule,beat,core.gestureFrame(p,beat));
  assert.equal(sample(0).gains[2],.25);
  assert.deepEqual(core.relayFrame(p,levels,schedule,0),original);
  assert.throws(()=>core.relayFrame(p,Array(8).fill(-1),schedule,0,{'dawn.sub':0}),RangeError);
  assert.deepEqual(core.relayFrame(p,levels,schedule,0),original);
  assert.deepEqual(sample(4),core.relayFrame(p,levels,schedule,4));
});

test('Gesture evaluation validates the native wire and never partially writes on invalid records',()=>{
  const w=engine.wasm;
  const ptr=w.blood_alloc(1323*8,16),out=w.blood_alloc(21*8,16);
  const record=new Float64Array(w.memory.buffer,ptr,1323),values=new Float64Array(w.memory.buffer,out,21);
  const run=(beat=1,len=1323,capacity=21)=>w.mleko_carbon_gesture_frame(ptr,len,beat,out,capacity);
  record.fill(0);
  record[0]=1;
  record.set([2,0,0,0,0,1,0,2,1,3,0],1312);
  assert.equal(run(),21);
  assert.deepEqual([...values],[.5,...Array(20).fill(-1)]);
  values.fill(77);
  for(const [k,v] of [[0,0],[1312,0],[1312,129],[1312,1.5],[1312,3],[1313,1],[1313,NaN],
      [1318,21],[1318,2],[1319,0],[1319,Infinity],[1319,65536],[1320,-1],[1320,1.01],
      [1320,NaN],[1321,4],[1321,1.1],[1322,1],[1322,2],[1322,NaN]]){
    const old=record[k];
    record[k]=v;
    assert.equal(run(),0,'slot '+k+' = '+v);
    record[k]=old;
  }
  for(const x of [NaN,Infinity,-Infinity])assert.equal(run(x),0);
  assert.equal(run(1,1322),0);
  assert.equal(run(1,1323,20),0);
  assert(values.every(x=>x===77));
});

test('A complete 21-lane schedule agrees with an independent reference at 10,000 nonmonotone playheads',()=>{
  const names=targets('dawn','dusk');
  const records=Array.from({length:128},(_,i)=>({
    target:names[i%21],beat:Math.floor(i/21)*8+.25+(i%21)/4,
    value:i/128,curve:['hold','smooth','release','linear'][i%4]
  })).reverse();
  const plan=checked(add(records.map(row).join('\n')));
  const lanes=names.map(name=>records.filter(r=>r.target===name));
  let error=0;
  for(let n=0;n<10000;n++){
    const beat=((n*71237)%10000)/140-4;
    const values=core.gestureFrame(plan,beat);
    for(const lane of lanes){
      const target=lane[0].target,index=lane.findIndex(p=>p.beat<=beat);
      if(index<0||lane[index].curve==='release'){
        assert(!(target in values));
        continue;
      }
      const a=lane[index],b=lane[index-1];
      let expected=a.value;
      if(b&&a.curve!=='hold'){
        const x=(beat-a.beat)/(b.beat-a.beat);
        const t=a.curve==='smooth'?x*x*(3-2*x):x;
        expected=a.value*(1-t)+b.value*t;
      }
      error=Math.max(error,Math.abs(expected-values[target]));
    }
  }
  assert(error<1e-14);
});

test('Trace preserves adjacent binary64 beats and values, including expanded subnormals and UTF-8 comments',()=>{
  const tiny='0.'+'0'.repeat(323)+'5';
  const records=[
    ['1.0000000000000002','0.12345678901234567'],
    ['1','0.12345678901234566'],
    ['0','0'],
    [tiny,tiny],
    ['999999.9999999999','0.9999999999999999'],
    ['1000000.000','1.0000000000000000']
  ];
  const score='\ufeff# ✨ Échos\r\n'+add(records.map(([beat,value])=>
    'gesture(mix.position, '+beat+'beat, '+value+', smooth)').join('\n'));
  const p=checked(score);
  for(const [i,[beat,value]] of records.entries()){
    assert.equal(p.gestures[i].beat,Number(beat));
    assert.equal(p.gestures[i].value,Number(value));
    assert.equal(core.gestureFrame(p,Number(beat))['mix.position'],Number(value));
  }
  assert.equal(p.gestures[3].value,Number.MIN_VALUE);
  for(const row of ['1beat, 1.00000000000000000001','1000000.0000000000001beat, 0',
      '0beat, 0.'+'0'.repeat(335),'0beat, 0.'+'0'.repeat(323)+'1','1e-10beat, 0','0beat, .5']){
    const bad=core.check(add('gesture(mix.volume, '+row+', linear)'));
    assert.equal(bad.ok,false,row);
  }
  const duplicate=add('gesture(mix.position, 1.0000000000000000001beat, 1, linear)',score);
  const invalid=core.check(duplicate);
  assert(!invalid.ok);
  assert.equal(invalid.offset,duplicate.indexOf('1beat, 0.12345678901234566'));
  assert.match(invalid.message,/one gesture/);
});

test('Trace seeks a 100,000-key performance across page boundaries, preserving OSC and the live plan',()=>{
  const count=100000;
  // Reverse order and interleave two lanes. Exact binary fractions let us
  // check every sampled evaluation without tolerance or time-based assertions.
  const source=Array.from({length:count},(_,i)=>{
    const beat=49999-(i>>1), value=(beat%256)/256;
    return row({target:i%2?'ring.bend':'mix.volume',beat:beat+70000,
      value:i%2?1-value:value,curve:i%2?'hold':'linear'});
  }).join('\n');
  const code=add(source);
  const live=engine.compile(code);
  assert(live.ok,live.message);
  assert.equal(live.gestures.length,count);
  assert.equal(live.gestures.at(-1).beat,70000);
  assert.equal(live.gestures[0].beat,119999);
  assert(Object.isFrozen(live.gestures)&&live.gestures.every(Object.isFrozen));
  const osc=live.controls.findIndex(c=>c.kind==='osc');
  assert(osc>=0);
  assert.equal(core.control(live,osc,.7).target,live.controls[osc].target);
  assert.deepEqual(live.controls,checked(port).controls);
  const preview=engine.compile(add('gesture(mix.volume, 0beat, 0.875, hold)',plain),{preview:true});
  assert.equal(engine.current,live);
  engine.wasm.memory.grow(1);
  const memory=engine.wasm.memory.buffer.byteLength;
  for(let n=0;n<50000;n++){
    const t=(n*7919)%50000;
    const a=(t%256)/256,b=t===49999?a:((t+1)%256)/256;
    if(n%31===0)assert.deepEqual(core.gestureFrame(preview,70000+t),{'mix.volume':.875});
    const frame=core.gestureFrame(live,70000+t+.5);
    assert.equal(frame['mix.volume'],(a+b)/2);
    assert.equal(frame['ring.bend'],1-a);
  }
  assert.deepEqual(core.gestureFrame(live,69999.999999),{});
  assert.equal(engine.wasm.memory.buffer.byteLength,memory);
  const badCode=code.replace(source,()=>source+'\n  gesture(mix.volume, 119999.0beat, 1, release)');
  const error=engine.compile(badCode);
  assert(!error.ok);
  assert.equal(error.offset,badCode.indexOf('119999.0beat'));
  assert.equal(error.column,23);
  assert.equal(engine.current,live);
  assert.deepEqual(core.gestureFrame(live,70001),{'mix.volume':1/256,'ring.bend':255/256});
  assert.equal(core.control(live,osc,.7).target,live.controls[osc].target);
  // Distinct drafts force new native parses. Reuse the high-water allocation.
  const first=checked(code+' # draft 0');
  const size=engine.wasm.memory.buffer.byteLength;
  for(let i=1;i<=3;i++)assert.equal(checked(code+' # draft '+i).gestures.length,count);
  assert.equal(engine.wasm.memory.buffer.byteLength,size);
  assert.deepEqual(core.gestureFrame(first,70000.5),{'mix.volume':1/512,'ring.bend':1});
});

test('Trace releases and resumes correctly at the first key of a new page',()=>{
  const rows=Array.from({length:258},(_,i)=>row({target:'mix.volume',beat:i,
    value:i===128?1:0,curve:i===128?'release':i===127?'smooth':'linear'}));
  const plan=checked(add(rows.join('\n')));
  for(const beat of [127.25,128,128.75,129,257,130,128,127.25]){
    const value=core.gestureFrame(plan,beat)['mix.volume'];
    assert.equal(value,beat===127.25?.15625:beat>=128&&beat<129?undefined:0);
  }
});

test('Trace limits score bytes, rejects malformed Unicode and retains the current score',()=>{
  const live=engine.current;
  for(const score of ['#\ud800\n'+plain,plain+'#\udc01',plain+'#'.repeat(64*1024*1024)]){
    const failure=core.check(score);
    assert.equal(failure.ok,false);
    assert.match(failure.message,/Unicode|64 MiB/);
  }
  assert.equal(engine.current,live);
});
