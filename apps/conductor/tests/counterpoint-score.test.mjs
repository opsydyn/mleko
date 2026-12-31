import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{kicks:[],events:[]});
const core=engine.carbon;
const example=read('Counterpoint.mleko').toString(),stems=read('Stems.mleko').toString();
const enabled='counterpoint(enabled: true)',disabled='counterpoint(enabled: false)';
const row=(at,fade=0,voice='dawn')=>'scene('+at+'beat, fade: '+fade+'beat, vocals: '+voice+', drums: dusk, bass: dawn, harmony: both)';
const scenes=(...rows)=>example.replace(/^\s*scene\(.*\)$/gm,'').replace(enabled,enabled+'\n'+rows.join('\n'));
const check=code=>{
  const result=core.check(code);
  assert(result.ok,result.message);
  return result;
};
const near=(a,b)=>assert(Math.abs(a-b)<1e-12,a+' != '+b);
const levels=[.75,.8,.2,.6,1,.4,.4,.5];

test('Counterpoint resolves typed deck sources and freezes the entire arrangement independent of declaration order',()=>{
  const p=engine.compile(example);
  assert(p.ok,p.message);
  assert.equal(p.title,'Counterpoint');
  assert.equal(p.transition,undefined);
  assert.deepEqual(p.counterpoint,{enabled:true,scenes:[
    {beat:0,fade:.5,sources:[0,1,0,1]},
    {beat:4,fade:1,sources:[0,2,1,3]},
    {beat:8,fade:.5,sources:[1,0,1,0]},
    {beat:12,fade:1,sources:[3,1,0,2]}
  ]});
  const cp=p.counterpoint;
  for(const item of [cp,cp.scenes,...cp.scenes,...cp.scenes.map(s=>s.sources)])assert(Object.isFrozen(item));
  const legacy=check(stems);
  for(const key of ['master','cycle','decks','keys','routes','reactions','lock','pace','harmony','phrase','timbre','stems'])
    assert.deepEqual(p[key],legacy[key]);
  const reverse=example.replace(enabled,'').replace('    at(0beat',enabled+'\n    at(0beat')
    .replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk')
    .replaceAll('dawn','scene').replaceAll('dusk','counterpoint');
  assert.deepEqual(check(reverse).counterpoint,cp);
  const sample=core.stemFrame(levels,p,4.75),saved=structuredClone(sample);
  for(const code of [stems,read('Carbon.mleko').toString(),stems.replaceAll('dawn','both').replaceAll('dusk','rest')]){
    const old=check(code);
    assert.equal(old.counterpoint,undefined);
    assert.equal(core.stemFrame(levels,old).scene,undefined);
    engine.wasm.memory.grow(1);
    assert.equal(core.current,p);
    assert.deepEqual(core.stemFrame(levels,undefined,4.75),saved);
    assert.deepEqual(sample,saved);
  }
});

test('Incoming fades wrap and seek deterministically. Sources keep equal power, rests go silent and held roles stay fixed',()=>{
  const p=check(example);
  const frame=beat=>core.stemFrame(levels,p,beat);
  const half=Math.SQRT1_2;
  assert.deepEqual(frame(0).scene,{index:0,previous:3,beat:0,progress:0,weights:[0,0,1,half,0,1,0,half]});
  assert.deepEqual(frame(-.125),frame(15.875));
  assert.deepEqual(frame(16),frame(0));
  assert.deepEqual(frame(1e12),frame(0));
  assert.deepEqual(frame(.5).scene.weights,[1,0,1,0,0,1,0,1]);
  assert.deepEqual(frame(5).scene.weights,[1,half,0,0,0,half,1,0]);
  assert.deepEqual(frame(8.5).scene.weights,[0,1,0,1,1,0,1,0]);
  for(let i=0;i<=128;i++){
    const x=i/128,t=x*x*(3-2*x),angle=t*Math.PI/2;
    const {index,previous,progress,weights:w}=frame(4+x).scene;
    assert.equal(index,1);
    assert.equal(previous,0);
    assert.equal(progress,t);
    assert.equal(w[0],1);
    assert.equal(w[4],0);
    near(w[1],Math.sin(angle/2));
    near(w[5],Math.cos(angle/2));
    near(w[2],Math.cos(angle));
    near(w[6],Math.sin(angle));
    assert.equal(w[3],0);
    near(w[7],Math.cos(angle));
    near(frame(x/2).scene.weights[0],Math.sin(angle));
    assert.deepEqual(frame(4+x),frame(x-12));
  }
  const cut=check(scenes(row(0),row(.1,.2,'rest'),row(.3,0,'dusk')));
  assert.equal(core.stemFrame(levels,cut,.1).gains[0],1);
  assert.equal(core.stemFrame(levels,cut,.3).gains[4],1);
  const held=check(scenes(row(0,16,'both')));
  assert.deepEqual(core.stemFrame(levels,held,2).scene.weights,[half,0,1,half,half,1,0,half]);
  const max=check(scenes(...Array.from({length:16},(_,i)=>row(i,1))));
  assert.equal(core.stemFrame(levels,max,15.5).scene.index,15);
});

