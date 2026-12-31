"""Compare recorded synthetic PCM with browser output and an independent WAV decoder."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--source',action='store_true',help='exercise the source module without writing release evidence')
parser.add_argument('--file',action='store_true',help='exercise standalone file-origin AudioWorklets')
args=parser.parse_args()
if not args.source:
    player=(root/'dist/Carbon-Take.html').read_bytes()
    packed=player.decode()
scripts=[]
for stem,name in [('recorder','createCarbonRecorder'),('meter','createCarbonMeter')]:
    declaration=(root/f'src/carbon-{stem}.mjs').read_text().split('export ',1)[1].strip()
    if not args.source:
        start=packed.index('function '+name+'(')
        assert packed[start:start+len(declaration)]==declaration, 'Rebuild the offline player'
        declaration=packed[start:start+len(declaration)]
    scripts.append(declaration)
errors=[]
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    page=browser.new_page(offline=True)
    page.on('pageerror',lambda e:errors.append(str(e)))
    url='https://conductor.test/take-render'
    page.on('request',lambda r: errors.append(r.url[:80]) if r.url.startswith('http') and r.url!=url else None)
    page.route(url,lambda r:r.fulfill(body='<!doctype html>',content_type='text/html'))
    page.goto((root/'src/carbon-recorder.mjs').as_uri() if args.file else url)
    page.add_script_tag(content='\n'.join(scripts))
    report=page.evaluate(r"""async ()=>{
      const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      const check=(ok,text,extra)=>{if(!ok)throw Error(text+' '+JSON.stringify(extra));};
      async function inspect(take){
        const b=new DataView(await take.blob.arrayBuffer());
        const tag=i=>String.fromCharCode(...new Uint8Array(b.buffer,i,4));
        const u16=i=>b.getUint16(i,true),u32=i=>b.getUint32(i,true);
        check(tag(0)==='RIFF'&&tag(8)==='WAVE'&&tag(12)==='fmt '&&tag(36)==='data','wav tags');
        check(b.byteLength===44+take.frames*6&&u32(4)===b.byteLength-8&&u32(40)===take.frames*6,'wav length');
        check(u32(16)===16&&u16(20)===1&&u16(22)===2&&u16(34)===24&&u16(32)===6,'wav format');
        check(u32(24)===take.sampleRate&&u32(28)===take.sampleRate*6&&take.blob.type==='audio/wav','wav rate');
        return (i,c)=>{
          const p=44+6*i+3*c;
          return (b.getUint16(p,true)+(b.getInt8(p+2)<<16))/8388608;
        };
      }
      function fill(buffer){
        for(let c=0;c<buffer.numberOfChannels;c++){
          const x=buffer.getChannelData(c);
          let seed=c+17;
          for(let i=0;i<x.length;i++){
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            x[i]=(seed/2147483648-1)*.76;
          }
          x[0]=c?-.5:.5;
          x[x.length-1]=c?.5:-.5;
        }
      }
      async function offline(rate,mono){
        const n=rate+337;
        const ctx=new OfflineAudioContext(2,n,rate);
        const master=ctx.createBufferSource();
        master.buffer=ctx.createBuffer(mono?1:2,n-237,rate);
        fill(master.buffer);
        master.connect(ctx.destination);
        const meter=createCarbonMeter(ctx,master);
        let automatic;
        const r=createCarbonRecorder(ctx,master,take=>{if(take)automatic=take;});
        await Promise.all([r.start(),meter.ready]);
        master.start();
        const native=await ctx.startRendering();
        const take=await r.stop();
        check(take.frames===n&&r.state.mode==='worklet','offline length',r.state);
        const sample=await inspect(take);
        let maximum=0,tapError=0;
        for(let c=0;c<2;c++){
          const audio=native.getChannelData(c);
          const original=master.buffer.getChannelData(mono?0:c);
          for(let i=0;i<n;i++){
            maximum=Math.max(maximum,Math.abs(sample(i,c)-audio[i]));
            tapError=Math.max(tapError,Math.abs((original[i]??0)-audio[i]));
          }
        }
        check(maximum<=.5/8388608&&tapError===0,'pcm mismatch',{rate,mono,maximum,tapError});
        await sleep(40);
        check(meter.read().mode==='worklet'&&meter.read().hold[0]>-30,'meter interrupted',meter.read());
        check(r.clear()&&r.state.status==='idle'&&!r.state.frames,'clear',r.state);
        r.dispose();meter.dispose();
        return {rate,mono,frames:n,channels:2,maximum,tapError,bytes:take.blob.size};
      }
      async function live(){
        const rate=48000;
        const ctx=new AudioContext({sampleRate:rate});
        const master=ctx.createGain(),muted=ctx.createGain();
        muted.gain.value=0;
        master.connect(muted).connect(ctx.destination);
        const meter=createCarbonMeter(ctx,master);
        const recorder=createCarbonRecorder(ctx,master);
        const measured=[];
        try{
          for(let j=0;j<2;j++){
            const src=ctx.createBufferSource();
            src.buffer=ctx.createBuffer(2,rate*.75+17,rate);
            fill(src.buffer);src.connect(master);
            await Promise.all([recorder.start(),meter.ready]);
            check(recorder.state.mode==='worklet','unexpected capture path',recorder.state);
            const onset=ctx.currentTime+.16;
            src.start(onset);
            const block=480;
            const t=performance.now();
            while(performance.now()-t<block){}
            if(block)check(ctx.currentTime>onset+.06,'stall did not overlap recording');
            while(ctx.currentTime<onset+1.03)await sleep(25);
            const [take,duplicate]=await Promise.all([recorder.stop(),recorder.stop()]);
            check(duplicate===take&&take.mode===recorder.state.mode,'idempotent stop');
            const sample=await inspect(take);
            let first=0,error=0;
            while(first<take.frames&&sample(first,0)===0)first++;
            check(first+src.buffer.length<take.frames,'missing input tail',{first,n:src.buffer.length,take:take.frames});
            for(let c=0;c<2;c++){
              const actual=src.buffer.getChannelData(c);
              for(let i=0;i<take.frames;i++)error=Math.max(error,Math.abs((actual[i-first]??0)-sample(i,c)));
            }
            check(error<=.5/8388608,'missing or repeated samples',{error,first});
            measured.push({mode:take.mode,frames:take.frames,inputFrames:src.buffer.length,maximum:error,blockedMs:block});
          }
          return measured;
        }finally{recorder.dispose();meter.dispose();await ctx.close();}
      }
      const renders=[];
      for(const [rate,mono] of [[44100,true],[48000,false],[96000,false]])renders.push(await offline(rate,mono));
      const liveRenders=await live();
      const unavailable=createCarbonRecorder({sampleRate:48000,state:'running'},{});
      let message;
      try{await unavailable.start();}catch(e){message=e.message;}
      check(unavailable.state.status==='error'&&message.includes('AudioWorklet'),'unsupported mode');
      unavailable.dispose();
      return {renders,live:liveRenders,unsupported:message};
    }""")
    report.update(errors=errors,chromium=browser.version)
assert not errors, errors
if not args.source:
    report['playerSHA256']=hashlib.sha256(player).hexdigest()
    (root/'evidence').mkdir(exist_ok=True)
    (root/'evidence/conductor-take-recorder.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report,indent=2))
