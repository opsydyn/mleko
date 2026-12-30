import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {renderCarbonFilm} from '../src/carbon-film.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const {sync}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});

// The mock retains all frames until flush and deliberately returns them in
// reverse order. The movie and stereo packets must still be chronological.
function fixture({rate=44101,frames=2*rate+1,vp9=true,bad,encoded=()=>{}}={}){
  const clock=sync.video(frames,rate),controller=new AbortController();
  const header=sync.wavHeader(frames,rate);
  const stats={frames:0,released:0,closed:0,checks:[],reads:[],packets:[],progress:[]};
  const blob={
    size:6*frames+header.length,
    slice(a,b){
      stats.reads.push([a,b]);
      assert(a>=header.length&&b<=this.size&&b-a<=rate*6);
      const data=new Uint8Array(b-a-(bad==='short'?1:0));
      for(let i=0;i<data.length;i++)data[i]=(a+i-header.length)%251;
      return {arrayBuffer:async()=>data.buffer};
    }
  };
  class Frame{
    constructor(canvas,args){
      this.i=canvas.i;
      this.timestamp=args.timestamp;
      const {us,duration}=clock.at(this.i);
      assert.equal(args.duration,Math.max(1,duration));
      assert.equal(this.timestamp,us);
      stats.frames++;
    }
    close(){assert(!this.released);this.released=true;stats.released++;}
  }
  class Encoder{
    static async isConfigSupported(config){
      stats.checks.push(config.codec);
      return {supported:bad!=='unsupported'&&(vp9||config.codec==='vp8')};
    }
    constructor(callbacks){this.callbacks=callbacks;this.pending=[];}
    get encodeQueueSize(){return this.pending.length;}
    configure(config){stats.config=config;}
    encode(frame,{keyFrame}){
      assert(!frame.released);
      if(bad==='encode')throw Error('Cannot encode');
      this.pending.push([frame,keyFrame]);
    }
    async flush(){
      if(bad==='cancel'){
        controller.abort();
        return new Promise(()=>{});
      }
      if(bad==='codec'){
        this.callbacks.error(Error('Codec failed'));
        return new Promise(()=>{});
      }
      for(const [frame,key] of this.pending.reverse()){
        assert(frame.released);
        if(bad==='missing'&&frame.i===clock.count-1)continue;
        const chunk={timestamp:frame.timestamp,type:key?'key':'delta',byteLength:1,
          copyTo:bytes=>{bytes[0]=frame.i%251;}};
        this.callbacks.output(chunk);
        if(bad==='duplicate')this.callbacks.output(chunk);
      }
      this.pending=[];
    }
    close(){stats.closed++;}
  }
  const options={
    clock,take:{frames,sampleRate:rate,blob},score:'score "Film" {}',Encoder,Frame,signal:controller.signal,
    async paint(i,sample){
      assert.equal(sample,Math.floor(i*rate/60));
      assert(i-stats.packets.length<6,'unbounded paint queue');
      return {i,width:bad==='size'?1280:1920,height:1080};
    },
    progress(done,codec){stats.progress.push([done,codec]);},
    async muxer({codec}){
      stats.codec=codec;
      return {
        async add(i,key,bytes,pcm){
          assert.equal(stats.packets.length,i);
          assert.equal(key,i%120===0);
          assert.deepEqual(bytes,Uint8Array.of(i%251));
          const first=clock.at(i).sample;
          const end=i+1===clock.count?frames:clock.at(i+1).sample;
          assert.equal(pcm.length,6*(end-first));
          for(let j=0;j<pcm.length;j++)assert.equal(pcm[j],(first*6+j)%251);
          await encoded(i);
          stats.packets.push(pcm.length);
        },
        async finish(){stats.finished=true;}
      };
    }
  };
  return {options,stats,controller};
}

