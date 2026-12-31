import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read = name => readFileSync(new URL('../'+name,import.meta.url));
const binary = read('dist/mleko.wasm');
const rest = `rest(song, cycle: 4beat, step: 0.5beat, history: 3, threshold: 0.72) {
  listen(band: all)
  anticipate(over: 1beat, tension: 0.8)
  gap(hold: 0.75beat, depth: 0.9)
  answer(length: 0.5beat, gain: 0.7, release: 1beat)
}`;
const grid = 'styles { grid(beats: 4, bars: 4, origin: 0.1s, tempo: 128bpm) }';
const score = body => `score "Rest" { source song : Track = local() ${body} }`;
const insert = (name,block) => read(name+'.mleko').toString().replace(/}\s*$/,block+'\n}');

async function native() {
  const {instance} = await WebAssembly.instantiate(binary);
  const w = instance.exports;
  w.__wasm_call_ctors?.();
  const allocate = (T,count) => {
    const ptr = w.blood_alloc(T.BYTES_PER_ELEMENT*count,16) >>> 0;
    assert(ptr);
    return {ptr,get view() {return new T(w.memory.buffer,ptr,count);}};
  };
  const source = allocate(Uint8Array,16384), plan = allocate(Float64Array,2050);
  const message = allocate(Uint8Array,512), output = allocate(Float64Array,3);
  function compile(text,n=2050) {
    const bytes = new TextEncoder().encode(text);
    source.view.set(bytes);
    const code = w.mleko_compile(source.ptr,bytes.length,plan.ptr,n,message.ptr,512);
    return code ? new TextDecoder().decode(message.view.subarray(0,message.view.indexOf(0))) : '';
  }
  const pose = (args,n=3) => w.mleko_rest_pose(...args,output.ptr,n);
  return {compile,plan,output,pose};
}

test('Rest supports one Track, explicit grids or an existing complete stage', async () => {
  const {compile,plan}=await native();
  for (const [i,band] of ['all','kick','snare','accent'].entries()) {
    assert.equal(compile(score(rest.replace('band: all','band: '+band))), '');
    assert.deepEqual([...plan.view.slice(0,4)],[3,1,4,67]);
    assert.deepEqual([...plan.view.slice(2037)],[1,4,0.5,3,0.72,i,1,0.8,0.75,0.9,0.5,0.7,1]);
  }
  assert.equal(compile(score(grid+' '+rest)),'');
  assert.deepEqual([...plan.view.slice(1324,1328)],[4,4,0.1,128]);
  assert.equal(compile(score(rest+' '+grid)),'');
  assert.equal(compile(insert('Lacquer',rest)), '');
  assert.equal(plan.view[2037],1);
  assert.equal(compile(score(rest.replace('4beat','16beat').replace('0.5beat','1beat')
    .replace('history: 3','history: 8').replace('0.72','1'))),'');
  assert.equal(compile(score(rest.replace('4beat','1beat').replace('0.5beat','0.25beat')
    .replace('history: 3','history: 2').replace('0.72','0.5'))),'');
});

test('Rest rejects invalid declarations, timing units and short buffers atomically', async () => {
  const {compile,plan} = await native();
  assert.equal(compile(score(rest)), '');
  const prior = plan.view.slice();
  assert.match(compile(score(rest),2049),/too small/);
  assert.match(compile(score(rest+' '+rest)),/Duplicate rest/);
  assert.match(compile(insert('Taffeta',rest)),/complete Stage/);
  assert.match(compile(score('let s : Surface = grooves(ink: ice, ground: midnight) '+rest)),/handlers/);
  assert.match(compile(insert('Lacquer',rest.replace('song','ring'))),/Expected Track/);
  assert(compile(score(grid)));
  for(const [from,to] of [
    ['song','absent'],['4beat','4bar'],['4beat','1.5beat'],['4beat','0beat'],['4beat','17beat'],
    ['0.5beat','0.75beat'],['0.5beat','0.5s'],['history: 3','history: 3beat'],
    ['history: 3','history: 1'],['history: 3','history: 9'],['history: 3','history: 3.5'],
    ['0.72','0.499'],['0.72','1.01'],['all','hat'],['listen(band: all)',''],
    ['over: 1beat','over: 0beat'],['over: 1beat','over: 0.75s'],['0.8','1.1'],
    ['hold: 0.75beat','hold: 9beat'],['0.9','0.9beat'],['length: 0.5beat','length: 3beat'],
    ['gain: 0.7','gain: -1'],['gain: 0.7','gain: 1.01'],['release: 1beat','release: 1ms']
  ]) assert(compile(score(rest.replace(from,to))),to);
  assert.deepEqual(plan.view,prior);
});

