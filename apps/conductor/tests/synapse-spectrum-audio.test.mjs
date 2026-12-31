import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFeatures} from '../weave/src/features.mjs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {contextKernel} from '../synapse/context/kernel.mjs';
import {passageMap} from '../synapse/context/map.mjs';
import {scanSpectrum,resolveSpectrum} from '../synapse/spectrum/analysis.mjs';
import {extend} from '../synapse/spectrum/profile.mjs';
import {schema,active} from '../synapse/discern/isolation.mjs';

const bytes=readFileSync(new URL('../synapse/synapse.wasm',import.meta.url));
const compile=await compiler(bytes,...Array(20).fill(true));
const policy=compile(readFileSync(new URL('../synapse/spectrum/Spectrum.mleko',import.meta.url),'utf8'),5).memory;
const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
w.__wasm_call_ctors?.();
const features=createFeatures(w);
async function pulse(bpm,rate=48000,amp=.4){
  const frames=4*rate,left=new Float32Array(frames),right=new Float32Array(frames);
  for(let i=0;i<frames;i++){
    const period=60/bpm,t=(i/rate)%period,a=2*Math.PI*t,g=Math.exp(-6*t/period)*amp;
    const bass=.4*Math.sin(85*a),mid=.24*Math.sin(700*a),air=.14*Math.sin(4400*a);
    left[i]=(bass+mid+air)*g;
    right[i]=(bass+.5*mid-.35*air)*g;
  }
  const song={frames,rate,left,right};
  const track=[{at:0,duration:4,level:-15}];
  const scan=await scanSpectrum(w,song,{features:await features.scan(song)},track,null,{genre:'audio'});
  return resolveSpectrum(w,scan,policy)[0];
}

test('Native signal estimates respond to pulse rate across sample clocks and abstain on silence',async()=>{
  for(const [bpm,genre] of [[88,'hiphop'],[120,'house'],[136,'techno'],[172,'drumandbass']]){
    const row=await pulse(bpm);
    assert.equal(row.genre,genre);
    assert.ok(row.genreScore>=65&&row.genreScore<100);
  }
  assert.equal((await pulse(120,24000,.12)).genre,'house');
  assert.equal((await pulse(120,44100,0)).genre,null);
});

test('A track needs no reference or beat grid to detect an opening, changes and closing passage',async()=>{
  const track=[-36,-26,-20,-32,-20,-36].map((level,i)=>({
    at:i*4,duration:4,level,slope:i===5?-14:0,peak:.6,crest:9,attacks:2,
    side:20,bands:[45,35,20],shape:Array(16).fill(.6)
  }));
  const run=async rows=>resolveSpectrum(w,await scanSpectrum(w,null,null,rows,null,{section:'audio'}),policy);
  const sections=(await run(track)).map(r=>r.section);
  for(const role of ['intro','drop','breakdown','outro'])assert.ok(sections.includes(role),sections.join(','));
  assert.ok((await run(track.map(r=>({...r,level:-120,peak:0})))).every(r=>!r.section));
  const privateScan=await scanSpectrum(w,null,null,track,null,null);
  assert.equal(privateScan.genre,null);
  assert.equal(privateScan.section,null);
});

test('Local agent evidence obeys stricter margins and exclusions, with explicit labels preserved',async()=>{
  const track=[{at:0,duration:4,level:-12}];
  const scan={track,genre:[{scores:{house:80,techno:70}}],section:[{scores:{bridge:86,verse:50}}]};
  const pair={songs:[{rate:8000,left:new Float32Array(32000)}],spectrum:scan,contexts:resolveSpectrum(w,scan,policy)};
  const map=passageMap(pair,policy.context,await contextKernel(bytes));
  const store=extend({schema,active});
  const test={axis:'tone',amount:3,tone:1,width:0,dynamics:0,...policy.blindfold};
  const strict={...policy,spectrum:{...policy.spectrum,margin:12}};
  const row={...test,...map.resolve({start:0,frames:32000})};
  assert.ok(store.active(row,policy));
  assert.equal(store.active(row,strict),false);
  assert.equal(store.active(row,{...policy,spectrum:{...policy.spectrum,genres:['jazz']}}),false);
  map.set(0,'genre','house');
  assert.ok(store.active({...test,...map.tag(0)},strict));
  assert.equal(store.schema.check({...row,genreGap:100}),false);
});
