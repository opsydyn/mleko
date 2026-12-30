import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blindKernel} from '../synapse/blindfold/kernel.mjs';
import {matchClips} from '../synapse/blindfold/audio.mjs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {contextKernel} from '../synapse/context/kernel.mjs';
import {refinement,recommend} from '../synapse/context/advice.mjs';
import {probeKernel} from '../synapse/discern/probes.mjs';
import {active,isolation,passages,schema} from '../synapse/discern/isolation.mjs';
import {axes,evidence,passageId,profile} from '../synapse/taste/profile.mjs';
import {tasteKernel} from '../synapse/taste/kernel.mjs';
import {contrast} from '../synapse/taste/analysis.mjs';

const read=file=>readFileSync(new URL('../synapse/'+file,import.meta.url));
const bytes=read('synapse.wasm');
const compile=await compiler(bytes,...Array(19).fill(true));
const policy=compile(String(read('discern/Discern.mleko')),5).memory;
const {taste,blindfold}=policy;
const booth=await blindKernel(bytes),agent=await tasteKernel(bytes),context=await contextKernel(bytes);
const dsp=await probeKernel(bytes),desk=isolation(dsp);
const tag={genre:'trance',section:'breakdown',genreScore:100,sectionScore:100};
const rate=48000,cue={start:0,frames:rate,rate};
function source(freq=100){
  const left=new Float32Array(rate),right=new Float32Array(rate);
  for(let i=0;i<rate;i++){
    const t=(i%(rate/2))/rate,env=Math.exp(-12*t);
    const bass=.45*Math.sin(freq*2*Math.PI*t),air=.2*Math.sin(4400*2*Math.PI*t);
    left[i]=env*(bass+air);right[i]=env*(.7*bass-.5*air);
  }
  return {left,right,rate};
}

async function ballot(axis,preferred=1,pass=0,p=policy,miss=0){
  const mix=source(100+pass*17);
  const {clips,levels}=await desk.prepare(mix,cue,axis,p).match(booth);
  // Swap the A/B order on every trial and include both identities for X.
  const total=p.blindfold.trials,preferences=[0,0];
  if(preferred!==null)preferences[preferred]=total;
  const rounds=Array.from({length:total},(_,i)=>{
    const a=i%2,b=1-a,x=i%4>>1,correct=i>=miss;
    const answer=(x===a)===correct?'a':'b';
    const preference=preferred===null?null:a===preferred?'a':'b';
    return {a,b,x,correct,answer,preference};
  });
  const report={policy:p.blindfold,levels,passage:cue,rounds,total,preferences,
    correct:total-miss,neutral:preferred===null?total:0};
  const change=desk.attribute(clips,cue,p);
  const {entry}=evidence(agent,p.taste,p.blindfold,report,clips,change);
  if(!entry)return;
  return {id:await passageId(mix,cue,axis),...entry,...tag,saved:100,expires:10000};
}
const weigh=(rows,p=policy)=>profile(agent,p.taste,p.blindfold,rows,150,
  r=>active(r,p)&&context.eligible(p.context,r,tag)).weights;

test('A shelf that moves every descriptor earns only an EQ vote after monitor matching',async()=>{
  const pair=desk.prepare(source(),cue,'tone',policy);
  const {clips}=await pair.match(booth);
  assert.deepEqual(contrast(...clips),{tone:1,dynamics:1,width:1});
  const change=desk.attribute(clips,cue,policy);
  assert.deepEqual(axes.map(k=>change[k]),[1,0,0]);
  assert.throws(()=>desk.attribute(clips,cue,policy),/Listening only/);
  const mixed=await matchClips(booth,[source(),dsp.render(source(),'tone',policy.discern)]);
  assert.throws(()=>desk.attribute(mixed.clips,cue,policy),/Full renders/);
});

test('One passage supports three separate tests but repeats cannot substitute for new passages',async()=>{
  const rows=await Promise.all(axes.map(k=>ballot(k)));
  assert.ok(rows.every(row=>schema.check(row)));
  assert.equal(new Set(rows.map(r=>r.id)).size,3);
  assert.deepEqual(weigh([...rows,...rows,...rows]),{tone:0,dynamics:0,width:0});
  const again=await ballot('tone',0,0,{...policy,discern:{...policy.discern,eq:2}});
  assert.equal(rows[0].id,again.id);
  assert.notEqual(again.id,await passageId(source(),cue));
  await assert.rejects(passageId(source(),cue,'mixed'));
  for(const invalid of [{width:1},{tone:-1},{axis:'unknown'},{axis:'dynamics'},
    {amount:0},{amount:7},{listen:0},{fade:100},{genre:'audio'},{sectionScore:-1}])
    assert.equal(schema.check({...rows[0],...invalid}),false);
});