test('Cinema interleaves every frame with the original stereo including a one-sample tail',async()=>{
  const {stats,options}=fixture();
  const result=await renderCarbonFilm(options);
  assert.deepEqual(result,{frames:121,codec:'vp9',keyframes:2,peakBatch:6,peakQueue:6,
    audioReads:3,audioFrames:88203});
  assert.equal(stats.codec,'vp9');
  assert.equal(stats.config.framerate,60);
  assert.equal(stats.config.latencyMode,'realtime');
  assert.equal(stats.packets.at(-1),6);
  assert.equal(stats.packets.reduce((a,b)=>a+b),6*options.take.frames);
  assert.deepEqual(stats.progress.at(-1),[121,'vp9']);
  assert.equal(stats.frames,121);
  assert.equal(stats.released,121);
  assert.equal(stats.closed,1);
  assert(stats.finished);
});

test('A stalled writer halts painting and holds one bounded batch until the file catches up',async()=>{
  const gate=Promise.withResolvers(),entered=Promise.withResolvers();
  const {options,stats}=fixture({vp9:false,encoded:async i=>{
    if(!i){entered.resolve();await gate.promise;}
  }});
  const result=renderCarbonFilm(options);
  await entered.promise;
  assert.equal(stats.frames,6);
  assert.equal(stats.released,stats.frames);
  assert.equal(stats.reads.length,1);
  gate.resolve();
  assert.equal((await result).codec,'vp8');
  assert.deepEqual(stats.checks,['vp09.00.41.08','vp8']);
});

test('RF64 export uses the 80-byte header and cancels before reading the rest of a long take',async()=>{
  const {options,stats,controller}=fixture({rate:48000,frames:720000041,encoded:()=>controller.abort()});
  await assert.rejects(renderCarbonFilm(options),{name:'AbortError'});
  assert.deepEqual(stats.reads,[[80,80+48000*6]]);
  assert(!stats.finished);
  assert.equal(stats.closed,1);
});

test('WebCodecs packets reach the bundled Matroska writer with the attached score',async()=>{
  const {options}=fixture({frames:1});
  const parts=[];
  const result=await renderCarbonFilm({...options,muxer:undefined,write:bytes=>parts.push(Buffer.from(bytes))});
  const movie=Buffer.concat(parts);
  assert.equal(result.audioFrames,1);
  assert.equal(movie.readUInt32BE(),0x1a45dfa3);
  assert(movie.includes(Buffer.from('V_VP9')));
  assert(movie.includes(Buffer.from(options.score)));
  assert(movie.includes(Buffer.from([0,1,2,3,4,5])));
});

test('Deferred audience export omits the source and its directory entry on seekable and append-only outputs',async()=>{
  for(const seekable of [true,false]){
    const {options}=fixture({frames:1903});
    const chunks=[];
    await renderCarbonFilm({...options,muxer:undefined,includeScore:false,
      write:bytes=>chunks.push(Buffer.from(bytes)),patch:seekable?(at,b)=>chunks[0].set(b,at):undefined});
    const clean=Buffer.concat(chunks);
    assert(!clean.includes(options.score)&&!clean.includes('Cinema.mleko'));
    assert(!clean.includes(Buffer.from('1941a469','hex')));
    assert(clean.includes(Buffer.from('1f43b675','hex')));
    assert(clean.includes(Buffer.from('1c53bb6b','hex')));
  }
});

test('Cinema rejects broken encoders, missing frames, bad inputs and cancellation without finishing',async()=>{
  for(const [bad,expected] of [
    ['duplicate',/invalid frame/],['missing',/omitted frame/],['encode',/Cannot encode/],
    ['short',/Incomplete stereo/],['size',/1920/],['codec',/Codec failed/],
    ['unsupported',/no supported/],['cancel',{name:'AbortError'}]
  ]){
    const {options,stats}=fixture({bad,frames:1200});
    await assert.rejects(renderCarbonFilm(options),expected);
    assert.equal(stats.closed,bad==='unsupported'?0:1);
    assert.equal(stats.frames,stats.released);
    assert(!stats.finished);
  }
  const {options,stats}=fixture({encoded:()=>{throw Error('Insufficient space');}});
  await assert.rejects(renderCarbonFilm(options),/Insufficient space/);
  assert.equal(stats.closed,1);
  assert(!stats.finished);
});
