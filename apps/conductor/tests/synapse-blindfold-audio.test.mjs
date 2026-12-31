import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blindKernel} from '../synapse/blindfold/kernel.mjs';
import {matchClips as match,blindPlayer} from '../synapse/blindfold/audio.mjs';
import {measure} from '../synapse/mastering/render.mjs';

const kernel=await blindKernel(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const matchClips=(...args)=>match(kernel,...args);
const rate=24000;
function signal(freq,amp=.2,n=rate){
  const left=Float32Array.from({length:n},(_,i)=>amp*Math.cos(2*Math.PI*freq*i/rate));
  return {rate,left,right:left.map(x=>x*-.37)};
}
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,a+' vs '+b);

test('Blood constrains the monitor target and applies attenuation across partial WASM blocks',()=>{
  assert.equal(kernel.target(-10,-6,-12,-5),-18);
  assert.equal(kernel.target(-22,-4,-17,-5),-22);
  near(kernel.target(-10,-6,-22,1),-26.01);
  assert.throws(()=>kernel.target(-10,NaN,-22,-3));
  const samples=new Float32Array(65539).fill(-.75);
  assert.throws(()=>kernel.trim(samples,1),/Unsafe/);
  assert.throws(()=>kernel.trim(samples,-200),/Unsafe/);
  assert.throws(()=>kernel.trim(samples,Infinity),/Invalid/);
  kernel.trim(samples,-6);
  assert.ok(samples.every(s=>Math.abs(s+.75*10**(-6/20))<1e-6));
});

test('Blindfold matches gated LUFS on seam-tapered copies, preserving original samples and stereo ratios',async()=>{
  const input=[signal(180,.8),signal(3200,.03)];
  const before=structuredClone(input);
  const {clips,levels}=await matchClips(input);
  assert.deepEqual(input,before);
  assert.ok(levels[0].gain< -10);
  assert.ok(levels[1].gain===0);
  assert.ok(levels[0].matched<=-18);
  near(levels[0].matched,levels[1].matched,.1);
  for(const [i,clip] of clips.entries()){
    const {peak,lufs}=await measure(clip);
    assert.ok(peak<=-3&&levels[i].gain<=0);
    near(levels[i].matched,lufs);
    near(levels[i].lufs+levels[i].gain,lufs,.001);
    near(clip.right[rate/2],clip.left[rate/2]*-.37);
    for(const channel of [clip.left,clip.right]){
      assert.equal(Math.abs(channel[0]),0);
      assert.equal(Math.abs(channel.at(-1)),0);
    }
  }
});

test('A shared true-peak ceiling accommodates high-crest material without limiting either source',async()=>{
  const sharp=signal(400,.03);
  sharp.left[rate/4]=1.25;
  const {clips,levels}=await matchClips([sharp,signal(1200,.07)]);
  assert.ok(levels[0].peak>0&&levels[0].gain< -3&&levels[1].gain<0);
  near(levels[0].matched,levels[1].matched,.1);
  assert.ok((await measure(clips[0])).peak<=-3);
  near(clips[0].left[rate/4],1.25*10**(levels[0].gain/20),1e-6);
});

test('Uninformative, nonfinite, inaudible and misaligned blind tests are refused',async()=>{
  const original=signal(330);
  await assert.rejects(matchClips([original,original]),/identical/);
  const scaled=signal(330,.57);
  for(const c of [scaled.left,scaled.right])for(let i=0;i<c.length;i++)
    c[i]=Math.round(c[i]*8388608)/8388608;
  await assert.rejects(matchClips([original,scaled]),/identical/);
  const inverted=signal(330,-.2);
  await matchClips([original,inverted]);
  const pan=signal(330);pan.right.fill(0);
  await matchClips([original,pan]);
  await assert.rejects(matchClips([original,signal(400,0)]),/louder/);
  await assert.rejects(matchClips([original,signal(400,.00001)]),/louder/);
  await assert.rejects(matchClips([original,{...original,rate:48000}]),/aligned/);
  await assert.rejects(matchClips([original,{...original,right:new Float32Array(5)}]),/aligned/);
  await assert.rejects(matchClips([signal(120,.1,200),signal(140,.1,200)]),/400 ms/);
  const bad=signal(500);bad.right[600]=NaN;
  await assert.rejects(matchClips([original,bad]),/sample/);
  await assert.rejects(matchClips([original,pan],()=>true),{name:'AbortError'});
});

