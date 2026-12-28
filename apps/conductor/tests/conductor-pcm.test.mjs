import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {makeEngine} from '../src/engine.mjs';
import {audio} from '../tools/stems-probes.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const {timbre}=engine.compile(read('Conductor.mleko').toString());
const fixture=(mono,n=131123)=>{
  const left=Float32Array.from({length:n},(_,i)=>.13*Math.sin(.011*i)+.02*Math.cos(.09*i));
  return audio(left,mono?undefined:left.map((x,i)=>.03*Math.sin(.051*i)-x));
};

// Independent reference from the four-plane separator before compaction.
// Round each channel to float32 before measuring the 100 Hz envelopes.
function remainder(buffer,parts,lane){
  const key=lane?'right':'left',channel=Math.min(lane,buffer.numberOfChannels-1);
  return buffer.getChannelData(channel).map((x,i)=>x-parts[0][key][i]-parts[1][key][i]-parts[2][key][i]);
}

for(const mono of [true,false])test('Compact '+(mono?'mono':'stereo')+' residual matches the original envelopes, dry exports and direct channels',async()=>{
  const buffer=fixture(mono),n=buffer.length,bytes=n*4*buffer.numberOfChannels;
  const split=await engine.splitDeck(0,buffer);
  const {parts,levels}=split;
  const expected={left:remainder(buffer,parts,0),right:remainder(buffer,parts,1)};
  assert.deepEqual(split.memory,{sourceBytes:bytes,stemBytes:3*bytes,envelopeBytes:levels.byteLength,
    totalBytes:4*bytes+levels.byteLength});
  let env=0;
  for(let base=0;base<n;base+=480){
    const end=Math.min(n,base+480);
    let sum=0;
    for(let j=base;j<end;j++)sum+=expected.left[j]**2+expected.right[j]**2;
    const rms=Math.sqrt(sum/(2*(end-base)));
    env=Math.max(Math.min(1,2.3*Math.sqrt(Math.max(0,rms-.0001))),env*.92);
    assert.equal(levels[base/480*4+3],Math.fround(env));
  }
  // Exercise the actual WAV exporter with a captured Blob, including a
  // partial third chunk. Never request a whole dry plane for the export.
  let wav;
  const exporter=runInNewContext(read('src/carbon-stems.js').toString()+'\nexportStem',{
    decks:[{name:'Probe',buffer,split}],Blob,performance,
    document:{createElement:()=>({click(){}})},
    URL:{createObjectURL:b=>{wav=b;return 'blob:test';}},
    setTimeout:()=>{},notify:assert.fail
  });
  for(const k of [0,3]){
    wav=null;
    await exporter(0,k);
    assert.equal(wav.size,56+8*n);
    const floats=new Float32Array(await wav.arrayBuffer(),56);
    const pair=k===3?expected:parts[0];
    assert.deepEqual(floats.filter((_,i)=>!(i%2)),pair.left);
    assert.deepEqual(floats.filter((_,i)=>i%2),pair.right);
    assert.equal(split.pcmBytes,3*bytes);
  }
  const harmony=parts[3];
  assert.deepEqual(harmony.left,expected.left);
  assert.equal(split.pcmBytes,3*bytes+n*4);
  assert.deepEqual(harmony.right,expected.right);
  assert.equal(harmony.left===harmony.right,mono);
  assert.equal(split.pcmBytes,4*bytes);
});

test('Transport tiles reuse only their own deck scratch and silence expired grains after reset',async()=>{
  const buffer=fixture(false,39001),split=await engine.splitDeck(1,buffer);
  const render=engine.stretchDeck(1,buffer),other=engine.stretchDeck(1,buffer);
  const path=Array.from({length:8},(_,i)=>i*.02);
  const offsets=[0,1,1,0,-2,-2,0,0];
  const compare=(d,positions,reuse)=>d.render(positions,true,offsets,false,timbre,true,split.parts,reuse);
  const first=compare(render,path,true),snapshot=structuredClone(first);
  assert.equal(render.tileBytes,8*960*4*4*5);
  const end=path.map(t=>t+.74);
  const fresh=compare(other,end,false);
  assert.deepEqual(first,snapshot);
  render.reset();
  const last=compare(render,end,true);
  assert.equal(last,first);
  assert.deepEqual(last,fresh);
  for(const part of [last,...last.parts])for(const lane of part)
    assert(lane.subarray(4*960).every(v=>v===0));
  assert.equal(split.pcmBytes,3*buffer.length*8);
  const dry=render.render([0,.02],false,undefined,false,undefined,false,undefined,true);
  assert.equal(render.tileBytes,2*960*2*4);
  assert(!dry.parts);
  const copy=structuredClone(fresh);
  assert.notEqual(compare(other,path),fresh);
  assert.deepEqual(fresh,copy);
  assert.equal(other.tileBytes,0);
});
