// node --expose-gc tests/conductor-memory.mjs ../mleko-prism-carbon-selector
// The reference argument points at the unpacked approved selector kit.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';

if(!global.gc)throw Error('Run Node with --expose-gc to collect unreachable arrays between measurements');
const root=fileURLToPath(new URL('../',import.meta.url));
const reference=resolve(process.argv[2]??resolve(root,'../mleko-prism-carbon-selector'));
assert.notEqual(reference,resolve(root));
const digest=data=>createHash('sha256').update(data).digest('hex');
const seconds=180,sampleRate=48000,n=seconds*sampleRate;
const source=[new Float32Array(n),new Float32Array(n)];
// Deterministic channel-dependent test signals. No decoder, browser or device.
let seed=7139;
for(let i=0;i<n;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const noise=(seed/4294967296-.5)*(i%17009<1024?.25:.03);
  const common=.1*Math.sin(i*.0073)+noise;
  source[0][i]=common+.07*Math.sin(i*.03);
  source[1][i]=common-.09*Math.sin(i*.067);
}
const buffer={sampleRate,length:n,numberOfChannels:2,getChannelData:lane=>source[lane]};
const sourceBytes=source[0].byteLength+source[1].byteLength;
function footprint(){
  global.gc();
  global.gc();
  return process.memoryUsage().arrayBuffers;
}

async function measure(base,title){
  const read=file=>readFileSync(resolve(base,file));
  const {makeEngine}=await import(pathToFileURL(resolve(base,'src/engine.mjs')));
  const binary=read('dist/mleko.wasm');
  const engine=await makeEngine(binary,{events:[],kicks:[]});
  const before=footprint();
  const split=await engine.splitDeck(0,buffer);
  const postGCArrayBufferDelta=footprint()-before;
  // Count each concrete channel once without forcing the compatibility
  // getters. This is the steady-state PCM figure, before WAV encoding.
  const channels=new Set();
  for(const part of split.parts)for(const side of ['left','right']){
    const data=Object.getOwnPropertyDescriptor(part,side)?.value;
    if(data)channels.add(data);
  }
  const stemBytes=[...channels].reduce((sum,c)=>sum+c.byteLength,0);
  const envelopeBytes=split.levels.byteLength;
  const pcmBytes=sourceBytes+stemBytes;
  const memory={sourceBytes,stemBytes,envelopeBytes,pcmBytes,
    storedChannels:channels.size,postGCArrayBufferDelta};
  console.log(title,memory);
  const wavSHA256=[];
  // Run the actual host export function. Replace only the download target.
  let blob;
  const exportStem=runInNewContext(read('src/carbon-stems.js').toString()+'\nexportStem',{
    decks:[{name:'Calibration',buffer,split}],Blob,performance,
    document:{createElement:()=>({click(){}})},notify:assert.fail,
    URL:{createObjectURL:b=>{blob=b;return 'blob:probe';}},
    setTimeout:(callback,delay)=>{if(delay===0)setTimeout(callback,0);}
  });
  const sum=new Float64Array(2*n);
  for(let role=0;role<4;role++){
    blob=null;
    await exportStem(0,role);
    assert.equal(blob.size,n*8+56);
    const contents=await blob.arrayBuffer();
    wavSHA256.push(digest(new Uint8Array(contents)));
    const header=new DataView(contents);
    assert.equal(header.getUint16(20,true),3);
    assert.equal(header.getUint16(22,true),2);
    assert.equal(header.getUint32(24,true),sampleRate);
    assert.equal(header.getUint32(52,true),n*8);
    for(let j=0;j<sum.length;j++)sum[j]+=header.getFloat32(56+j*4,true);
  }
  let peakError=0;
  for(let i=0;i<n;i++)peakError=Math.max(peakError,
    Math.abs(source[0][i]-sum[2*i]),Math.abs(source[1][i]-sum[2*i+1]));
  assert(peakError<1e-7);
  if(split.memory)assert.equal(split.memory.stemBytes,stemBytes,'export expanded the residual');
  return {wasmSHA256:digest(binary),memory,wavSHA256,peakError,envelopeSHA256:digest(split.levels)};
}

const baseline=await measure(reference,'Selector');
const current=await measure(root,'Phase 3');
assert.equal(current.wasmSHA256,baseline.wasmSHA256);
assert.deepEqual(current.wavSHA256,baseline.wavSHA256);
assert.equal(current.envelopeSHA256,baseline.envelopeSHA256);
assert.equal(baseline.memory.stemBytes,4*sourceBytes);
assert.equal(current.memory.stemBytes,3*sourceBytes);
const savedBytes=baseline.memory.pcmBytes-current.memory.pcmBytes;
const report={
  seconds,sampleRate,channels:2,frames:n,node:process.version,
  measurement:'One synthetic stereo deck. PCM includes the decoded source and retained separated channels. The GC delta is a separate Node ArrayBuffer estimate relative to the already allocated source. Excludes browser decode and Web Audio costs. Export and reconstruction buffers are created after both PCM byte counts for each deck.',
  baseline,current,savedBytes,savedPCMPercent:savedBytes*100/baseline.memory.pcmBytes,
  allFourWavsIdentical:true,allEnvelopesIdentical:true
};
mkdirSync(resolve(root,'evidence'),{recursive:true});
writeFileSync(resolve(root,'evidence/conductor-memory.json'),JSON.stringify(report,null,2)+'\n');
console.log('Identical WAVs and envelopes. Saved PCM bytes',savedBytes,'Peak error',current.peakError);
