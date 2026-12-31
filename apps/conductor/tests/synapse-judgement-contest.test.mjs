import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contest,report,auditionWindows} from '../synapse/judgement/contest.mjs';
import {Judgement} from '../synapse/judgement/session.mjs';
import {judgeKernel} from '../synapse/judgement/kernel.mjs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import agents from '../synapse/correction/rules.mjs';
import {stage} from '../synapse/session/timeline.mjs';
import {renderMaster} from '../synapse/mastering/render.mjs';

const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),source=String(read('judgement/Judgement.mleko'));
const compile=await compiler(wasm,...Array(15).fill(true));
const policy=compile(source,5).memory,score=await judgeKernel(wasm);
const rate=24000,frames=2*rate,sections=[{at:0,role:'cue',wet:1}];
const left=Float32Array.from({length:frames},(_,i)=>.25*Math.sin(2*Math.PI*i*500/rate));
const mix={left,right:left.map(x=>x*.3),rate,frames};
const span=[{at:0,duration:1},{at:1,duration:1}];
function entry(name,spread){
  return {name,agent:'Test',plan:{sources:['private-take-id'],segments:[{start:0},{start:rate}]},
    take:{rate,frames,base:{hz:1000,gain:0,threshold:-18,ratio:1,spread},events:[]}};
}
const entries=[entry('Less',78),entry('More',122)];
const pair=ref=>({songs:[mix,ref],profiles:[span,span]});
const options={sections,policy,entries,wasm,score};

test('Judgement identifies a known rendered target without using the label, and keeps only independent audition copies',async()=>{
  for(const winner of entries){
    const renders=await renderMaster([mix,mix],[stage(winner.take,sections)],policy.mastering);
    const result=await contest({...options,pair:pair(renders.song),cursor:rate+1});
    const [top]=result.rows;
    assert.equal(top.name,winner.name);
    assert.equal(top.fit,100);
    assert.equal(result.improved,true);
    assert.equal(result.cues[1].focus,true);
    assert.notEqual(top.clips[1].left.buffer,renders.song.left.buffer);
    assert.deepEqual(top.clips[1].left,renders.song.left.slice(rate));
    assert.deepEqual(top.clips[1].right,renders.song.right.slice(rate));
    const text=JSON.stringify(report(result));
    assert.doesNotMatch(text,/private-take-id|events|left|right|sources/);
    assert.equal(result.matched,2);
    assert.equal(result.fallback,true);
  }
});

test('Judgement does not claim improvement over identical dry audio, or accept partial or over-budget renders',async()=>{
  const args={...options,pair:pair(mix)};
  const result=await contest(args);
  assert.equal(result.improved,false);
  assert.equal(result.dry.fit,100);
  await assert.rejects(contest({...args,entries:Array(6).fill(entries[0])}),/number of proposals/);
  let cancel=false;
  await assert.rejects(contest({...args,progress:text=>{if(text.includes('2 / 2'))cancel=true},cancelled:()=>cancel}),
    {name:'AbortError'});
  assert.ok(cancel);
});

test('Audition storage stays within 48 MiB at 192 kHz with twelve candidates and 2048 windows',()=>{
  const windows=Array.from({length:2048},(_,i)=>({mix:{at:i*12,duration:12},ref:{at:i*10,duration:10}}));
  const cues=auditionWindows(windows,192000,12,(123*12+8)*192000);
  assert.ok(cues.some(c=>c.focus&&c.at>=123*12&&c.at<124*12));
  assert.ok(cues.reduce((sum,c)=>sum+c.frames*8*12,0)<=48*1024**2);
});

test('Judgement requires an explicit, current, bounded approval and respects the shared laboratory allowance',()=>{
  const session=new Judgement(agents,compile,{});
  const cmd={action:'judge',confirm:true,score:source,revision:0,renders:3};
  for(const patch of [{confirm:false},{revision:1},{renders:6},{renders:1},{renders:2.3},
    {score:source.replace('compare permit','compare off')}])
    assert.throws(()=>session.command({...cmd,...patch}));
  assert.equal(session.runs,0);
  session.command(cmd);
  assert.equal(session.runs,1);
  assert.throws(()=>session.command(cmd));
  session.state='Running';
  assert.throws(()=>session.command({...cmd,revision:1}));
  session.state='Ready';
  session.runs=policy.laboratory.runs;
  assert.throws(()=>session.command({...cmd,revision:1}));
  assert.equal(session.revision,1);
});
