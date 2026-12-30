import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {compare} from '../synapse/reference/compare.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true,true,true,true,true,true,true);
const score=String(read('alignment/Alignment.mleko')).replace('iterations 2','iterations 1').replace('access local','access approved');
const policy=compile(score,5).memory;
import {assign,align} from '../synapse/alignment/phrases.mjs';
function pulses(hz,bpm,rate=16000){
  const period=Math.round(rate*60/bpm);
  const frames=hz.length*8*period;
  const b=Buffer.alloc(44+frames*4);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  [16,131073,rate,rate*4,1048580].forEach((v,i)=>b.writeUInt32LE(v,16+i*4));
  b.write('data',36);b.writeUInt32LE(frames*4,40);
  for(let i=0;i<frames;i++){
    const frequency=hz[Math.floor(i/period/8)];
    const x=Math.round(24576*Math.exp(-6*(i%period)/period)*Math.sin(2*Math.PI*frequency*(i%period)/rate));
    b.writeInt16LE(x,44+4*i);b.writeInt16LE(x,46+4*i);
  }
  return new Blob([b]);
}
test('Tempo, reordered phrases and missing passages',async()=>{
  const r=await compare([pulses([60,800,4500,800],120),pulses([60,4500,800],100)],wasm,policy);
  assert.deepEqual(r.alignment.missing,[1,0]);
  assert.equal(r.alignment.pairs.length,3);
  assert.deepEqual(r.alignment.bpm.map(Math.round),[120,100]);
  assert.ok(r.report.length<2000);
});
test('Reordering',async()=>{
  const files=[pulses([60,800,4500],120),pulses([60,4500,800],100)];
  const r=await compare(files,wasm,policy);
  assert.deepEqual(r.alignment.pairs.map(({i,j})=>[i,j]),[[0,0],[1,2],[2,1]]);
  assert.equal(r.alignment.pairs[1].ref.at,9.6);
  assert.ok(!r.rows.some(f=>f.slot===6),'No transition across non-contiguous pairs');
  assert.match(r.report,/phrase pairs/);
  const strict=await compare(files,wasm,compile(score.replace('flexible','strict'),5).memory);
  assert.ok(strict.alignment.pairs.every((p,k,list)=>!k||p.j>list[k-1].j));
});
test('Phrase policy is typed, bounded and isolated',async()=>{
  assert.deepEqual(policy.phrases,{beats:8,similarity:68,flexible:true});
  for(const [a,b] of [['beats 8','beats 3'],['similarity 68','similarity 101'],['order flexible','order random']])
    assert.throws(()=>compile(score.replace(a,b),5),/Line/);
  const old=await compiler(wasm,true,true,true,true,true,true,true);
  assert.throws(()=>old(score,5));
});
test('Short silence falls back to time and leaves no fake matches',async()=>{
  const r=await compare([pulses([0],120),pulses([0],100)],wasm,policy);
  assert.match(r.report,/fallback relative/);assert.equal(r.alignment,null);
});
test('A delayed recording keeps its silent opening outside the matching passage',async()=>{
  const r=await compare([pulses([60,800,4500],120),pulses([0,60,800,4500],120)],wasm,policy);
  assert.deepEqual(r.alignment.missing,[0,1]);
  assert.ok(Math.abs(r.alignment.pairs[0].ref.at-4)<.03);
});
test('Similarity rejection and strict path recovery',()=>{
  const scores=[0,99,94,0];
  assert.deepEqual(assign(scores,2,2,75,true),[[0,1],[1,0]]);
  assert.deepEqual(assign(scores,2,2,75,false),[[0,1]]);
  assert.deepEqual(assign(scores,2,2,100,true),[]);
});
test('Carbon section anchors and Refrain return roles are exposed',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(wasm,{});
  w.__wasm_call_ctors?.();
  const grid={span:8,beats:[0,8,16,24,32,40],bpm:120,markers:['buildup','drop','breakdown'].map((kind,i)=>({beat:8+i*8,kind,confidence:.95})),repeats:[{from:32,at:40}]};
  const rows=grid.beats.map((beat,i)=>({at:beat/2,duration:4,level:i===5?-22:-10,shape:[1],bands:[40,40,20],attacks:2,slope:0}));
  const result=align([rows,rows],[grid,grid],w,policy.phrases);
  assert.equal(result.anchors,3);
  assert.deepEqual(result.pairs.map(p=>p.a),['intro','buildup','drop','breakdown','chorus','breakdown']);
});
test('Uneven lead-in and tail keep a common transition cue',async()=>{
  const {cueRange}=await import('../synapse/reference/player.mjs');
  assert.deepEqual(cueRange({mix:{at:0,boundary:3,duration:9},ref:{at:10,boundary:15,duration:9}}),{lead:3,duration:7});
});