test('Rest envelopes are continuous at cue boundaries and never pulse without an answer',async () => {
  const {pose,output}=await native();
  const sample = (delta,answerAge) => {
    assert.equal(pose([delta,answerAge,1,0.8,0.75,0.9,1]),3);
    assert(output.view.every(v=>v>=0 && v<=1));
    return output.view.slice();
  };
  for (const age of [d=>-1,d=>d-0.1]) {
    for (const d of [-1,-0.25,0,0.1,0.3,0.375,0.75,1.1,1.125]) {
      const a=sample(d-1e-7,age(d-1e-7)), b=sample(d+1e-7,age(d+1e-7));
      assert(a.every((v,i)=>Math.abs(v-b[i])<2e-6));
    }
  }
  for(let i=-1000;i<=2000;i++) assert.equal(sample(i/1000,-1)[2],0);
  assert.deepEqual([...sample(0,-1)],[0.8,0.9,0]);
  assert.deepEqual([...sample(0.5,0.2)],[0,0,1]);
  assert.deepEqual([...sample(1.5,1.2)],[0,0,0]);
  output.view.fill(42);
  const ok=[0,-1,1,1,1,1,1];
  assert.equal(pose(ok,2),0);
  for(let i=0;i<ok.length;i++) for (const value of [NaN,Infinity,-Infinity])
    assert.equal(pose(ok.with(i,value)),0);
  for(let i=2;i<ok.length;i++) for(const value of [-0.01,9])
    assert.equal(pose(ok.with(i,value)),0);
  assert(output.view.every(x=>x===42));
});

test('the Rest adapter keeps checked drafts isolated and clears Rest on changing stage',async () => {
  const engine=await makeEngine(binary,JSON.parse(read('assets/track.json')));
  const live=engine.compile(score(grid+' '+rest));
  assert(live.ok,live.message);
  assert.equal(live.kind,'stage');
  assert.deepEqual(live.grid,{beats:4,bars:4,origin:0.1,tempo:128});
  assert.equal(engine.styleTimeline().secondsAt(3),0.1+3*60/128);
  assert(Object.isFrozen(live.rest));
  assert.deepEqual(live.rest,{
    cycle:4,step:0.5,history:3,threshold:0.72,band:'all',
    over:1,tension:0.8,hold:0.75,depth:0.9,length:0.5,gain:0.7,release:1
  });
  assert.deepEqual(engine.restPose(0),{anticipation:0.8,gap:0.9,ripple:0});
  const imported=engine.check(`score "Combined" { import stage from "./Lacquer.mleko"
    ${rest.replace('band: all','band: accent').replace('depth: 0.9','depth: 0.2')} }`,
    {filename:'Combined.mleko',files:{'Lacquer.mleko':read('Lacquer.mleko').toString()}});
  assert(imported.ok,imported.message);
  assert.deepEqual(imported.rest,{...live.rest,band:'accent',depth:0.2});
  assert.equal(engine.restPose(0,-1,imported).gap,0.2);
  assert.equal(engine.restPose(0).gap,0.9);
  const bad=engine.check(score(rest.replace('0.5beat','0.4beat')));
  assert(!bad.ok && bad.line && bad.message);
  assert.equal(engine.current,live);
  const stage=engine.compile(read('Lacquer.mleko').toString());
  assert(stage.ok,stage.message);
  assert.equal(stage.rest,undefined);
  assert.equal(engine.restPose(0),null);
});

test('imported Rest retains a pinned grid unless the composition declares its own clock',async () => {
  const engine=await makeEngine(binary,JSON.parse(read('assets/track.json')));
  const project={filename:'Linked.mleko',files:{'Rest.mleko':score(grid+' '+rest)}};
  const linked=body=>engine.check('score "Linked" { import stage from "./Rest.mleko" '+body+' }',project);
  const inherited=linked('# styles { is just a comment\n');
  assert(inherited.ok,inherited.message);
  assert.equal(inherited.rest.history,3);
  assert.deepEqual(inherited.grid,{beats:4,bars:4,origin:0.1,tempo:128});
  const custom=linked('styles { grid(beats: 3, bars: 2, origin: 0s, tempo: 96bpm) }');
  assert(custom.ok,custom.message);
  assert.deepEqual(custom.grid,{beats:3,bars:2,origin:0,tempo:96});
});