test('Scene gains multiply solo, mute and trim before sidechains. The lights follow post-duck levels',()=>{
  const code=scenes(row(0,0,'rest'),row(4,1))
    .replace('stem(dawn.vocals, gain: 1','stem(dawn.vocals, gain: 0.5');
  const p=check(code);
  for(const beat of [2,4,4.5,5]){
    const {gains,lights,scene}=core.stemFrame(levels,p,beat);
    const voice=.5*scene.weights[0];
    near(gains[0],voice);
    near(gains[3],Math.SQRT1_2);
    near(gains[7],Math.SQRT1_2*(1-.35*levels[0]*voice));
    for(let i=0;i<8;i++)near(lights[i],levels[i]*gains[i]*p.stems[i].depth);
  }
  const mute=check(code.replace('mute: false','mute: true'));
  assert.equal(core.stemFrame(levels,mute,6).gains[7],Math.SQRT1_2);
  const solo=check(code.replace('solo: false','solo: true'));
  assert.deepEqual(core.stemFrame(levels,solo,6).gains.slice(0,4),[.5,0,0,0]);
  assert.equal(core.stemFrame(levels,solo,6).gains[5],1);
});

test('Counterpoint uses unity-centred balance, retains sends, ducking and visual reactions, and passes through a solo deck',()=>{
  const p=check(example);
  const a={beat:4,playing:true},b={playing:true,section:'breakdown'};
  const both=core.frame({a,b},p);
  assert.deepEqual([both.mix,both.autoMix,both.gainA,both.gainB],[.5,.5,.92,.92]);
  assert(both.reaction>0&&both.flash>0);
  for(let i=0;i<=128;i++){
    const mix=i/128,x=core.frame({a,b,mix},p),r=mix*Math.PI/2;
    assert.equal(x.autoMix,.5);
    near(x.gainA,.92*Math.min(1,Math.SQRT2*Math.cos(r)));
    near(x.gainB,.92*Math.min(1,Math.SQRT2*Math.sin(r)));
  }
  const fx=core.frame({a:{...a,energy:1,bass:.5},b:{...b,hit:1}},p);
  near(fx.duckB,.42*.5);
  near(fx.gainB,.92*(1-fx.duckB));
  near(fx.wetA,.92*.4);
  for(const [input,gainA,gainB] of [[{a},.92,0],[{b},0,.92]]){
    const frame=core.frame(input,p);
    assert.deepEqual([frame.gainA,frame.gainB],[gainA,gainB]);
  }
  const plain=check(stems),off=check(example.replace(enabled,disabled));
  const original=core.stemFrame(levels,plain);
  assert.deepEqual(core.stemFrame(levels,off),original);
  assert.deepEqual(core.stemFrame(levels,p,4,false),original);
  assert.deepEqual(core.frame({a,b},off),core.frame({a,b},plain));
  const withHandoff=check(stems.replace('    lock(',disabled+' '+row(0)+' lock('));
  const h={leader:1,mix:.75,tension:.3,resolve:.7};
  assert.deepEqual(core.frame({a,b,handoff:h},withHandoff),core.frame({a,b,handoff:h},plain));
  const inactive=check(stems.replace('    lock(',enabled+' '+row(0)+' lock(')
    .replace('native_key\n      enabled: true','native_key\n      enabled: false'));
  assert.equal(core.frame({a,b},inactive).autoMix,.5);
});