function audioClock(){
  const sources=[],gains=[],buffers=[];
  const node=()=>({connect(to){this.to=to;return to},disconnect(){this.to=null}});
  return {
    sources,gains,buffers,currentTime:2,state:'suspended',destination:{},
    async resume(){this.state='running'},
    async close(){this.state='closed'},
    createBuffer(channels,n,hz){
      const b={channels,n,hz,copyToChannel(a,c){this[c]=a.slice()}};
      buffers.push(b);return b;
    },
    createBufferSource(){
      const src={...node(),start(t){this.at=t},stop(t){this.until=t;this.onended()}};
      sources.push(src);return src;
    },
    createGain(){
      const calls=[];
      const gain={...node(),gain:{calls,setValueAtTime:(...a)=>calls.push(['set',...a]),
        linearRampToValueAtTime:(...a)=>calls.push(['ramp',...a]),
        cancelScheduledValues:(...a)=>calls.push(['cancel',...a]),
        cancelAndHoldAtTime:(...a)=>calls.push(['hold',...a])}};
      gains.push(gain);return gain;
    }
  };
}

test('Both sources share a clock and every selection receives the same mute and fade envelope',async()=>{
  const ctx=audioClock(),player=blindPlayer(()=>ctx);
  const clips=[signal(400),signal(600)];
  assert.throws(()=>player.play(clips,10),/Resume/);
  await player.ready();
  assert.throws(()=>player.play(clips,2),/fade/);
  player.play(clips,10);
  const [gate,a,b]=ctx.gains;
  assert.equal(gate.to,ctx.destination);
  assert.equal(a.to,gate);assert.equal(b.to,gate);
  assert.equal(a.gain.value,0);assert.equal(b.gain.value,0);
  const [first,second]=ctx.sources;
  assert.equal(first.at,second.at);
  assert.ok(first.loop&&second.loop);
  assert.equal(player.elapsed(),0);
  assert.throws(()=>player.switchTo(2),/Unknown/);
  for(const index of [0,0,1,1,0]){
    const t=Math.max(first.at,ctx.currentTime);
    near(player.switchTo(index),.023);
    const [down,blank,up]=gate.gain.calls.slice(-3);
    assert.equal(down[1],0);assert.equal(blank[1],0);assert.equal(up[1],1);
    near(down[2],t+.010);near(blank[2],t+.013);near(up[2],t+.023);
    assert.equal(a.gain.calls.at(-1)[1],1-index);
    assert.equal(b.gain.calls.at(-1)[1],index);
    near(a.gain.calls.at(-1)[2],t+.0115);
    near(b.gain.calls.at(-1)[2],t+.0115);
    ctx.currentTime=t+.5;
  }
  assert.equal(ctx.sources.length,2);
  near(player.elapsed(),2.5);
  player.stop();player.stop();
  assert.equal(first.to,null);assert.equal(second.to,null);assert.equal(gate.to,null);
  assert.equal(first.until,second.until);
  ctx.currentTime+=47;
  near(player.elapsed(),2.5);
  player.play(clips,20);
  assert.equal(ctx.buffers.length,2);
  near(player.elapsed(),2.5);
  near(player.switchTo(1),.043);
  ctx.currentTime=ctx.sources[2].at+.5;
  near(player.elapsed(),3);
  await player.close();
  assert.equal(ctx.state,'closed');
  assert.equal(player.elapsed(),0);
  assert.throws(()=>player.switchTo(0),/Start/);
});
