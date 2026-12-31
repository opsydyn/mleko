import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCarbonOutput} from '../src/carbon-transport.mjs';
import {createDuplexPlayback} from '../src/carbon-duplex.mjs';
import {makeEngine} from '../src/engine.mjs';

const {sync}=await makeEngine(readFileSync(new URL('../dist/mleko.wasm',import.meta.url)),{events:[],kicks:[]});

test('Monitor level and output mute stay independent of the protected bus',()=>{
  function node(){
    return {gain:{value:1,events:[],cancelAndHoldAtTime(at){this.events.push(['hold',at]);},
      setValueAtTime(value,at){this.events.push(['set',value,at]);},
      linearRampToValueAtTime(value,at){this.events.push(['ramp',value,at]);}},
      targets:[],connect(n){this.targets.push(n);return n;}};
  }
  const context={destination:node(),currentTime:0,createGain:node,createWaveShaper:node,
    createDynamicsCompressor:()=>({...node(),threshold:{},knee:{},ratio:{},attack:{},release:{}})};
  const {master,ceiling,trim,safety,playback,monitorOutput}=createCarbonOutput(context);
  const links=(node,target)=>{assert.equal(node.targets.length,1);assert.equal(node.targets[0],target);};
  links(ceiling,playback);links(playback,trim);links(trim,safety);links(safety,context.destination);
  assert.deepEqual(monitorOutput.state,{level:1,muted:false});
  monitorOutput.set({level:.4,muted:true});
  assert.equal(safety.gain.value,0);
  assert.equal(trim.gain.value,.4);
  const copy=monitorOutput.state;
  copy.level=1;
  for(const patch of [{level:NaN},{level:-1},{level:1.5},{level:1,muted:'false'}])
    assert.throws(()=>monitorOutput.set(patch),RangeError);
  assert.deepEqual(monitorOutput.state,{level:.4,muted:true});
  context.currentTime=20;
  monitorOutput.set({muted:false});
  assert.deepEqual(safety.gain.events.at(-1),['ramp',1,20.004]);
  assert.deepEqual(monitorOutput.state,{level:.4,muted:false});
  assert.equal(master.gain.value,.72);
  assert.deepEqual(master.gain.events,[]);
});

test('Recovered RF64 takes use one source clock across device-rate blocks beyond 2^32',async t=>{
  const rate=48000,device=44100,origin=2**32+737,frames=origin+rate*5+13,header=sync.wavHeader(frames,rate);
  assert.equal(header.length,80);
  const starts=[],reads=[],bus={};
  const blob={size:frames*6+80,slice(first,last){
    const from=(first-80)/6,to=(last-80)/6;
    assert(from>=origin&&to<=frames&&to-from<rate/2+128);
    reads.push([from,to]);
    const pcm=new Uint8Array(last-first);
    for(let i=2;i<pcm.length;i+=6){pcm[i]=32;pcm[i+3]=192;}
    return {async arrayBuffer(){return pcm.buffer;}};
  }};
  const context={sampleRate:device,currentTime:8.33,async resume(){},
    createBuffer(channels,length,hz){
      assert.equal(channels,2);assert.equal(hz,device);
      const data=[new Float32Array(length),new Float32Array(length)];
      return {data,length,getChannelData:i=>data[i]};
    },
    createBufferSource(){return {connect(n){assert.equal(n,bus);},stop(){},disconnect(){},
      start(at){starts.push({at,...this.buffer});}};}
  };
  const player=createDuplexPlayback(context,bus,sync,{blob,frames,sampleRate:rate},()=>{});
  t.after(()=>player.stop());
  await player.play(origin);
  assert.equal(player.queued,4);
  assert.equal(reads[0][0],origin);
  const launch=starts[0].at;
  for(const [i,{at,data,length}] of starts.entries()){
    assert.equal(length,device/2);
    assert.equal(at*device,launch*device+i*device/2);
    if(i>0)assert(reads[i][0]<reads[i-1][1]);
    for(const [c,level] of [[0,.25],[1,-.5]])
      assert(data[c].subarray(i===0?128:0).every(v=>Math.abs(v-level)<1e-6));
  }
  context.currentTime=launch+1.25;
  assert.equal(player.frame(),origin+60000);
});
