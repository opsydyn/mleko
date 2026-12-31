"""Exercise the packed stereo programme meter in a local file with networking off."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

from playwright.sync_api import Error, sync_playwright

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--source', action='store_true', help='Check the module before packing, without writing evidence')
args = parser.parse_args()
module = root / 'src/carbon-meter.mjs'
declaration = module.read_text().split('export ', 1)[1].strip()
if not args.source:
    player = (root / 'dist/Carbon-Cue.html').read_bytes()
    html = player.decode()
    start = html.index('function createCarbonMeter(')
    assert html[start:start + len(declaration)] == declaration, 'Rebuild Carbon-Cue.html before testing'
    declaration = html[start:start + len(declaration)]

errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    fixture = 'https://conductor.test/meter'
    page.on('request', lambda r: errors.append(r.url[:80]) if r.url.startswith('http') and r.url != fixture else None)
    # Keep file:// security and Blob URL semantics without starting the UI.
    try:
        page.goto(module.as_uri())
        origin = 'file'
    except Error as error:
        if 'ERR_BLOCKED_BY_ADMINISTRATOR' not in str(error):
            raise
        page.route(fixture, lambda route: route.fulfill(body='<!doctype html>', content_type='text/html'))
        page.goto(fixture)
        origin = 'offline fixture (file URL blocked by browser policy)'
    page.add_script_tag(content=declaration)
    report = page.evaluate(r"""async ()=>{
      const rate=48000;
      const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      function check(pass,name,data){if(!pass)throw Error(name+' '+JSON.stringify(data));}
      async function render(kind){
        const fallback=kind==='analyser',tail=kind==='tail';
        const frames=rate*(fallback ? .8 : 3.2);
        const ctx=new OfflineAudioContext(2,frames,rate);
        const source=ctx.createBufferSource(),length=tail ? rate*.4 : frames;
        source.buffer=ctx.createBuffer(2,length,rate);
        const l=source.buffer.getChannelData(0),r=source.buffer.getChannelData(1);
        for(let i=0;i<length;i++){
          const tone=Math.sin(2*Math.PI*i/48);
          l[i]=kind==='overs'?(i%4<2?.8:-.8):.5*tone;
          r[i]=kind==='overs'?0:-.25*tone;
        }
        source.connect(ctx.destination);
        const clock=fallback?{
          sampleRate:rate,get currentTime(){return ctx.currentTime;},
          createChannelSplitter:ctx.createChannelSplitter.bind(ctx),
          createAnalyser:ctx.createAnalyser.bind(ctx)
        }:ctx;
        const meter=createCarbonMeter(clock,source);
        // Racing mounts must register one processor and dispose only their tap.
        const other=createCarbonMeter(clock,source);
        await Promise.all([meter.ready,other.ready]);
        const mode=fallback?'analyser':'worklet';
        check(other.read().mode===mode,'concurrent mount',other.read());
        other.dispose();other.dispose();
        check(meter.read().mode===mode,'unexpected mode',meter.read());
        source.start();
        const checkpoints=[];
        if(fallback){
          for(let i=1;i<8;i++)checkpoints.push(ctx.suspend(i*.1).then(()=>{
            meter.read();
            return ctx.resume();
          }));
        }
        const out=await ctx.startRendering();
        await Promise.all(checkpoints);
        // Allow delivery of the last worklet summaries before reading them.
        await sleep(80);
        const measured=meter.read();
        meter.reset();
        const cleared=meter.read();
        meter.dispose();
        check(cleared.hold.every(x=>x===-120)&&cleared.clips===0,'reset',cleared);
        let error=0;
        for(let k=0;k<2;k++){
          const x=source.buffer.getChannelData(k),y=out.getChannelData(k);
          for(let i=0;i<frames;i++)error=Math.max(error,Math.abs((x[i]??0)-y[i]));
        }
        check(error===0,'tap changed programme PCM',error);
        check(measured.mode===mode,'meter processor failed',measured);
        const near=(value,target,tolerance=.01)=>Math.abs(value-target)<=tolerance;
        if(kind==='overs'){
          check(near(measured.peak[0],-1.9382)&&near(measured.truePeak[0],1.0721,.25)
            &&measured.hold[0]>0&&measured.clips>0&&measured.hold[1]===-120,'inter-sample overs',measured);
        }else if(tail){
          check(measured.hold[0]>-6.1&&measured.peak[0]===-120&&measured.momentary===-120
            &&near(measured.shortTerm,-19.82,.1),'silence after source end',measured);
        }else{
          check(near(measured.peak[0],-6.0206)&&near(measured.rms[1],-15.0515)
            &&near(measured.correlation,-1)&&near(measured.momentary,-8.06,.06)
            &&near(measured.shortTerm,-8.06,.06)&&measured.clips===0,kind,measured);
        }
        return {kind,comparedSamples:frames*2,maxError:error,measured};
      }
      async function liveStall(){
        // Keep the output muted. A brief over must survive an interval in
        // which the main thread cannot acknowledge any meter messages.
        const ctx=new AudioContext({sampleRate:rate});
        const source=ctx.createBufferSource(),mute=ctx.createGain();
        mute.gain.value=0;
        source.connect(mute).connect(ctx.destination);
        source.buffer=ctx.createBuffer(2,rate*.05,rate);
        const channel=source.buffer.getChannelData(0);
        for(let i=0;i<channel.length;i++)channel[i]=i%4<2?.8:-.8;
        const meter=createCarbonMeter(ctx,source);
        try{
          await Promise.all([ctx.resume(),meter.ready]);
          check(meter.read().mode==='worklet','live worklet unavailable',meter.read());
          const onset=ctx.currentTime+.12;
          source.start(onset);
          const start=performance.now();
          while(performance.now()-start<480){}
          const capturedDuringStall=ctx.currentTime>onset+.05;
          await sleep(220);
          const measured=meter.read();
          check(capturedDuringStall&&measured.hold[0]>1&&measured.clips>0
            &&measured.truePeak[0]===-120&&measured.hold[1]===-120,
            'missed over during UI stall',measured);
          meter.reset();
          await sleep(140);
          const cleared=meter.read();
          check(cleared.hold[0]===-120&&cleared.clips===0&&cleared.shortTerm>-120,
            'live reset',cleared);
          return {blockedMs:480,measured,cleared};
        }finally{
          meter.dispose();
          await ctx.close();
        }
      }
      const renders=[];
      for(const kind of ['stereo','overs','tail','analyser'])renders.push(await render(kind));
      return {sampleRate:rate,renders,liveStall:await liveStall()};
    }""")
    report.update(chromium=browser.version, origin=origin, errors=errors)
assert not errors, errors
if not args.source:
    report.update(playerSHA256=hashlib.sha256(player).hexdigest())
    (root / 'evidence/conductor-cue-meter.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
print(json.dumps(report, indent=2))
