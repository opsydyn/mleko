import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const {timbre}=engine.compile(read('Stems.mleko').toString());
assert(timbre.enabled);
const rate=48000,hop=960,length=rate*2;
const zeros=new Float32Array(length);
const tone=(hz,gain)=>Float32Array.from(zeros,(_,i)=>gain*Math.sin(2*Math.PI*i*hz/rate));
const bass=tone(47,.14);
const parts=[
  {left:tone(347,.19),right:zeros},
  {left:zeros,right:tone(1703,.22)},
  {left:bass,right:bass.map(x=>-x)},
  {left:tone(991,.21),right:tone(703,.18)}
];
function source(parts){
  const mix=['left','right'].map(key=>Float32Array.from(zeros,(_,i)=>
    parts.reduce((s,p)=>s+p[key][i],0)));
  return {sampleRate:rate,numberOfChannels:2,length,getChannelData:i=>mix[i]};
}
const mix=source(parts);
const path=Array.from({length:48},(_,i)=>.1+i*.02);
const cuts=path.map((t,i)=>i<32?t+.002*Math.sin(i*.37):t-.34);
const glide=path.map((_,i)=>i<16?5-.25*i:i<27?0:-(i-26)/4);
const peak=(a,b=zeros,sign=1)=>{
  let max=0;
  for(let i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]-sign*b[i]));
  return max;
};
function verify(result,reference){
  assert.equal(result.parts.length,4);
  assert.equal(result.length,reference.length);
  let worst=0;
  for(let c=0;c<reference.length;c++){
    assert.deepEqual(result[c],reference[c]);
    const [a,b,d,h]=result.parts.map(p=>p[c]);
    for(let j=0;j<a.length;j++){
      const error=Math.abs(a[j]+b[j]+d[j]+h[j]-reference[c][j]);
      worst=Math.max(worst,error);
    }
  }
  assert(worst<1e-7,'sum deviation '+worst);
  return worst;
}

test('At unity each projected role keeps its own stereo samples, with and without Timbre comparison',()=>{
  const p=Array.from({length:10},(_,i)=>i*.02);
  const base=engine.stretchDeck(0,mix).render(p);
  assert.equal(base.parts,undefined);
  for(const compare of [false,true]){
    const out=engine.stretchDeck(0,mix).render(p,false,undefined,false,timbre,compare,parts);
    assert.deepEqual(out[0],base[0]);
    assert.deepEqual(out[1],base[1]);
    for(let i=0;i<4;i++){
      const lanes=out.parts[i];
      assert.equal(lanes.length,compare?4:2);
      assert(peak(lanes[0],parts[i].left)<1e-7 && peak(lanes[1],parts[i].right)<1e-7);
      if(compare)assert(peak(lanes[2])===0 && peak(lanes[3])===0);
    }
  }
});

test('Projected roles track the same glides, cuts, WSOLA, bass and formant corrections as the master',t=>{
  const play=(roles,policy=timbre,compare=true)=>
    engine.stretchDeck(0,mix).render(cuts,true,glide,true,policy,compare,roles);
  const out=play(parts);
  const worst=verify(out,play());
  assert(peak(out.parts[0][0])>.1 && peak(out.parts[1][1])>.1);
  assert(peak(out.parts[0][2])>.001 && peak(out.parts[2][2])>.001);
  for(let c=0;c<4;c+=2){
    assert(peak(out.parts[0][c+1])<1e-7 && peak(out.parts[1][c])<1e-7);
    assert(peak(out.parts[2][c],out.parts[2][c+1],-1)<1e-7);
  }
  // Rotate the role order. The final complementary role must match
  // direct projection of that same signal, including the correction.
  const rotated=play([parts[3],parts[0],parts[1],parts[2]]);
  let delta=0;
  for(let i=0;i<4;i++)for(let c=0;c<4;c++){
    delta=Math.max(delta,peak(out.parts[i][c],rotated.parts[(i+1)%4][c]));
  }
  assert(delta<1e-6,'order deviation '+delta);
  const wet=play(parts,timbre,false);
  verify(wet,play(undefined,timbre,false));
  const dry=play(parts,{...timbre,enabled:false},false);
  verify(dry,play(undefined,null,false));
  for(let i=0;i<4;i++)for(let c=0;c<2;c++){
    assert.deepEqual(out.parts[i][c],dry.parts[i][c]);
    const full=out.parts[i][c].map((v,j)=>v+out.parts[i][c+2][j]);
    assert(peak(full,wet.parts[i][c])<2e-7);
  }
  t.diagnostic(JSON.stringify({frames:out[0].length,peakSumError:worst,peakRoleOrderError:delta}));
});

test('An empty component remains silent after stretching, including the complementary fourth role',()=>{
  const silent={left:zeros,right:zeros};
  const p=[0,.02,.04,.06,.08,.1,1.93,1.96,1.99,2.01,0,.02];
  const shifts=[0,0,3,3,3,3,-6,-6,-6,0,0,0];
  for(let i=0;i<4;i++){
    const roles=parts.slice();
    roles[i]=silent;
    const buffer=source(roles);
    const play=layers=>engine.stretchDeck(0,buffer).render(p,false,shifts,false,timbre,true,layers);
    const out=play(roles);
    verify(out,play());
    for(const x of out.parts[i])assert(peak(x)<1e-6,'empty role '+i+' leaked '+peak(x));
  }
});

test('Interleaving users of one workspace, tile splits through zero, growth and reset do not change projection',()=>{
  const render=(v,i=0,n=cuts.length)=>v.render(cuts.slice(i,i+n),true,
    glide.slice(i,i+n),true,timbre,true,parts);
  const reference=render(engine.stretchDeck(0,mix));
  const main=engine.stretchDeck(0,mix),other=engine.stretchDeck(0,mix);
  for(let i=0;i<cuts.length;i+=8){
    const tile=render(main,i,8);
    for(let k=0;k<4;k++)for(let c=0;c<4;c++){
      assert.deepEqual(tile.parts[k][c],reference.parts[k][c].slice(i*hop,(i+8)*hop));
    }
    other.render(path.slice(0,5),false,[6,0,-6,-5,0],false,timbre,true,parts);
    if(i===8)engine.wasm.memory.grow(1);
  }
  main.reset();
  assert.throws(()=>main.render(path,false,glide,true,timbre,true,parts.slice(1)),RangeError);
  assert.throws(()=>main.render(path,false,glide,true,timbre,true,
    [...parts.slice(0,3),{left:zeros,right:zeros.subarray(1)}]),RangeError);
  assert.deepEqual(render(main),reference);
});