test('Every processor has its own signed preference, agreement, confidence and score gates',async()=>{
  const rows=[];
  for(const key of axes)for(let i=0;i<3;i++)rows.push(await ballot(key,key==='width'?0:1,i));
  const all={tone:10,dynamics:-10,width:-10};
  assert.deepEqual(weigh(rows),all);
  for(const [key,change] of [['tone',{eq:4}],['dynamics',{ratio:2}],['width',{width:10}]]){
    assert.deepEqual(weigh(rows,{...policy,discern:{...policy.discern,...change}}),{...all,[key]:0});
    const opposite=await ballot(key,key==='width'?1:0,3);
    assert.deepEqual(weigh([...rows,opposite]),{...all,[key]:all[key]/2});
    assert.deepEqual(weigh([...rows,opposite],{...policy,taste:{...taste,agreement:80}}),{...all,[key]:0});
  }
  for(const patch of [{listen:1000},{fade:30},{trials:16}])
    assert.deepEqual(weigh(rows,{...policy,blindfold:{...blindfold,...patch}}),{tone:0,dynamics:0,width:0});
  const other=rows.map(row=>row.axis==='width'?{...row,section:'drop'}:row);
  assert.deepEqual(weigh(other),{...all,width:0});
  assert.deepEqual(weigh(rows,{...policy,taste:{...taste,consent:'off'}}),{tone:0,dynamics:0,width:0});
  assert.equal(await ballot('tone',null),undefined);
  assert.equal(await ballot('dynamics',0,0,policy,3),undefined);
  assert.equal(await ballot('width',1,0,{...policy,taste:{...taste,consent:'off'}}),undefined);
});

test('Weak contrasts, unmatched passages, cancellation and changed policies stop attribution',async()=>{
  const mono=source();mono.right=mono.left;
  await assert.rejects(desk.prepare(mono,cue,'width',policy).match(booth),/identical/);
  const tone=Float32Array.from({length:rate},(_,i)=>.2*Math.sin(2*Math.PI*900*i/rate));
  await assert.rejects(desk.prepare({left:tone,right:tone,rate},cue,'tone',policy).match(booth),/too small/);
  const pair=desk.prepare(source(),cue,'width',policy);
  await assert.rejects(pair.match(booth,()=>true),/cancelled/);
  const first=await pair.match(booth);
  assert.throws(()=>desk.attribute(first.clips,{...cue,start:1},policy),/changed/);
  const second=await pair.match(booth);
  assert.throws(()=>desk.attribute(second.clips,cue,{...policy,discern:{width:15}}),/changed/);
  assert.throws(()=>desk.prepare(source(),cue,'tone',{...policy,correction:{eq:2}}),/limits/);
  assert.throws(()=>desk.prepare(source(),{...cue,start:1},'width',policy),/passage/);
});

test('Scoped Session edits only change the control with enough distinct evidence',async()=>{
  const base={hz:3000,gain:2,threshold:-18,ratio:2,spread:110};
  const take={frames:800,base,events:[]},original=structuredClone(take);
  for(const [axis,key] of [['tone','gain'],['dynamics','ratio'],['width','spread']]){
    const rows=await Promise.all(axes.map(k=>ballot(k)));
    rows.push(await ballot(axis,1,1),await ballot(axis,1,2));
    const choice=refinement(take,weigh(rows),policy.discern,[{start:10,end:55}],desk.adjust);
    assert.deepEqual(choice.take.events.map(e=>[e.key,e.frame]),[[key,10],[key,55]]);
    assert.ok(choice.take.events[0].value>base[key]);
    assert.equal(choice.take.events[1].value,base[key]);
    assert.deepEqual(take,original);
  }
});

test('Discern never joins cues across sections or reaches past the analysis horizon',()=>{
  const mix={left:new Float32Array(rate*21),right:new Float32Array(rate*21),rate};
  const spans=[{at:0,duration:9},{at:9,duration:.2},{at:9.2,duration:8.1}];
  assert.deepEqual(passages({songs:[mix],profiles:[spans]}),[
    {start:0,frames:8*rate},{start:8*rate,frames:rate},{start:441600,frames:8*rate}
  ]);
});

test('Preferring dry does not make agents boost bass, cut treble, narrow stereo or recommend the untested opposite',()=>{
  const mix=source(),width=dsp.render(mix,'width',policy.discern);
  const mono={...mix,right:mix.left};
  const weights={tone:-10,dynamics:10,width:-10};
  const take={base:{hz:3200,gain:-1,spread:85,ratio:1},events:[],frames:800};
  const refine=base=>refinement({...take,base},weights,policy.discern,[{start:0,end:800}],desk.adjust);
  assert.equal(refine(take.base),null);
  assert.equal(refine({...take.base,hz:120,gain:2}),null);
  assert.equal(refine({...take.base,spread:100,gain:0}),null);
  const idea=refine({...take.base,gain:2,ratio:2,spread:110});
  assert.deepEqual(idea.take.events.map(e=>e.value),[1.8,1.9,109]);
  const rank=(...clips)=>recommend({rate,cues:[cue],rows:clips.map((clip,index)=>({
    index,fit:80,clips:[clip]
  }))},{...weights,tone:0,dynamics:0},mix,[{start:0,end:rate}],desk.tested);
  assert.equal(rank(mix,mono),null);
  const result=rank(mix,width,mono);
  assert.equal(result.index,0);
  assert.deepEqual(result.rows.map(r=>r.adjustment),[0,0,-10]);
});
