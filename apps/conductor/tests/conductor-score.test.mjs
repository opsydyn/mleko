import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon, example=read('Conductor.mleko').toString();
const fixed=read('Counterpoint.mleko').toString();
const valid=code=>{
  const p=core.check(code);
  assert(p.ok,p.message);
  return p;
};
const mode='conduct(every: 2beat, fade: 0.5beat, confidence: 0.65, enabled: true)';
const rule='arrange(flow, priority: 0, vocals: auto, drums: auto, bass: auto, harmony: auto)';
const signal=(section='flow',confidence=.85,levels=[.5,.5,.5,.5],peaks=levels)=>({section,confidence,levels,peaks});
const equal=[signal(),signal()],levels=Array(8).fill(.8);

test('Conductor compiles all four typed policies in canonical order and freezes their sources',()=>{
  const p=valid(example);
  assert.deepEqual(p.conduct,{enabled:true,every:2,fade:.5,confidence:.65,rules:[
    {section:'flow',priority:0,sources:[4,4,4,4]},
    {section:'buildup',priority:.8,sources:[4,5,3,6]},
    {section:'breakdown',priority:.9,sources:[4,3,3,4]},
    {section:'drop',priority:1,sources:[6,5,5,4]}
  ]});
  for(const x of [p.conduct,p.conduct.rules,...p.conduct.rules,...p.conduct.rules.map(r=>r.sources)])
    assert(Object.isFrozen(x));
  const reordered=example.replace(mode,'').replace(rule,'').replace('    lock(',rule+' '+mode+' lock(')
    .replaceAll('dawn','arrange').replaceAll('dusk','conduct');
  assert.deepEqual(valid(reordered).conduct,p.conduct);
  const old=valid(fixed);
  assert.equal(old.conduct,undefined);
  for(const key of ['decks','master','counterpoint','lock','phrase','timbre','harmony','stems'])
    assert.deepEqual(old[key],p[key]);
  assert.deepEqual(core.stemFrame(levels,p,8.25),core.stemFrame(levels,old,8.25));
  assert.throws(()=>core.conduct(old,2,equal),RangeError);
  assert.equal(core.conduct(p,2,equal).section,'flow');
});

