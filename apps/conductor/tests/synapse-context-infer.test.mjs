import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {compare} from '../synapse/reference/compare.mjs';
import {inferContexts} from '../synapse/context/infer.mjs';

const read=file=>readFileSync(new URL('../synapse/'+file,import.meta.url));
const wasm=read('synapse.wasm');
const compile=await compiler(wasm,...Array(18).fill(true));
const source=String(read('context/Context.mleko'));
const policy=compile(source,5).memory;
const blank={genre:null,genreScore:0,section:null,sectionScore:0};

// Eight diagnostic bursts per four-second phrase. The misleading name is
// deliberate. Music metadata and file names must not enter style inference.
function pulses(frequencies,pan=1,decay=6){
  const rate=16000,period=rate/2,frames=frequencies.length*8*period;
  const bytes=Buffer.alloc(44+frames*4);
  bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
  [16,131073,rate,rate*4,1048580].forEach((v,i)=>bytes.writeUInt32LE(v,16+i*4));
  bytes.write('data',36);bytes.writeUInt32LE(frames*4,40);
  for(let i=0;i<frames;i++){
    const hz=frequencies[Math.floor(i/(8*period))],t=i%period;
    const x=Math.round(24576*Math.exp(-decay*t/period)*Math.sin(2*Math.PI*hz*t/rate));
    bytes.writeInt16LE(x,44+4*i);bytes.writeInt16LE(Math.round(x*pan),46+4*i);
  }
  return new File([bytes],'Jazz verse.wav',{type:'audio/wav'});
}

test('Context uses native Prism evidence on the dry mix only and keeps it out of comparison reports',async()=>{
  const bass=pulses([60,60,60]),wide=pulses([800,800,800],0,2);
  const a=await compare([bass,wide],wasm,policy);
  const b=await compare([wide,bass],wasm,policy);
  for(const [pair,genre] of [[a,'techno'],[b,'trance']]){
    assert.equal(pair.contexts.length,pair.profiles[0].length);
    assert.ok(pair.contexts.every(row=>row.genre===genre&&row.genreScore>=65&&row.genreScore<100));
    assert.doesNotMatch(pair.report,/Jazz|trance|techno|genreScore|sectionScore/);
  }
  const bright=pulses([2700,2700,2700],1,1);
  const weak=await compare([bright,bass],wasm,policy);
  assert.ok(weak.contexts.every(t=>t.genre==='metal'&&t.genreScore<policy.context.certainty));
});

test('Scores respect acoustic, manual and private modes without affecting phrase or beat analysis',async()=>{
  const mix=pulses([60,60,60]),files=[mix,mix];
  const modes=score=>compare(files,wasm,compile(score,5).memory);
  const full=await modes(source);
  const noGenre=await modes(source.replace('genre audio','genre manual'));
  const noSection=await modes(source.replace('section audio','section manual'));
  assert.equal(full.contexts[0].section,'intro');
  assert.equal(full.contexts[0].sectionScore,65);
  assert.deepEqual(noGenre.contexts,full.contexts.map(t=>({...t,genre:null,genreScore:0})));
  assert.deepEqual(noSection.contexts,full.contexts.map(t=>({...t,section:null,sectionScore:0})));
  for(const score of [source.replace('consent explicit','consent off'),
    source.replace('genre audio','genre jazz').replace('section audio','section manual')]){
    const result=await modes(score);
    assert.ok(!('contexts' in result));
    assert.deepEqual(result.alignment,full.alignment);
    assert.deepEqual(result.profiles,full.profiles);
    // The pre-existing measurement report must be byte-identical aside
    // from its random finding identifiers.
    const stripIds=report=>report.replace(/\[[a-f0-9]{8}-F/g,'[F');
    assert.equal(stripIds(result.report),stripIds(full.report));
  }
});

test('Silence and unmatched mix windows have no inferred section',async()=>{
  const silent=pulses([0]);
  const quiet=await compare([silent,silent],wasm,policy);
  assert.deepEqual(quiet.contexts,[blank]);
  const sparse=await compare([pulses([60,800,4500,800]),pulses([60,4500,800])],wasm,policy);
  assert.equal(sparse.contexts.length,4);
  assert.equal(sparse.alignment.missing[0],1);
  const roles=new Map(sparse.alignment.pairs.map(p=>[p.i,p.a]));
  sparse.contexts.forEach((row,i)=>assert.equal(row.section,roles.get(i)??null));
});

test('Acoustic section strength follows mix markers, dry clock quality and the evidence for each role',()=>{
  const beats=[0,8,16,24,32,40],rows=beats.map((beat,i)=>({at:beat/2,duration:4,level:i===5?-11:-10,attacks:2,slope:0}));
  const grid={beats,span:8,confidence:.88,repeats:[{from:32,at:32}],
    markers:['buildup','drop','breakdown'].map((kind,i)=>({beat:8+i*8,kind,confidence:[.62,1,.74][i]}))};
  const matches={pairs:rows.map((row,i)=>({i,score:100}))};
  const tags=inferContexts(policy.context,rows,null,grid,matches);
  assert.deepEqual(tags.map(t=>t.section),['intro','buildup','drop','breakdown','chorus','verse']);
  assert.deepEqual(tags.map(t=>t.sectionScore),[65,62,88,74,70,50]);
});

test('Style confidence preserves neutral mass and accounts for the partial final second',()=>{
  const rows=[{at:0,duration:2.5,level:-12}];
  const styles=[0,1,2,2.5].map(time=>({time,other:0,trance:0,techno:0,metal:0,
    [time===2.5?'other':'techno']:1}));
  const infer=()=>inferContexts(policy.context,rows,styles,null,null)[0];
  assert.deepEqual(infer(),{...blank,genre:'techno',genreScore:90});
  for(const row of styles)Object.assign(row,{other:.6,techno:.4});
  assert.deepEqual(infer(),blank);
  for(const row of styles)Object.assign(row,{other:0,techno:1});
  assert.equal(infer().genreScore,99);
  rows[0].duration=1.5;
  assert.deepEqual(infer(),blank);
});
