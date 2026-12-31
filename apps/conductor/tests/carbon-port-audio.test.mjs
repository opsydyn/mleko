import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCarbonPhones} from '../src/carbon-phones.mjs';
import {createPortAudio} from '../src/carbon-port-audio.mjs';

const stereo={kind:'audiooutput',deviceId:'pair',label:'Studio monitors'};
const quad={kind:'audiooutput',deviceId:'quad',label:'USB interface'};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(t,{supported=true,picker=true}={}){
  const media=new EventTarget(),calls=[],events=[],nodes=[];
  media.list=[{...stereo,deviceId:'default'},{kind:'audioinput',deviceId:'mic',label:'Microphone'},
    stereo,quad,{kind:'audiooutput',deviceId:'hidden',label:''},quad,{...stereo,deviceId:''}];
  media.enumerateDevices=async()=>{calls.push('enumerate');return media.list;};
  media.getUserMedia=()=>assert.fail('Microphone access is not needed');
  if(picker)media.selectAudioOutput=async()=>{calls.push('picker');return quad;};
  const browser=globalThis.navigator;
  const original=Object.getOwnPropertyDescriptor(browser,'mediaDevices');
  Object.defineProperty(browser,'mediaDevices',{value:media,configurable:true});
  t.after(()=>{if(original)Object.defineProperty(browser,'mediaDevices',original);else delete browser.mediaDevices;});
  // Track the actual graph edges and all outstanding gain ramps so the test
  // can inspect every private path at the exact moment the driver is called.
  function node(kind){
    const connections=new Set();
    const gain={value:1,ramp:null,
      setValueAtTime(value){this.value=value;},
      cancelScheduledValues(){this.ramp=null;},
      linearRampToValueAtTime(value){this.ramp=value;}};
    const result={kind,connections,gain,connect(n){connections.add(n);return n;},
      disconnect(n){if(n)assert(connections.delete(n));else connections.clear();}};
    nodes.push(result);
    return result;
  }
  const context=Object.assign(new EventTarget(),{
    currentTime:0, sinkId:'',sampleRate:48000,baseLatency:.002,outputLatency:.012,
    destination:{channelCount:2,maxChannelCount:2,channelInterpretation:'speakers'},
    createGain:()=>node('gain'),createDelay:()=>Object.assign(node('delay'),{delayTime:{}}),createWaveShaper:()=>node('limiter'),
    createChannelMerger:n=>node('merge'+n),createChannelSplitter:()=>node('splitter')
  });
  const ceiling=node('master');
  ceiling.connect(context.destination);
  const phones=createCarbonPhones(context,{ceiling,hold:param=>param.cancelScheduledValues(0)});
  const front=nodes.find(n=>n.connections.has(context.destination));
  const privateFeed=nodes.find(n=>n.kind==='limiter');
  function routed(n){
    if(n===context.destination)return true;
    if(n.gain.value===0 && !n.gain.ramp)return false;
    return Array.from(n.connections).some(routed);
  }
  const checkGate=()=>{
    assert.equal(phones.state.mode,'main');
    assert.equal(phones.state.four,false);
    assert(!routed(privateFeed));
    assert(front.connections.has(context.destination));
    assert.equal(context.destination.channelCount,2);
    assert.equal(context.destination.channelInterpretation,'speakers');
    assert.throws(()=>phones.configure({mode:'cue'}),/Wait/);
  };
  if(supported)context.setSinkId=async id=>{
    calls.push(id);
    checkGate();
    context.destination.maxChannelCount=id==='quad'?4:2;
    context.sinkId=id;
    context.dispatchEvent(new Event('sinkchange'));
  };
  const audio=createPortAudio(context,phones,m=>events.push(m));
  t.after(()=>{audio.dispose();phones.dispose();});
  return {media,context,audio,calls,events,phones,nodes,checkGate,privateAudible:()=>routed(privateFeed)};
}

test('Output listing is opt-in, redacts inputs, filters duplicates and only switches after selection',async t=>{
  const {audio,calls,context}=fixture(t,{picker:false});
  assert.deepEqual(calls,[]);
  const initial=audio.read();
  assert.equal(initial.id,'');
  assert.equal(initial.supported,true);
  assert.equal(initial.canChoose,false);
  assert.equal(initial.devices.length,1);
  assert.equal(initial.channels,2);
  assert.equal(initial.latency,14);
  assert.equal(initial.sampleRate,48000);
  assert(!await audio.choose());
  assert(!await audio.select('quad'));
  assert.deepEqual(calls,[]);
  assert(await audio.refresh());
  assert.deepEqual(calls,['enumerate']);
  const list=audio.read().devices;
  assert.deepEqual(list.map(r=>r.id),['','pair','quad','hidden']);
  assert(list[3].label.length>0);
  list[1].label='modified';
  assert(await audio.select('pair'));
  assert.equal(context.sinkId,'pair');
  assert.equal(audio.read().label,stereo.label);
  assert(await audio.select('pair'));
  assert(await audio.select(''));
  assert.deepEqual(calls,['enumerate','pair','']);
});

