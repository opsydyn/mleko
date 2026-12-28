import test from 'node:test';
import assert from 'node:assert/strict';
import {openCarbonPages} from '../src/carbon-pages.mjs';

// A sparse WAV fixture. Requests use real byte offsets, including RF64
// offsets beyond 4 GiB, without allocating a file-sized PCM array.
function wave({frames=13,channels=2,bits=16,format=1,rate=48000,extended=false,
               large=false,odd=false,truncate=0,sample=(i,c)=>((i+c)%17)-8}={}){
  const stride=channels*bits/8,size=frames*stride;
  const header=Buffer.alloc(44+(extended?24:0)+(large?36:0)+(odd?12:0));
  header.write(large?'RF64':'RIFF');
  header.writeUInt32LE(large?0xffffffff:header.length+size-8,4);
  header.write('WAVE',8);
  let p=12;
  function chunk(name,bytes){
    header.write(name,p);header.writeUInt32LE(bytes,p+4);p+=8;
  }
  if(large){
    chunk('ds64',28);
    header.writeBigUInt64LE(BigInt(header.length+size-8),p);
    header.writeBigUInt64LE(BigInt(size),p+8);
    header.writeBigUInt64LE(BigInt(frames),p+16);p+=28;
  }
  if(odd){chunk('JUNK',3);p+=4;}
  chunk('fmt ',extended?40:16);
  header.writeUInt16LE(extended?65534:format,p);
  header.writeUInt16LE(channels,p+2);
  header.writeUInt32LE(rate,p+4);header.writeUInt32LE(rate*stride,p+8);
  header.writeUInt16LE(stride,p+12);header.writeUInt16LE(bits,p+14);p+=16;
  if(extended){
    header.writeUInt16LE(22,p);header.writeUInt16LE(bits,p+2);
    header.writeUInt32LE(channels===2?3:4,p+4);header.writeUInt32LE(format,p+8);
    Buffer.from('00001000800000aa00389b71','hex').copy(header,p+12);p+=24;
  }
  chunk('data',large?0xffffffff:size);
  const file={size:p+size-truncate,header,reads:[],slice(start,end){
    end=Math.min(file.size,end);
    const bytes=()=>{
      const output=Buffer.alloc(end-start);
      if(start<p)header.copy(output,0,start,end);
      if(start>=p)file.reads.push([start,end]);
      for(let pos=Math.max(start,p);pos+bits/8<=end;pos+=bits/8){
        const index=(pos-p)/(bits/8);
        const v=sample(Math.floor(index/channels),index%channels);
        if(format===3)output.writeFloatLE(v,pos-start);
        else output.writeIntLE(v,pos-start,bits/8);
      }
      return output.buffer;
    };
    return {size:end-start,bytes,async arrayBuffer(){return bytes();}};
  }};
  return file;
}
const options={force:true,readNow:slice=>slice.bytes()};

test('Paged WAV decodes signed PCM, extensible float and odd-size chunks into bounded channel windows',async()=>{
  for(const [bits,format,channels,extended] of [[16,1,1,false],[24,1,2,true],[32,1,2,false],[32,3,2,true]]){
    const scale=2**(bits-1);
    const values=format===3?[NaN,-.124,Infinity,-Infinity,1.3,-1.7,0]:[-scale,-scale+1,-1,0,1,scale-1,1024];
    const frames=values.length;
    const pages=await openCarbonPages(wave({bits,format,channels,frames,extended,odd:true,
      sample:(i,c)=>values[c?frames-i-1:i]}),options);
    assert.equal(pages.length,frames);assert.equal(pages.duration,frames/48000);
    assert.equal(pages.sampleRate,48000);assert.equal(pages.numberOfChannels,channels);
    assert.equal(pages.streamed,true);assert.equal(pages.pcmBytes,0);
    await pages.prefetch(-2,frames+5);
    const expected=Float32Array.from(values,v=>format===1?v/scale:Number.isFinite(v)?v:0);
    for(let i=0;i<channels;i++){
      const ref=i?expected.slice().reverse():expected,plane=pages.getChannelData(i);
      assert.equal(plane.length,frames);
      assert.deepEqual(plane.subarray(),ref);
      assert.deepEqual(plane.subarray(-3,frames+1),ref.subarray(-3));
      assert.deepEqual(plane.subarray(-300,-1),ref.subarray(0,-1));
      assert.equal(plane.subarray(2,1).length,0);
    }
    assert.equal(pages.pcmBytes,frames*channels*4);
    assert.equal(pages.cacheInfo.misses,0);
  }
});

