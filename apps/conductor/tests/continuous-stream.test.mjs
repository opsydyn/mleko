import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {makeEngine} from '../src/engine.mjs';
import {openCarbonPages} from '../src/carbon-pages.mjs';
import {audio,probes} from '../tools/stems-probes.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const {timbre}=engine.compile(read('Conductor.mleko').toString());
function virtual(buffer){
  let requests=0;
  const n=buffer.length;
  return {sampleRate:48000,numberOfChannels:buffer.numberOfChannels,length:n,streamed:true,
    get requests(){return requests;},
    async prefetch(base,count){
      assert(base<n&&count>0&&base+count>0&&count<=144000);
      requests++;
    },
    getChannelData(lane){
      const samples=buffer.getChannelData(lane);
      // A file-backed source cannot satisfy full-channel indexed reads.
      return {length:n,subarray(a,b){
        assert(a>=0&&b<=n&&b-a<=65536);
        return samples.subarray(a,b);
      }};
    }
  };
}
test('Continuous regenerates evicted stems bit-for-bit with the same envelopes, dry windows and stretched stereo',async t=>{
  const {buffer}=probes({seconds:11.223,f0:137,wobble:.014});
  const file=virtual(buffer),progress=[];
  const compact=await engine.splitDeck(0,buffer);
  const streamed=await engine.splitDeck(0,file,value=>progress.push(value));
  assert(streamed.streamed);
  assert(progress.every((x,i)=>i===0?x===0:x>progress[i-1]));
  assert.equal(progress.at(-1),1);
  assert(file.requests>0);
  assert.deepEqual(streamed.levels,compact.levels);
  const {tileFrames:width,capacity}=streamed.cacheInfo;
  const bound=width*3*2*4*capacity;
  assert.equal(streamed.pcmBytes,bound);
  assert.equal(streamed.indexBytes,Math.ceil(buffer.length/width)*8);
  assert.equal(streamed.memory.totalBytes,streamed.memory.sourceBytes+streamed.pcmBytes+
    streamed.indexBytes+streamed.levels.byteLength);
  const reference=compact.parts.map(p=>[p.left,p.right]);
  function check(base,count){
    for(let i=0;i<4;i++)for(let lane=0;lane<2;lane++){
      const expected=reference[i][lane].subarray(base,base+count);
      const slice=new Float32Array(expected.length);
      streamed.parts[i].readResidual(lane,base,slice);
      assert.deepEqual(slice,expected);
    }
    assert(streamed.pcmBytes<=bound);
  }
  // Read the head in playback order. Priming the first new tile must
  // not evict the intervening cold tiles or cause a synchronous rebuild.
  for(let key=0;key<=21;key++)check(key*width,20);
  await streamed.warm((21*width+8192)/48000);
  assert.equal(streamed.cacheInfo.prefetched,1);
  check(22*width,7*width);
  assert.equal(streamed.cacheInfo.misses,0);
  check(buffer.length-7,7);
  const before=streamed.cacheInfo.misses;
  assert(await streamed.warm(7.85));
  check(8*48000,65536);
  assert.equal(streamed.cacheInfo.misses,before);
  assert(streamed.cacheInfo.prefetched>0);
  // Walk all frames after displacing the initial cache, in non-source order.
  for(let base=0;base<buffer.length;base+=65536)check(base,65536);
  check(314159,60001);
  check(0,512);
  assert(streamed.cacheInfo.misses>=capacity);
  const source=engine.stretchDeck(0,buffer),paged=engine.stretchDeck(1,file);
  // Dry playback, overlap history, pitch glides, and reflected cuts at
  // both sides of loops, including one shorter than a filter window.
  for(const [a,b] of [[0,72000],[83643,400521],[321566,321573],[buffer.length-10000,buffer.length]]){
    const region={start:a,end:b};
    const pos=[a,Math.min(a+960,b-1),b-1,a,b-1].map(n=>n/48000);
    const render=(deck,parts)=>deck.render(pos,true,[0,1.3,-1,2.1,0],true,timbre,true,parts,false,region);
    assert.deepEqual(render(paged,streamed.parts),render(source,compact.parts));
  }
  assert.equal(streamed.pcmBytes,bound);
  t.diagnostic(JSON.stringify({pcmBytes:streamed.pcmBytes,indexBytes:streamed.indexBytes,...streamed.cacheInfo}));

  // Capture the real WAV path. Borrowed windows must feed the exporter
  // even when a previous seek has displaced the head of the recording.
  let wav;
  const exportStem=runInNewContext(read('src/carbon-stems.js').toString()+'\nexportStem',{
    decks:[{name:'Paged',buffer:file,split:streamed}],Blob,performance,
    document:{createElement:()=>({click(){}})},
    URL:{createObjectURL:blob=>{wav=blob;return 'blob:test';}},
    setTimeout:(fn,delay)=>{if(!delay)queueMicrotask(fn);},notify:assert.fail
  });
  for(const role of [1,3]){
    wav=undefined;
    await exportStem(0,role);
    assert.equal(wav.size,56+8*buffer.length);
    const data=new Float32Array(await wav.arrayBuffer(),56);
    for(let i=0;i<buffer.length;i++){
      assert.equal(data[2*i],reference[role][0][i]);
      assert.equal(data[2*i+1],reference[role][1][i]);
    }
    assert.equal(streamed.pcmBytes,bound);
  }
});