test('Restricted output support leaves the existing context and controls usable',async t=>{
  const {audio,calls,context,phones}=fixture(t,{supported:false});
  delete context.outputLatency;delete context.baseLatency;
  assert.equal(audio.read().latency,null);
  assert.equal(audio.read().supported,false);
  assert.equal(audio.read().canChoose,false);
  assert(!await audio.choose());
  assert(!await audio.refresh());
  assert(!await audio.select(''));
  assert.deepEqual(calls,[]);
  assert.equal(phones.configure({mode:'split'}).mode,'split');
});

test('The picker starts immediately, renegotiates four channels and reuses a single quad graph',async t=>{
  const {audio,phones,calls,context,nodes,privateAudible}=fixture(t);
  phones.configure({mode:'cue',pfl:[true,false]});
  assert(privateAudible());
  const picking=audio.choose();
  assert.deepEqual(calls,['picker']);
  assert(audio.read().busy);
  assert(!await audio.select(''));
  assert(await picking);
  assert.equal(audio.read().id,'quad');
  assert.equal(audio.read().channels,4);
  assert.equal(audio.read().busy,false);
  assert(phones.state.four);
  assert.equal(phones.state.mode,'main');
  assert.deepEqual(phones.state.pfl,[true,false]);
  assert(!privateAudible());
  phones.configure({mode:'four'});
  assert(privateAudible());
  assert.equal(context.destination.channelCount,4);
  assert.equal(context.destination.channelInterpretation,'discrete');
  const bound=nodes.length;
  context.currentTime=1;
  for(let i=0;i<30;i++){
    assert(await audio.select(''));
    assert.equal(phones.state.mode,'main');
    assert(!phones.state.four);
    assert(!privateAudible());
    assert.throws(()=>phones.configure({mode:'four'}),/Unavailable/);
    phones.configure({mode:'split'});
    assert(privateAudible());
    assert(await audio.select('quad'));
    assert(!privateAudible());
    phones.configure({mode:'four'});
    assert.equal(nodes.length,bound);
  }
});

test('A cancelled picker preserves cue. A rejected driver change leaves MAIN on the old sink',async t=>{
  const {audio,phones,media,context,privateAudible}=fixture(t);
  assert(await audio.choose());
  phones.configure({mode:'four',pfl:[false,true]});
  media.selectAudioOutput=async()=>{throw new DOMException('Denied','NotAllowedError');};
  assert(!await audio.choose());
  assert.match(audio.read().message,/permission denied/);
  assert.equal(phones.state.mode,'four');
  assert(privateAudible());
  context.setSinkId=async()=>{throw new DOMException('gone','NotFoundError');};
  assert(!await audio.select(''));
  assert.match(audio.read().message,/not found/);
  assert.equal(audio.read().id,'quad');
  assert.equal(phones.state.mode,'main');
  assert.equal(context.destination.channelCount,2);
  assert(!privateAudible());
});

test('Unplug and automatic OS sink changes remove private paths and update available outputs',async t=>{
  const {audio,phones,context,media,calls,privateAudible}=fixture(t);
  await audio.refresh();
  await audio.select('quad');
  phones.configure({mode:'four',pfl:[true,true]});
  context.destination.maxChannelCount=2;
  media.list=[stereo];
  media.dispatchEvent(new Event('devicechange'));
  assert(!privateAudible());
  await flush();
  assert.equal(audio.read().label,'Output unavailable');
  assert.equal(audio.read().channels,2);
  assert(!phones.state.four);
  assert.equal(phones.state.mode,'main');
  assert.deepEqual(calls,['enumerate','quad','enumerate']);
  context.sinkId='';
  context.dispatchEvent(new Event('sinkchange'));
  assert.equal(audio.read().id,'');
  assert.equal(audio.read().label,'System default');
  phones.configure({mode:'cue'});
  media.dispatchEvent(new Event('devicechange'));
  await flush();
  assert(!privateAudible());
  assert.equal(phones.state.mode,'main');
});

test('Disposal cancels pending picker work, removes listeners and prevents stale driver changes',async t=>{
  const {media,audio,context,calls,events}=fixture(t);
  let deliver;
  media.selectAudioOutput=()=>new Promise(resolve=>{deliver=resolve;});
  const operation=audio.choose();
  const count=events.length;
  audio.dispose();
  deliver(quad);
  assert(!await operation);
  media.dispatchEvent(new Event('devicechange'));
  context.dispatchEvent(new Event('sinkchange'));
  assert(!await audio.refresh());
  assert.deepEqual(calls,[]);
  assert.equal(events.length,count);
});
