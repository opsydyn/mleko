import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {score,validate,reader,initial,valueAt} from '../synapse/precision/curves.mjs';
import {windows,advise} from '../synapse/precision/advice.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';
import {renderMaster,encodeWav} from '../synapse/mastering/render.mjs';
import {peaks,spectrum} from '../synapse/studio/signal.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm');
const compile=await compiler(wasm,...Array(14).fill(true));
const policy=compile(String(read('studio/Studio.mleko')),5).memory;
const base={hz:500,gain:1,threshold:-12,ratio:1.25,width:125};
const line=(a,b=a)=>[[0,a],[100,b]];
const c={...initial(1,100,base),direct:{hz:line(1000),gain:line(-2.25,2.25),threshold:line(-24,-12),ratio:line(2,1.5),spread:line(90,110)}};
const clip=v=>validate(compile.curve(score(v)),{phrase:1,at:0,duration:1},100,policy.precision.points,policy.correction);
test('Blood round trip, compatibility, physical limits and point ordering',async()=>{
  const old=await compiler(wasm,...Array(13).fill(true));
  assert.throws(()=>old.curve(score(c)));
  assert.deepEqual(compile.curve(score(c)),c);
  for(const [k,v] of Object.entries({hz:39,gain:4.01,threshold:-49,ratio:3.01,spread:126}))
    assert.throws(()=>clip({...c,direct:{[k]:line(v)}}));
  assert.throws(()=>clip({...c,direct:{gain:[[0,1],[0,2],[100,3]]}}));
  const sample=reader({clips:[clip(c)],fade:100},48000);
  assert.deepEqual(sample(24000).direct,{hz:1000,gain:0,threshold:-18,ratio:1.75,spread:100});
  assert.equal(sample(48000).direct,null);
});
const rate=48000;
test('Stereo peaks retain the final transient and FFT retains opposite polarity',()=>{
  assert.deepEqual([...peaks({left:[1,0,0],right:[0,0,-.75]},2)],[1,.75]);
  const left=Float32Array.from({length:rate},(_,i)=>.5*Math.sin(2*Math.PI*i/32));
  const {step,db}=spectrum({length:rate,sampleRate:rate,getChannelData:i=>i?left.map(x=>-x):left});
  const peak=Math.max(...db);
  assert.equal(step*db.indexOf(peak),1500);
  assert.ok(Math.abs(peak+6.0206)<.001);
});
test('Physical spread renders sample accurately into a 24-bit master',async()=>{
  const left=new Float32Array(rate*2).fill(.25),right=left.map(x=>-x),mix={rate,left,right};
  const patch={...base,precision:{clips:[clip({...c,eq:line(0),dynamics:line(0)})],fade:100}};
  const {song}=await renderMaster([mix,mix],[patch],policy.mastering);
  const pcm=Buffer.from(await (await encodeWav(song)).arrayBuffer());
  for(const [t,v] of [[.25,.93125],[.5,1],[.75,1.06875],[1.5,1]]){
    const sample=Math.round(Math.fround(.25*v)*8388608);
    assert.equal(pcm.readIntLE(44+t*rate*6,3),sample);
    assert.equal(pcm.readIntLE(47+t*rate*6,3),-sample);
  }
});
test('Direct EQ and compressor values override stage targets during audition',async()=>{
  async function measure(eq,dynamics){
    const left=Float32Array.from({length:rate},(_,i)=>.5*Math.sin(2*Math.PI*i/48)),right=left.slice();
    const v=clip({...c,eq:line(eq),dynamics:line(dynamics),width:line(0),direct:{hz:line(1000),gain:line(3),threshold:line(-30),ratio:line(3)}});
    await processCue({length:rate,sampleRate:rate,getChannelData:i=>i?right:left},{...base,precision:{clips:[v],fade:50}});
    return left[36012];
  }
  assert.ok(Math.abs(20*Math.log10(await measure(100,0)/.5)-3)<.001);
  assert.ok(await measure(0,100)<.2);
});