test('Continuous streaming handles simultaneous imports, interrupted prefetch, cancellation, mono and final partial hops',async()=>{
  for(const n of [1,1024,11311,38341]){
    const a=audio(Float32Array.from({length:n},(_,i)=>.2*Math.sin(.08*i)));
    const full=await engine.splitDeck(0,a);
    const streamed=await engine.splitDeck(0,a,undefined,{stream:true});
    assert.deepEqual(streamed.levels,full.levels);
    for(let role=0;role<4;role++){
      const part=streamed.parts[role],samples=new Float32Array(n);
      for(const lane of [0,1]){
        part.readResidual(lane,0,samples);
        assert.deepEqual(samples,full.parts[role].left);
      }
    }
    assert.throws(()=>streamed.parts[1].readResidual(2,0,new Float32Array(2)),RangeError);
    assert.equal(await streamed.warm(-1),false);
  }
  const input=probes({seconds:8.63,f0:107,mono:true}).buffer;
  const split=await engine.splitDeck(1,input,undefined,{stream:true});
  const full=await engine.splitDeck(1,input);
  const source=probes({seconds:1.55,f0:221}).buffer;
  const expected=await engine.splitDeck(1,source);
  const planned=split.warm(7.02);
  const next=await engine.splitDeck(1,source,value=>{
    if(value>.2)split.parts[0].readResidual(0,401000,new Float32Array(2081));
    return true;
  });
  assert(await planned);
  assert.deepEqual(next.levels,expected.levels);
  const result=new Float32Array(32768);
  split.parts[0].readResidual(0,350000,result);
  assert.deepEqual(result,full.parts[0].left.subarray(350000,350000+result.length));
  assert.equal(await engine.splitDeck(1,virtual(source),n=>n<.08),undefined);
});

test('Deck scan, source and separated playback prime independent windows before reading file-backed PCM',async()=>{
  const length=17*48000+436;
  const wav=Buffer.alloc(44+length*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);
  wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(length*2,40);
  for(let i=0;i<length;i++)wav.writeInt16LE((i*19)%12000-6000,i*2+44);
  const file=await openCarbonPages(new Blob([wav]),{
    force:true,readNow:()=>assert.fail('unexpected blocking page read')
  });
  assert(await engine.scanDeck(0,file));
  const separated=await engine.splitDeck(0,file);
  assert(separated.streamed);
  const {capacity,frames}=file.cacheInfo;
  assert.equal(file.cacheInfo.size,capacity);
  assert.equal(separated.memory.sourceBytes,file.pcmBytes);
  assert(file.pcmBytes<capacity*frames*4);
  const initial=file.pcmBytes;
  // The head is still present in the stem cache but not the source.
  await separated.warm(0);
  const deck=engine.stretchDeck(0,file);
  const render=(t,parts)=>deck.render([t,t+.02,t+.04],false,undefined,false,undefined,false,parts,true);
  assert(render(0,separated.parts)[0].length);
  await separated.warm(0);
  // Cold-starting a seek should prime the affected dry samples and stems.
  const seek=48*separated.cacheInfo.tileFrames/48000;
  await separated.warm(seek);
  assert(render(seek,separated.parts)[0].length);
  await separated.warm(seek);
  assert.equal(separated.cacheInfo.misses,0);
  // Dry playback alone also schedules a read without relying on the stems.
  for(let t=0;t<16;t+=.7){
    render(t);
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  assert.equal(file.cacheInfo.misses,0);
  // Force the small final page out of the LRU to prove memory accounting
  // tracks the current page sizes, not an earlier saved total.
  await file.prefetch(0,capacity*frames);
  assert.equal(separated.memory.sourceBytes,file.pcmBytes);
  assert.equal(file.pcmBytes,capacity*frames*4);
  assert(file.pcmBytes>initial);
});