test('Confidence gates section competition, with priority, measured strength and master breaking ties',()=>{
  const p=valid(example);
  const a=signal('buildup',.98),b=signal('drop',.65);
  const drop=core.conduct(p,6,[a,b]);
  assert.equal(drop.section,'drop');
  assert.equal(drop.focus,1);
  assert.equal(drop.confidence,.65);
  assert.deepEqual(drop.sources.slice(0,3),[0,1,1]);
  const build=core.conduct(p,6,[a,signal('drop',.64999)]);
  assert.deepEqual([build.section,build.focus,...build.sources.slice(1)],['buildup',0,0,3,1]);
  const low=core.conduct(p,6,[a,signal('breakdown',.77)]);
  assert.deepEqual([low.section,low.focus,...low.sources.slice(1,3)],['breakdown',1,3,3]);
  const fallback=valid(example.replace('flow, priority: 0','flow, priority: 0.95'));
  assert.equal(core.conduct(fallback,6,[a,signal('breakdown',1)]).section,'flow');
  const override=valid(example.replace('drop, priority: 1','drop, priority: 0.7'));
  assert.equal(core.conduct(override,6,[a,b]).section,'buildup');
  assert.equal(core.conduct(p,2,[b,signal('drop',.9)]).focus,1);
  assert.equal(core.conduct(p,2,[b,b]).focus,0);
  const other=valid(example.replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk'));
  assert.equal(core.conduct(other,2,[b,b]).focus,1);
  assert.equal(core.conduct(other,2,[signal('drop',.65,[1,1,1,1]),b]).focus,0);
});

test('Auto chooses complementary combinations, follows changes in peaks and suppresses unavailable parts',()=>{
  const p=valid(example);
  const choose=(a,b,plan=p)=>core.conduct(plan,0,[signal('flow',0,a),signal('flow',0,b)]).sources;
  const a=[.88,.12,.06,.98],b=[.04,.97,.95,.1];
  assert.deepEqual(choose(a,b),[0,1,1,0]);
  assert.deepEqual(choose(b,a),[1,0,0,1]);
  const tied=core.conduct(p,0,equal);
  assert.equal(tied.sources[1],tied.sources[2]);
  assert.notEqual(tied.sources[0],tied.sources[3]);
  assert.deepEqual(choose([0,0,0,0],[0,0,0,0]),[3,3,3,3]);
  const transient=signal('flow',0,[0,.1,0,0],[0,1,0,0]),flat=signal('flow',0,[0,.35,0,0]);
  assert.deepEqual(core.conduct(p,0,[flat,transient]).sources,[3,1,3,3]);
  assert.deepEqual(core.conduct(p,0,[transient,flat]).sources,[3,0,3,3]);
  const muted=valid(example.replace('mute: false','mute: true'));
  assert.equal(choose(a,b,muted)[0],1);
  const solo=valid(example.replace('solo: false','solo: true'));
  assert.deepEqual(choose(a,b,solo),[0,1,1,1]);
  const quiet=valid(example.replace('trim: 0.92','trim: 0'));
  assert.deepEqual(choose(a,b,quiet),[1,1,1,1]);
  const off=valid(example.replace('gain: 1','gain: 0'));
  assert.equal(choose(a,b,off)[0],1);
  engine.wasm.memory.grow(1);
  assert.deepEqual(core.conduct(p,0,equal),tied);
});

test('Deck names, fixed scenes and focus directives remain explicit across seeks and cycle wraps',()=>{
  const p=valid(example.replace(rule,'arrange(flow, priority: 0, vocals: dusk, drums: dawn, bass: both, harmony: rest)'));
  assert.deepEqual(core.conduct(p,8,equal).sources,[1,0,2,3]);
  const q=valid(example.replace(rule,rule.replaceAll('auto','scene')));
  for(const [beat,index] of [[0,0],[4,1],[2,0],[16,0],[-.125,3],[24,2],[1e12,0]]){
    const decision=core.conduct(q,beat,equal);
    assert.equal(decision.index,index);
    assert.deepEqual(decision.sources,q.counterpoint.scenes[index].sources);
  }
});

test('Conductor fades through the shared lights and sidechain bus and bypass restores Counterpoint',()=>{
  const p=valid(example);
  const from=[0,0,2,1],to=[1,0,3,1];
  const at=(elapsed,plan=p,paired=true)=>core.stemFrame(levels,plan,2+elapsed,paired,{from,to,elapsed});
  for(let i=0;i<=64;i++){
    const x=i/64, frame=at(.5*x), {scene,gains,lights}=frame;
    const t=x*x*(3-2*x),theta=t*Math.PI/2;
    assert.equal(scene.progress,t);
    const near=(a,b)=>assert(Math.abs(a-b)<1e-12);
    near(gains[0],Math.cos(theta));
    near(gains[4],Math.sin(theta));
    near(gains[2],Math.SQRT1_2*Math.cos(theta));
    near(gains[7],1-.35*.8*gains[0]);
    near(lights[7],.8*gains[7]*.7);
    assert.equal(gains[1],1);
  }
  assert.equal(at(2).scene.weights[0],0);
  const cut=valid(example.replace(mode,mode.replace('0.5beat','0beat')));
  assert.equal(at(0,cut).gains[4],1);
  assert.equal(at(.25,p,false).scene,undefined);
  const off=valid(example.replace(mode,mode.replace('true','false')));
  assert.deepEqual(at(.25,off),core.stemFrame(levels,p,2.25));
  const bypass=valid(example.replace('counterpoint(enabled: true)','counterpoint(enabled: false)'));
  assert.equal(at(.25,bypass).scene,undefined);
  for(const inactive of [off,bypass])assert.throws(()=>core.conduct(inactive,4,equal),RangeError);
});

test('Malformed declarations and host evidence leave the live Conductor untouched',()=>{
  const p=engine.compile(example),start=core.conduct(p,0,equal);
  const invalid=[example.replace(mode,''),example.replace(rule,''),example.replace(rule,rule+' '+rule),
    example.replace(mode,mode+' '+mode),example.replace(/^ *(counterpoint|scene)\(.*$/gm,''),
    ...['scene','focus','auto','other','rest','both'].map(name=>example.replaceAll('dusk',name)),
    ...[['2beat','0beat'],['2beat','17beat'],['2beat','1.5beat'],['2beat','1s'],['0.5beat','2.01beat'],
        ['0.5beat','-1beat'],['0.5beat','1'],['0.65','1.1'],['true','1'],['every','x']]
      .map(([a,b])=>example.replace(mode,mode.replace(a,b))),
    ...[['flow','other'],['priority: 0','priority: 2'],['auto','unknown'],['auto','dawn.vocals'],
       ['vocals','drums'],[', drums: auto',''],['auto','3']]
      .map(([a,b])=>example.replace(rule,rule.replace(a,b)))];
  for(const code of invalid){
    const bad=engine.compile(code);
    assert(!bad.ok && bad.line>0 && bad.column>0 && bad.message,code);
    assert.equal(engine.current,p);
    assert.deepEqual(core.conduct(p,0,equal),start);
  }
  for(const invalid of [NaN,Infinity,-Infinity,null,'0',1e12+1])
    assert.throws(()=>core.conduct(p,invalid,equal),RangeError);
  for(const invalid of [null,[],[signal()],[signal(),null],[signal('unknown'),signal()],
      [signal('drop',-1),signal()],[signal('drop',NaN),signal()],[signal('drop',1,[]),signal()],
      [signal('drop',1,[0,.5,Infinity,.3]),signal()],[signal('drop',1,[0,.5,1,.3],[0,.1,2,.5]),signal()]])
    assert.throws(()=>core.conduct(p,0,invalid),RangeError);
  const d={from:[0,0,1,1],to:[0,1,2,3],elapsed:.5};
  for(const broken of [{from:[0]},{to:[0,0,3,4]},{to:[1,'0',0,1]},{elapsed:-1},{elapsed:2.01},{elapsed:NaN}])
    assert.throws(()=>core.stemFrame(levels,p,1,true,{...d,...broken}),RangeError);
  assert.deepEqual(core.conduct(p,0,equal),start);
});

test('Conductor WASM rejects malformed records, evidence or decisions without publishing partial output',()=>{
  const w=engine.wasm;
  const alloc=n=>w.blood_alloc(n*8,16);
  const input=alloc(2048),plan=alloc(1063),text=alloc(64),state=alloc(20),decision=alloc(9),result=alloc(28);
  const view=(p,n)=>new Float64Array(w.memory.buffer,p,n);
  const compile=(s,n=1063)=>{
    const bytes=new TextEncoder().encode(s);
    new Uint8Array(w.memory.buffer,input,16384).set(bytes);
    return w.mleko_carbon_compile(input,bytes.length,plan,n,text,81);
  };
  const choose=(len=1062,beat=2,count=20,out=8)=>w.mleko_carbon_conduct(plan,len,beat,state,count,result,out);
  const frame=(len=1062,n=8,beat=2,d=9,out=28)=>
    w.mleko_carbon_conduct_frame(plan,len,state,n,beat,decision,d,result,out);
  view(plan,1063).fill(-1);
  assert(compile(example,1061)>0);
  assert(view(plan,1063).every(v=>v===-1));
  assert.equal(compile(example),0);
  assert.equal(view(plan,1063)[1062],-1);
  const wire=view(plan,1063),data=view(state,20),choice=view(decision,9),output=view(result,28);
  data.fill(.7);
  data[0]=0;data[10]=3;
  choice.set([0,1,2,3,3,2,1,0,.5]);
  assert.equal(choose(),8);
  assert.equal(frame(),28);
  output.fill(-9);
  for(const [k,v] of [[1033,0],[1034,0],[1035,0],[1035,16.1],[1035,1.5],[1036,-.01],[1036,NaN],
       [1036,2.1],[1037,-1],[1037,1.01],[1038,0],[1039,Infinity],[1043,8],[1061,2.5],[1061,NaN],
       [935,0],[936,17],[1,2],[871,Infinity]]){
    const prev=wire[k];
    wire[k]=v;
    assert.equal(choose(),0);
    assert.equal(frame(),0);
    wire[k]=prev;
  }
  for(const [k,v] of [[0,1.2],[10,4],[1,Infinity],[19,-.25],[7,NaN]]){
    const prev=data[k];data[k]=v;
    assert.equal(choose(),0);
    data[k]=prev;
  }
  for(const [k,v] of [[1,4],[7,NaN],[5,.5],[8,-.1],[8,2.1]]){
    const prev=choice[k];choice[k]=v;
    assert.equal(frame(),0);
    choice[k]=prev;
  }
  for(const args of [[1033],[1061],[1062,NaN],[1062,0,19],[1062,0,20,7]])
    assert.equal(choose(...args),0);
  for(const args of [[1061],[1062,7],[1062,8,Infinity],[1062,8,0,8],[1062,8,0,9,27]])
    assert.equal(frame(...args),0);
  assert(output.every(v=>v===-9));
  assert.equal(compile(fixed),0);
  assert.equal(view(plan,1063)[1033],0);
  assert.equal(choose(),0);
  assert.equal(frame(),0);
  assert.equal(w.mleko_carbon_arrange(plan,961,state,8,0,1,result,28),28);
});