test('Page requests coalesce, touch LRU entries and release old PCM on seeks',async()=>{
  const frames=96000,tail=17;
  const file=wave({channels:1,frames:9*frames+tail});
  const pages=await openCarbonPages(file,options),source=pages.getChannelData(0);
  await Promise.all([pages.prefetch(0,frames),pages.prefetch(10,frames-12),pages.prefetch(frames-3,6)]);
  assert.equal(pages.cacheInfo.fetched,2);
  assert.equal(file.reads.length,2);
  const ref=(at,n)=>Float32Array.from({length:n},(_,i)=>((at+i)%17-8)/32768);
  assert.deepEqual(source.subarray(frames-3,frames+3),ref(frames-3,6));
  await pages.prefetch(2*frames,6*frames);
  assert.equal(pages.cacheInfo.capacity,8);
  assert.equal(pages.pcmBytes,8*frames*4);
  assert.deepEqual(source.subarray(0,1),ref(0,1));
  await pages.prefetch(8*frames,2*frames);
  assert.equal(pages.pcmBytes,(7*frames+tail)*4);
  assert.deepEqual(source.subarray(-tail),ref(9*frames,tail));
  assert.deepEqual(source.subarray(0,1),ref(0,1));
  assert.equal(pages.cacheInfo.misses,0);
  assert.deepEqual(source.subarray(frames,frames+2),ref(frames,2));
  assert.equal(pages.cacheInfo.misses,1);
  assert.equal(pages.cacheInfo.size,pages.cacheInfo.capacity);
  assert(pages.pcmBytes<=8*frames*4);
  assert(file.reads.every(([a,b])=>b-a<=frames*2));
});

test('RF64 permits an unaligned seek beyond 4 GiB with only the final page resident',async()=>{
  const frames=2**30+31;
  const file=wave({large:true,frames,channels:2,sample:(i,c)=>i===frames-1?c?-32768:16384:0});
  const pages=await openCarbonPages(file,{readNow:()=>assert.fail('unprimed read')});
  assert.equal(pages.length,frames);
  await pages.prefetch(frames-1,100);
  assert.equal(pages.getChannelData(0).subarray(-1)[0],.5);
  assert.equal(pages.getChannelData(1).subarray(-1)[0],-1);
  assert.equal(file.reads.length,1);
  assert(file.reads[0][1]>2**32);
  assert.equal(pages.pcmBytes,(frames%96000)*8);
});

test('A pending read can be satisfied by an immediate seek, and failed reads are retried',async()=>{
  const file=wave({frames:96020,channels:1});
  const slice=file.slice.bind(file);
  let release,fail=true;
  file.slice=(start,end)=>{
    const part=slice(start,end);
    if(start===44)part.arrayBuffer=()=>new Promise(resolve=>{release=()=>resolve(part.bytes());});
    if(start>44&&fail)part.arrayBuffer=async()=>{fail=false;throw Error('interrupted');};
    return part;
  };
  const pages=await openCarbonPages(file,options),source=pages.getChannelData(0);
  const queued=pages.prefetch(0,100);
  assert.equal(source.subarray(0,2)[0],-8/32768);
  release();
  await queued;
  assert.equal(pages.cacheInfo.misses,1);
  assert.equal(pages.pcmBytes,96000*4);
  await assert.rejects(pages.prefetch(96000,20),/interrupted/);
  await pages.prefetch(96000,20);
  assert.equal(pages.pcmBytes,96020*4);
});

test('Short, unsupported and malformed inputs fall through to the normal decoder',async()=>{
  const short=wave({frames:48000*45-1});
  assert.equal(await openCarbonPages(short,{readNow:options.readNow}),undefined);
  assert.equal(short.reads.length,0);
  const long=wave({frames:48000*45,channels:1});
  assert.equal((await openCarbonPages(long,{readNow:options.readNow})).length,48000*45);
  const badHeader=wave();badHeader.header.write('OggS');
  const badStride=wave();badStride.header.writeUInt16LE(1,32);
  const badLength=wave();badLength.header.writeUInt32LE(7,40);
  const badBits=wave({extended:true});badBits.header.writeUInt16LE(15,38);
  const badSize=wave({extended:true});badSize.header.writeUInt16LE(21,36);
  const badGuid=wave({extended:true});badGuid.header[59]^=1;
  for(const file of [undefined,{size:10},badHeader,badStride,badLength,badBits,badSize,badGuid,wave({rate:44100}),
      wave({format:6}),wave({bits:8}),wave({channels:4}),wave({truncate:1}),wave({frames:0})])
    assert.equal(await openCarbonPages(file,options),undefined);
});
