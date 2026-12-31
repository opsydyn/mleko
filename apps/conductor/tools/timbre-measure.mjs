import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {makeEngine} from '../src/engine.mjs';
import {rate,hop,buffer,vowel,amplitude,centroids,targets,error} from './timbre-probes.mjs';
const root=new URL('../',import.meta.url),out=new URL('evidence/',root);
mkdirSync(out,{recursive:true});
const read=name=>readFileSync(new URL(name,root));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const {timbre}=engine.compile(read('Timbre.mleko').toString());
assert(timbre.enabled);
const dry={...timbre,enabled:false};
const count=128;
const fixed=Array.from({length:count},(_,i)=>.1+i*hop/rate);
const formants=[],clips=[];
function measure(src,shift,path=fixed){
  const voice=engine.stretchDeck(0,buffer(src));
  return [dry,timbre].map(policy=>{
    voice.reset();
    const [samples]=voice.render(path,false,Array(count).fill(shift),false,policy);
    assert(samples.every(Number.isFinite));
    return samples;
  });
}
function wav(samples){
  const n=2*samples.length,b=Buffer.alloc(44+n);
  b.write('RIFF');b.writeUInt32LE(n+36,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(2*rate,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40);
  samples.forEach((v,i)=>{
    // Identical 10 ms endpoint fades, no per-side normalisation.
    const g=Math.min(1,i/480,(samples.length-1-i)/480);
    assert(Math.abs(v)<1);
    b.writeInt16LE(Math.round(v*g*32767),44+2*i);
  });
  return b;
}
function audition(id,name,detail,pair){
  const clip={name,detail};
  ['dry','wet'].forEach((side,i)=>{
    clip[side]='timbre-'+id+'-'+side+'.wav';
    writeFileSync(new URL(clip[side],out),wav(pair[i]));
  });
  clips.push(clip);
}
for(const f0 of [96,145]){
  const src=vowel(f0);
  for(const shift of [-5,-3,3,5]){
    const pair=measure(src,shift),hz=f0*2**(shift/12);
    const [dry,wet]=pair.map(x=>centroids(x,hz));
    const dryError=error(dry),wetError=error(wet);
    assert(wetError<dryError*.86);
    formants.push({f0,shift,dry,wet,dryError,wetError});
    console.log(f0,shift,dryError.toFixed(2),'→',wetError.toFixed(2),'Hz');
    if(f0===96&&shift===3 || f0===145&&shift===-3){
      const sign=shift>0?'+3':'−3';
      audition('vowel-'+f0,'Vowel · '+sign+' st',f0+' Hz source shifted to '+hz.toFixed(1)+' Hz. Listen for a change in vowel colour while the pitch holds.',pair);
    }
  }
}

const hz=70,target=.1125,shift=-6;
const mixed=Float32Array.from({length:4*rate},(_,i)=>{
  const t=2*Math.PI*i/rate;
  return target*Math.sin(hz*t)+.4*Math.sin(997*t)+.2*Math.sin(347*t);
});
const ramp=fixed.map((_,i)=>i*hop*(.75+.65*i/(2*count))/rate);
const pair=measure(mixed,shift,ramp);
const levels=pair.map(x=>amplitude(x,hz*2**(shift/12)));
const bass={hz,shift,target,dry:levels[0],wet:levels[1]};
assert(bass.wet>.8*target && bass.dry<.55*target);
audition('bass','Sub bass · −6 st','70 Hz under two louder tones. Speed rises from 0.75× to 1.4×. Listen for the steady 49.5 Hz component on headphones or full-range speakers.',pair);
const mean=k=>formants.reduce((s,t)=>s+t[k],0)/formants.length;
const summary={dryError:mean('dryError'),wetError:mean('wetError'),improvement:1-mean('wetError')/mean('dryError')};
console.log(summary,bass);
writeFileSync(new URL('timbre-dsp.json',out),JSON.stringify({targets,formants,bass,clips,timbre,summary},null,2)+'\n');