test('Bad scenes and invalid host arguments leave the last valid performance intact',()=>{
  const live=engine.compile(example),saved=core.stemFrame(levels);
  const invalid=[
    example.replace(enabled,''),example.replace(enabled,enabled+' '+enabled),scenes(),scenes(row(1)),
    scenes(row(0),row(0)),scenes(row(0),row(12),row(11)),scenes(row(0),row(16)),
    scenes(row(0,4.01),row(4)),scenes(row(0),row(12,4.1)),scenes(row(0,-1)),
    scenes(...Array.from({length:17},(_,i)=>row(i/2))),
    example.replaceAll('dawn','both'),example.replaceAll('dusk','rest'),
    example.replace(/stem\(dusk\.bass.*\)/,''),example.replace(/stem\(dawn\.drums.*\)/,'').replace(enabled,disabled),
    stems.replace('    lock(',enabled+' '+row(0)+' lock('),
    ...[['enabled: true','enabled: 1'],['enabled: true',''],['enabled','active']].map(([a,b])=>example.replace(enabled,enabled.replace(a,b))),
    ...[['0beat','0s'],['fade: 0beat','fade: 1'],['fade: 0beat, ',''],['vocals: dawn','vocals: missing'],
      ['vocals: dawn, ',''],['drums: dusk, ',''],['bass: dawn, ',''],[', harmony: both',''],
      ['bass: dawn','bass: dawn.bass'],['drums','vocals'],['harmony: both','harmony: 2']]
      .map(([a,b])=>scenes(row(0).replace(a,b)))
  ];
  for(const code of invalid){
    const bad=engine.compile(code);
    assert(!bad.ok&&bad.message&&bad.line>0&&bad.column>0,code);
    assert.equal(core.current,live);
    assert.equal(engine.current,live);
    assert.deepEqual(core.stemFrame(levels),saved);
  }
  const unicode='\ufeff# 🎧\n'+scenes(row(0,2),row(1));
  assert.equal(core.check(unicode).offset,unicode.indexOf('fade: 2')+6);
  for(const beat of [Infinity,-Infinity,NaN,1e12+1,'2',null])
    assert.throws(()=>core.stemFrame(levels,live,beat),RangeError);
  for(const paired of [0,1,null,'false'])
    assert.throws(()=>core.stemFrame(levels,live,0,paired),RangeError);
  assert.deepEqual(core.stemFrame(levels),saved);
});

test('WASM checks record length and numeric bounds before writing any scene or gain',()=>{
  const w=engine.wasm;
  const input=w.blood_alloc(16384,16),plan=w.blood_alloc(1033*8,16),text=w.blood_alloc(512,16);
  const signals=w.blood_alloc(64,16),output=w.blood_alloc(28*8,16);
  const wire=()=>new Float64Array(w.memory.buffer,plan,1033);
  const out=()=>new Float64Array(w.memory.buffer,output,28);
  const compile=(source,n)=>{
    const bytes=new TextEncoder().encode(source);
    new Uint8Array(w.memory.buffer,input,16384).set(bytes);
    return w.mleko_carbon_compile(input,bytes.length,plan,n,text,512);
  };
  new Float64Array(w.memory.buffer,signals,8).set(levels);
  const arrange=(n=961,beat=2,paired=1,len=28)=>w.mleko_carbon_arrange(plan,n,signals,8,beat,paired,output,len);
  wire().fill(-9);
  assert(compile(example,960)>0);
  assert(wire().every(v=>v===-9));
  assert.equal(compile(example,961),0);
  assert.equal(wire()[961],-9);
  assert.equal(arrange(),28);
  out().fill(-7);
  for(const [k,bad] of [[934,2],[935,NaN],[936,0],[936,17],[936,1.5],[937,1],[938,5],[939,4],
      [940,-1],[941,.5],[942,NaN],[943,0],[944,-1],[959,Infinity],[960,4],[870,0],[859,1],[2,0]]){
    const good=wire()[k];
    wire()[k]=bad;
    assert.equal(arrange(),0);
    wire()[k]=good;
  }
  for(const args of [[935],[936],[960],[961,NaN],[961,0,2],[961,0,1,27]])assert.equal(arrange(...args),0);
  assert(out().every(v=>v===-7));
  assert.equal(arrange(961,2,0,16),16);
  assert.equal(compile(stems,1033),0);
  assert.equal(wire()[934],0);
  assert.equal(arrange(934),16);
  assert.equal(compile(stems,934),0);
  assert.equal(w.mleko_carbon_stem_frame(plan,934,signals,8,output,16),16);
});
