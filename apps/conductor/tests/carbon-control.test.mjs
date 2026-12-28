import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const stage=read('Stage.mleko').toString();
const plain=read('Carbon.mleko').toString();
const withRules=(rules,text=stage)=>text.replace(/\bcarbon\([^)]*\)\s*\{/,match=>match+'\n'+rules+'\n');
const check=(src)=>{
  const p=core.check(src);
  assert(p.ok,p.message);
  return p;
};
const rule=(target,sender)=>'control('+target+', by: '+sender+')';
const visual=['silk.fold','silk.width','silk.opacity','ring.bend','ring.twist',
  'ring.ripple','ring.opacity','ring.morph','ring.scatter','ring.abstract','backdrop.q13'];
const deck=['play','cue','loop','cue1','cue2','cue3','cue4','beatloop','pfl',
  'vocals','drums','sub','harmony','speed','pitch'];
const targets=(a,b)=>['mix.position','mix.volume','mix.play','mix.auto','mix.mute',
  ...[a,b].flatMap(name=>deck.map(d=>name+'.'+d)),...visual];
const trigger=name=>/\.(play|auto|mute|cue[1-4]?|loop|beatloop|pfl)$/.test(name);

test('Port compiles every control target in score order for CC, note and OSC',()=>{
  const shell=plain.replaceAll('dawn','ring').replaceAll('dusk','silk');
  const names=targets('ring','silk');
  assert.equal(names.length,46);
  const old=check(shell);
  assert.equal(old.controls,undefined);
  assert.deepEqual(core.controlTargets(old),names);
  assert(Object.isFrozen(core.controlTargets(old)));
  for(const kind of ['cc','note','osc']){
    const rows=[...names].reverse().map((target,i)=>kind==='osc'?
      {target,kind,path:'/Live_1/Channel-'+i}:{target,kind,channel:i%16+1,number:i});
    const src=withRules(rows.map(r=>rule(r.target,r.kind==='osc'?'osc("'+r.path+'")':
      r.kind+'('+r.channel+','+r.number+')')).join('\n'),shell);
    const p=check(src);
    assert.deepEqual(p.controls,rows);
    assert(Object.isFrozen(p.controls)&&p.controls.every(Object.isFrozen));
    assert.deepEqual(core.controlTargets(p),names);
    for(const [i,row] of rows.entries()){
      for(const value of [-1,0,1/127,63/127,.5,64/127,1,1.2]){
        const target=row.target,button=trigger(target);
        const down=kind==='note'?value>0:value>=.5;
        assert.deepEqual(core.control(p,i,value),{
          target,trigger:button,value:button?Number(down):Math.min(1,Math.max(0,value))
        },kind+' '+target+' at '+value);
      }
    }
  }
});

test('Controller source validation and duplicate diagnosis are atomic with Unicode and CRLF',()=>{
  const live=engine.compile(withRules(rule('mix.play','note(1,36)')));
  assert(live.ok,live.message);
  const prefix='\ufeff# ⏺  Controller\r\n';
  const base=withRules(rule('mix.volume','cc(16,127)')+'\n'+rule('ring.twist','osc("/Mix_1/pan-2")'));
  const testBad=(rules,text=base)=>{
    const source=prefix+withRules(rules,text).replace(/\n/g,'\r\n');
    const invalid=engine.compile(source);
    assert.equal(invalid.ok,false,rules);
    assert(invalid.line>1&&invalid.column>0&&invalid.message);
    assert.equal(engine.current,live);
    assert.equal(core.current,live);
    assert.equal(core.control(live,0,1/127).value,1);
    return {source,invalid};
  };
  for(const sender of ['cc(0,0)','cc(17,0)','note(1,128)','note(1,-1)','note(2.0,12)',
      'cc(1,1.2)','cc(1,2beat)','pc(1,1)','note(1)','cc(1,2,3)','osc(3)','osc()',
      ...['','/','bad','a/b','//bad','/foo/','/a//b','/a*','/b?','/bad.path','/bad#',
      '/space here','/is\\bad','/a[1]','/noté','/'+'a'.repeat(64)].map(p=>'osc("'+p+'")')]){
    testBad(rule('mix.position',sender));
  }
  for(const target of ['unknown.cue','mix.pitch','silk.light','dawn.bass','dusk.unknown',
      'dawn.cue5','dawn.cue0','mix.pfl','gesture.fader','ring.fold','backdrop.q12'])
    testBad(rule(target,'cc(1,1)'));
  for(const sender of ['cc(16,127)','osc("/Mix_1/pan-2")']){
    const {source,invalid}=testBad(rule('dawn.loop',sender));
    assert.match(invalid.message,/already bound/);
    assert.equal(invalid.offset,source.lastIndexOf(sender));
  }
  for(const row of [rule('mix.volume','note(1,0)'),rule('ring.twist','osc("/other")')]){
    assert.match(testBad(row).invalid.message,/one MIDI and one OSC/);
  }
  const ambiguous=plain.replaceAll('dawn','mix');
  assert.equal(check(ambiguous).controls,undefined);
  assert.match(testBad(rule('mix.play','cc(2,0)'),ambiguous).invalid.message,/Rename/);
});

