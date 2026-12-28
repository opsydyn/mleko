"""Check the real take reader, monitoring graph and phones matrix using offline PCM."""
import base64
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
files = ['dist/mleko.wasm'] + ['src/carbon-' + n + '.mjs' for n in ('transport', 'phones', 'duplex', 'sync')]
report = dict(sha256={name: hashlib.sha256((root / name).read_bytes()).hexdigest() for name in files})
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which("chromium"), args=['--mute-audio']) as browser:
    report["chromium"] = browser.version
    page = browser.new_page(offline=True)
    page.add_script_tag(content='\n'.join((root / f).read_text() for f in files[1:]).replace('export function ', 'function '))
    report.update(page.evaluate("""async raw=>{
      const {instance:{exports:wasm}}=await WebAssembly.instantiate(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),{});
      wasm.__wasm_call_ctors?.();
      const clock=createCarbonSync(wasm,(Type,size)=>{
        const ptr=wasm.blood_alloc(size*Type.BYTES_PER_ELEMENT,16)>>>0;
        return {size,ptr,get view(){return new Type(wasm.memory.buffer,ptr,size)}};
      },()=>{});
      const assert=(ok,message)=>{if(!ok)throw Error(message);};
      const blank=n=>new Float32Array(n);
      const delta=(got,expected)=>{
        let max=0,frame=-1;
        assert(got.length===expected.length,'length');
        for(let i=0;i<got.length;i++){
          const err=Math.abs(got[i]-expected[i]);
          if(err>max){max=err;frame=i;}
        }
        return {max,frame};
      };
      // Force exact edge values, intermediate levels and opposing stereo
      // polarities, including at the internal half-second read boundaries.
      function fixture(rate,origin,resample,alias){
        const frames=rate*1.5+origin;
        const pcm=new Uint8Array(frames*6);
        const channels=[blank(frames),blank(frames)];
        for(let side=0;side<2;side++)for(let i=0;i<frames;i++){
          const value=resample?Math.round(.7*8388608*Math.cos((i-origin)*2*Math.PI*(alias?30000:271+136*side)/rate)):
            (i+side)%1007===0?-8388608:(i+side)%1007===1?8388607:((i*(489+side*11111))%16777216)-8388608;
          channels[side][i]=value/8388608;
          for(let j=0;j<3;j++)pcm[i*6+3*side+j]=value>>(8*j);
        }
        return {blob:new Blob([clock.wavHeader(frames,rate),pcm]),sampleRate:rate,frames,channels};
      }
      async function render(rate,device,{trim=1,muted=false,master=.72,mode='main',phones=1,
                                         blend=0,pfl=false,origin=777,alias=false}={}){
        const n=device*2, quad=mode==='four', ctx=new OfflineAudioContext(quad?4:2,n,device);
        const output=createCarbonOutput(ctx), matrix=createCarbonPhones(ctx,output);
        output.master.gain.value=master;
        output.monitorOutput.set({level:trim,muted});
        matrix.configure({mode,pfl:[pfl,false],level:phones,blend});
        if(pfl){
          const p=ctx.createBufferSource();
          p.buffer=ctx.createBuffer(2,n,device);
          p.buffer.getChannelData(0).fill(.25);
          p.buffer.getChannelData(1).fill(-.25);
          matrix.connect(0,p);
          p.start(0);
        }
        const take=fixture(rate,origin,device!==rate,alias), anchor=Math.round(.065*device);
        const target=[blank(n),blank(n)];
        const context={sampleRate:device,get currentTime(){return ctx.currentTime;},resume:async()=>{},
          createBufferSource:()=>ctx.createBufferSource(),createBuffer:(...args)=>ctx.createBuffer(...args)};
        const player=createDuplexPlayback(context,output.playback,clock,take,()=>{});
        await player.play(origin);
        assert(player.frame()===origin,'frame clock at launch');
        if(rate===device)for(let side=0;side<2;side++)
          target[side].set(take.channels[side].subarray(origin),anchor);
        const buffer=await ctx.startRendering();
        player?.stop();
        return {out:Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c)),target};
      }
      const result={matching:[],converted:[]};
      for(const rate of [44100,48000,96000]){
        let worst=0;
        for(const master of [0,.72,1]){
          const {out,target}=await render(rate,rate,{master});
          for(const [side,data] of out.entries()){
            const {max,frame}=delta(data,target[side]);
            assert(max===0,'changed PCM '+[rate,master,side,frame,max]);
            worst=Math.max(worst,max);
          }
        }
        result.matching.push({rate,frames:1.5*rate,masterGains:[0,.72,1],maxSampleError:worst});
      }
      for(const [rate,device,alias=false] of [[44100,48000],[48000,44100],[48000,96000],[96000,44100],[96000,48000,true]]){
        const {out}=await render(rate,device,{alias});
        const anchor=Math.round(.065*device),end=anchor+device*1.5;
        const errors=out.map((data,c)=>{
          assert(data.slice(0,anchor).every(x=>x===0)&&data.slice(end).every(x=>x===0),'device duration');
          const mid=data.slice(anchor+128,end-128);
          const reference=mid.map((_,i)=>alias?0:.7*Math.cos((i+128)*2*Math.PI*(271+136*c)/device));
          // Exclude the zero-padded start and stop. Compare every interior
          // sample, including both joins, with the analytical test signal.
          const {max}=delta(mid,reference);
          assert(max<.00002,'resampling or alias rejection '+[rate,device,alias,c,max]);
          return max;
        });
        result.converted.push({rate,device,alias,maxSampleError:Math.max(...errors)});
      }
      const test=options=>render(48000,48000,{mode:'four',pfl:true,...options});
      const {out:trimmed,target}=await test({trim:.25});
      const {out:muted}=await test({muted:true});
      const {out:privateOnly}=await test({trim:0});
      const {out:phonesRef}=await test({trim:.25,blend:1,phones:.5});
      const {out:zeroPhones}=await test({phones:0});
      for(let side=0;side<2;side++){
        assert(delta(trimmed[side],target[side].map(x=>x*.25)).max===0,'monitor trim');
        assert(muted[side].every(x=>x===0)&&muted[side+2].every(x=>x===0),'all-out mute');
        assert(privateOnly[side].every(x=>x===0),'monitor silence');
        assert(trimmed[side+2].some(x=>x!==0)&&delta(trimmed[side+2],privateOnly[side+2]).max===0,'PFL independence');
        assert(delta(phonesRef[side+2],target[side].map(x=>x*.5)).max===0,'cue reference');
        assert(zeroPhones[side+2].every(x=>x===0),'silent phones');
      }
      result.routing='trim, PFL, reference, headphone gain and all-channel mute passed';
      // Observe a copy of the actual recorder tap on channels 3 and 4.
      async function printTap(patch){
        const ctx=new OfflineAudioContext(4,24000,48000),output=createCarbonOutput(ctx);
        ctx.destination.channelInterpretation='discrete';
        createCarbonPhones(ctx,output);
        const split=ctx.createChannelSplitter(2),print=ctx.createChannelMerger(4);
        output.ceiling.connect(split);
        for(let i=0;i<2;i++)split.connect(print,i,i+2);
        print.connect(ctx.destination);
        output.monitorOutput.set(patch);
        const p=ctx.createBufferSource();
        p.buffer=ctx.createBuffer(2,24000,48000);
        p.buffer.getChannelData(0).fill(.25);
        p.buffer.getChannelData(1).fill(-.35);
        p.connect(output.master);p.start();
        const data=await ctx.startRendering();
        return [0,1,2,3].map(i=>data.getChannelData(i));
      }
      const live=await printTap({}),cut=await printTap({muted:true,level:.2});
      for(let c=0;c<2;c++){
        assert(live[c].some(x=>x!==0)&&cut[c].every(x=>x===0),'main safety gate');
        assert(delta(live[c],live[c+2]).max===0,'live reference');
        assert(delta(live[c+2],cut[c+2]).max===0,'printed signal changed with mute');
      }
      result.printedMaxError=0;
      return result;
    }""", base64.b64encode((root / files[0]).read_bytes()).decode()))
print(json.dumps(report,indent=2))