test('A destination accepts MIDI and OSC together with literal, case-sensitive addresses',()=>{
  const path='/'+'a'.repeat(63);
  const source='\ufeff# 🎛\r\n'+withRules([
    rule('mix.play','note(16,127)'),rule('mix.play','osc("/Mix/A")'),
    rule('dusk.pitch','osc("/mix/A")'),rule('dusk.pitch','cc(16,127)'),
    rule('ring.opacity','note(1,0)'),rule('ring.opacity','osc("'+path+'")'),
    rule('ring.bend','cc(1,0)'),rule('ring.bend','osc("/A")')
  ].join(' # 🎧\r\n'));
  const p=check(source);
  assert.deepEqual(p.controls,[
    {target:'mix.play',kind:'note',channel:16,number:127},
    {target:'mix.play',kind:'osc',path:'/Mix/A'},
    {target:'dusk.pitch',kind:'osc',path:'/mix/A'},
    {target:'dusk.pitch',kind:'cc',channel:16,number:127},
    {target:'ring.opacity',kind:'note',channel:1,number:0},
    {target:'ring.opacity',kind:'osc',path},
    {target:'ring.bend',kind:'cc',channel:1,number:0},
    {target:'ring.bend',kind:'osc',path:'/A'}
  ]);
  assert.equal(core.control(p,0,.2).value,1);
  assert.equal(core.control(p,1,.2).value,0);
  assert.equal(core.control(p,6,.2).value,.2);
  assert.equal(core.control(p,7,.2).value,.2);
});

test('The 48 binding ceiling includes MIDI and OSC and shorter drafts clear stale bindings',()=>{
  const names=targets('dawn','dusk');
  const full=names.map((name,i)=>rule(name,'cc(4,'+i+')')).join('\n')+
    '\n'+rule(names[0],'osc("/a")')+'\n'+rule(names[1],'osc("/b")');
  const live=engine.compile(withRules(full));
  assert.equal(live.controls.length,48);
  const test=core.check(withRules(full+'\n'+rule(names[2],'osc("/c")')));
  assert.equal(test.ok,false);
  assert.match(test.message,/at most 48/);
  const small=engine.compile(withRules(rule('dusk.play','note(1,60)'),plain),{preview:true});
  assert.equal(small.controls.length,1);
  assert.equal(small.projections,undefined);
  const old=check(plain);
  const plainStage=check(stage);
  assert.equal(old.controls,undefined);
  assert.equal(plainStage.controls,undefined);
  assert.equal(engine.current,live);
  assert.deepEqual(core.control(live,47,.125),{target:'mix.volume',value:.125,trigger:false});
  assert.deepEqual(core.control(small,0,.3),{target:'dusk.play',value:1,trigger:true});
  assert.deepEqual(core.control(live,0,.3),{target:'mix.position',value:.3,trigger:false});
  for(const i of [1,-1,.3,NaN,Infinity,2**32])assert.throws(()=>core.control(small,i,.4),RangeError);
  for(const x of [NaN,Infinity,-Infinity,'1',null])assert.throws(()=>core.control(live,0,x),RangeError);
  assert.throws(()=>core.control(old,0,1),RangeError);
  assert.throws(()=>core.control({...live},0,1),/checked Carbon/);
});

test('New bindings preserve all previous Carbon, stem and visual record behavior',()=>{
  for(const file of ['Carbon','Lock','Phrase','Harmony','Handoff','Timbre','Stems','Counterpoint',
      'Conductor','StemRelay','Cue','Take','Stage','StageRelay']){
    const code=read(file+'.mleko').toString();
    const active=check(withRules(rule('mix.volume','cc(1,1)'),code)),old=check(code);
    const {controls,...rest}=active;
    assert.deepEqual(rest,old,file);
    assert.equal(controls.length,1);
    for(const beat of [-1,0,4.125,12,16,108]){
      const input={a:{playing:true,beat,energy:.4},b:{playing:true,beat,hit:.72}};
      assert.deepEqual(core.frame(input,active),core.frame(input,old));
      assert.equal(core.pace(beat,active),core.pace(beat,old));
      assert.deepEqual(core.project(active,{'dawn.bass':.82}),core.project(old,{'dawn.bass':.82}));
      if(active.stems){
        const levels=Array(8).fill(.25);
        assert.deepEqual(core.stemFrame(levels,active),core.stemFrame(levels,old));
      }
    }
  }
});

test('Native API rejects corrupt rows and invalid values before overwriting output',()=>{
  const w=engine.wasm;
  const alloc=n=>w.blood_alloc(n*8,16);
  const plan=alloc(1124),out=alloc(3);
  const view=(p,n)=>new Float64Array(w.memory.buffer,p,n);
  const record=view(plan,1124),result=view(out,3);
  const control=(value=1,index=0,length=1124,capacity=3)=>
    w.mleko_carbon_control(plan,length,index,value,out,capacity);
  record.fill(0);
  record[0]=record[1119]=1;
  record.set([7,2,16,127],1120);
  assert.equal(control(.125),3);
  assert.deepEqual([...result],[7,1,1]);
  result.fill(77);
  for(const [i,n] of [[0,0],[1119,0],[1119,1.5],[1119,2],[1119,49],[1120,-1],[1120,46],
    [1120,3.8],[1120,NaN],[1121,0],[1121,4],[1121,Infinity],[1122,0],[1122,17],
    [1122,1.2],[1123,-1],[1123,128],[1123,NaN]]){
    const old=record[i];
    record[i]=n;
    assert.equal(control(),0);
    record[i]=old;
  }
  for(const x of [NaN,-Infinity,Infinity])assert.equal(control(x),0);
  assert.equal(control(0,0,1123),0);
  assert.equal(control(1,0,1124,2),0);
  assert.equal(control(.5,1),0);
  record[1121]=3;
  for(const [a,b] of [[0,12],[2,1],[5,6],[1,66],[NaN,21],[16382,16385]]){
    record[1122]=a;record[1123]=b;
    assert.equal(control(),0);
  }
  assert(result.every(x=>x===77));
});
