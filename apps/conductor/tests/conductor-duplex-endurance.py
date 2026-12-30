"""Offline stereo capture across the former duration and byte ceilings.

Run the shipped recorder, Blood/WASM module and session codec. The only
test substitutions are a deterministic stereo input and a finite offline
audio clock. No speaker, microphone, external request or audio file is used.
"""
import argparse
import hashlib
import json
import os
import subprocess
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source', action='store_true', help='Exercise source modules before packing, without writing evidence')
args = parser.parse_args()
url = 'https://duplex.test/recording'
report = dict(offline=True, errors=[], requests=[], wasmSHA256=hashlib.sha256((root/'dist/mleko.wasm').read_bytes()).hexdigest())
if args.source:
    harness = """<!doctype html><script type="module">
    import {makeEngine} from '/src/engine.mjs';
    import {createCarbonRecorder} from '/src/carbon-recorder.mjs';
    import {createCarbonSession} from '/src/carbon-session.mjs';
    import {createDuplexMap,createDuplexReader} from '/src/carbon-duplex.mjs';
    const engine=await makeEngine(await (await fetch('/dist/mleko.wasm')).arrayBuffer(),{events:[],kicks:[]});
    """
else:
    player = (root/'dist/Carbon-Duplex.html').read_bytes()
    report['playerSHA256'] = hashlib.sha256(player).hexdigest()
    packed = player.decode()
    # Initialize the exact player engine and libraries. Skip the main UI
    # startup, demo separation and any live AudioContext in this test page.
    engine_init = 'const engine=await makeEngine(binary,{events:[],kicks:[]});'
    harness = packed[:packed.index(engine_init) + len(engine_init)]
    for module in ['sync','recorder','session']:
        declaration = (root/f'src/carbon-{module}.mjs').read_text().split('export ',1)[1].strip()
        assert declaration in harness, f'Repack the player after editing carbon-{module}.mjs'
harness += """window.mleko={engine,createCarbonRecorder,createCarbonSession,createDuplexMap,createDuplexReader};
</script></body></html>"""


def serve(route):
    address = route.request.url
    if address == url:
        return route.fulfill(body=harness, content_type='text/html')
    if args.source and address.startswith('https://duplex.test/'):
        filename = address.split('/',3)[-1]
        path = (root/filename).resolve()
        if path.is_relative_to(root/'src') and path.suffix=='.mjs' and path.is_file():
            return route.fulfill(path=path,content_type='text/javascript')
        if filename=='dist/mleko.wasm':
            return route.fulfill(path=path,content_type='application/wasm')
    if address.startswith(('blob:','data:')):
        return route.continue_()
    report['requests'].append(address[:100])
    return route.abort()


test = r"""async ()=>{
  const {engine,createCarbonRecorder,createCarbonSession,createDuplexMap,createDuplexReader}=mleko;
  const {carbon,sync}=engine;
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const rate=48000,frames=962*rate+17,oldTime=900*rate,oldBytes=Math.floor((256*1024*1024-44)/6);
  // Alternate four nonzero gains. Extra changes straddle the two former
  // cutoffs and the final short render quantum, all between clock ticks.
  const markers=new Set([0,oldTime-13,oldTime+17,oldBytes-9,oldBytes+23,frames-15,frames-4]);
  for(let i=19003;i<frames-4096;i+=23011)markers.add(i);
  const beat=f=>f/24000*(1+.013*f/frames);
  const events=[...markers].sort((a,b)=>a-b).map((frame,i)=>({
    frame,beat:beat(frame),level:[.25,1,.5,.75][i%4],visual:(i%127)/127
  }));
  const score='score "Duplex validation" {\n'+
    '  source dawn : Deck = local(ink: ice, trim: 1)\n'+
    '  source dusk : Deck = local(ink: peach, trim: 1)\n'+
    '  carbon(master: dawn, cycle: 16beat) {\n'+
    '    at(0beat, mix: 0.5, pull: 0, scatter: 0)\n'+
    events.map(e=>'    gesture(mix.volume, '+e.beat+'beat, '+e.level+', hold)\n'+
      '    gesture(ring.morph, '+e.beat+'beat, '+(1-e.level)+', hold)').join('\n')+'\n  }\n}';
  const plan=engine.compile(score);
  check(plan.ok,plan.message);
  const map=createDuplexMap(sync,rate,score);
  const anchors=new Set([...markers,frames]);
  for(let f=0;f<frames;f+=480)anchors.add(f);
  for(const frame of [...anchors].sort((a,b)=>a-b))map.point(frame/rate,beat(frame));
  const lane=carbon.gestureTargets(plan).indexOf('ring.scatter');
  check(lane>=0,'Missing visual gesture lane');
  const ctx=new OfflineAudioContext(2,frames,rate);
  const source=ctx.createBufferSource(),master=ctx.createGain();
  // Distinct, signed, exactly representable calibration fields, repeating
  // at a prime period independent of worklet slabs and output quanta.
  const period=65521;
  source.buffer=ctx.createBuffer(2,period,rate);
  const left=source.buffer.getChannelData(0),right=source.buffer.getChannelData(1);
  for(let i=0;i<period;i++){
    left[i]=((i*37)%6143+1)/8192;
    right[i]=-((i*29)%4093+1)/8192;
  }
  source.loop=true;
  source.connect(master).connect(ctx.destination);
  for(const e of events){
    const time=e.frame/rate;
    check(sync.offset(0,rate,time)===e.frame,'Lost frame precision at '+e.frame);
    const value=carbon.gestureFrame(plan,e.beat)['mix.volume'];
    check(value===e.level,'Unexpected Blood automation value');
    master.gain.setValueAtTime(value,time);
    map.move(time,lane,e.visual);
  }
  const recorder=createCarbonRecorder(ctx,master,()=>{},{clock:sync});
  const started=performance.now();
  try{
    await recorder.start();
    source.start();
    const rendered=await ctx.startRendering();
    const take=await recorder.stop();
    const renderMs=Math.round(performance.now()-started);
    check(take&&take.mode==='worklet'&&take.frames===frames&&take.sampleRate===rate,'Wrong worklet length');
    check(take.storage==='opfs','Expected private file storage, got '+take.storage);
    check(take.startFrame===0&&take.endFrame===frames,'Incorrect sample origin or endpoint');
    check(recorder.state.status==='ready'&&!recorder.state.autoStopped,'Unexpected stop');
    const blob=take.blob;
    const h=new DataView(await blob.slice(0,44).arrayBuffer());
    check(blob.size===44+frames*6&&blob.size>256*1024*1024&&take.seconds>900,'Take shortened');
    check(h.getUint32(0)===0x52494646&&h.getUint32(8)===0x57415645&&h.getUint32(36)===0x64617461,
      'Incorrect RIFF, WAVE or data tag');
    check(h.getUint32(4,true)===blob.size-8&&h.getUint32(40,true)===frames*6&&
      h.getUint16(20,true)===1&&h.getUint16(22,true)===2&&h.getUint16(34,true)===24&&
      h.getUint32(24,true)===rate&&h.getUint32(28,true)===6*rate&&h.getUint16(32,true)===6,
      'Wrong WAV format');
    const record=map.finish(take);
    const codec=createCarbonSession(carbon.check,null);
    const session=await codec.pack({source:score,manual:-1,volume:.72,reduced:false,
      decks:['A','B'].map(name=>({name,file:null,loop:false,time:0,speed:1,tune:0})),
      take:blob,sync:record});
    const version=new DataView(await session.slice(8,12).arrayBuffer()).getUint32(0,true);
    const {data}=await codec.stage(session);
    check(version===3&&data.take.size===blob.size&&data.takeInfo.frames===frames&&
      data.sync.source===score&&data.source===score,'Wrong session take');
    for(const field of ['anchors','moves']){
      const rows=record[field],loaded=data.sync[field];
      check(rows.length===loaded.length&&rows.every((n,i)=>n===loaded[i]),'Changed '+field);
    }
    const reader=createDuplexReader(engine,data.sync,frames);
    for(let i=events.length-1;i>=0;i--){
      const e=events[i],row=reader(e.frame);
      check(row.beat===e.beat&&row.values['mix.volume']===e.level&&
        row.values['ring.morph']===1-e.level&&row.values['ring.scatter']===e.visual,'Gesture drift at '+e.frame);
      if(i){
        const prev=events[i-1],before=reader(e.frame-1);
        check(before.values['mix.volume']===prev.level&&before.values['ring.morph']===1-prev.level&&
          before.values['ring.scatter']===prev.visual,'Early gesture at '+e.frame);
      }
    }
    // Compare every decoded sample of the restored WAV against Chromium's
    // actual stereo render. Independently validate the calibration pattern
    // and gain changes, including every controller timestamp after 15 min.
    const l=rendered.getChannelData(0),r=rendered.getChannelData(1);
    let at=0,transitions=0,prior,maxError=0;
    const block=131072;
    while(at<frames){
      const size=Math.min(block,frames-at);
      const raw=new DataView(await data.take.slice(44+at*6,44+(at+size)*6).arrayBuffer());
      check(raw.byteLength===size*6,'Short read at '+at);
      for(let j=0,k=0;j<size;j++,at++,k+=6){
        const x=raw.getUint16(k,true)+(raw.getInt8(k+2)<<16);
        const y=raw.getUint16(k+3,true)+(raw.getInt8(k+5)<<16);
        if(x!==l[at]*8388608||y!==r[at]*8388608)throw Error('Incorrect PCM at '+at);
        const i=at%period,gain=l[at]*8192/((i*37)%6143+1);
        if(r[at]!==-((i*29)%4093+1)*gain/8192)throw Error('Stereo sample misalignment at '+at);
        if(gain!==prior){
          const e=events[transitions++];
          if(e?.level!==gain)throw Error('Unexpected stereo gain '+gain+' at '+at);
          maxError=Math.max(maxError,Math.abs(at-e.frame));
          prior=gain;
        }
      }
    }
    check(transitions===events.length&&maxError<=1,'Incorrect audio edges '+transitions+' / '+maxError);
    const rf=sync.wavHeader(2**32+17,rate),large=new DataView(rf.buffer,rf.byteOffset,rf.length);
    check(rf.length===80&&large.getUint32(0)===0x52463634&&large.getBigUint64(36,true)===4294967313n&&
      large.getBigUint64(28,true)===4294967313n*6n,'RF64 sample count');
    return {rate,frames,seconds:frames/rate,bytes:blob.size,channels:2,bits:24,storage:take.storage,
      mode:take.mode,startFrame:take.startFrame,endFrame:take.endFrame,renderMs,
      checkedSamples:at*2,changedPcmSamples:0,sessionBytes:session.size,sessionVersion:version,
      exactScore:true,anchors:record.anchors.length/3,scoreGestures:plan.gestures.length,
      recordedMoves:record.moves.length/3,transitions,maxAudioEdgeErrorSamples:maxError,
      maxGestureEdgeErrorSamples:0,after15Minutes:events.filter(e=>e.frame>oldTime).length,
      after256MiB:events.filter(e=>e.frame>oldBytes).length,rf64HeaderFrames:2**32+17,rf64Header:[...rf],
      elapsedMs:Math.round(performance.now()-started)};
  }finally{recorder.dispose();}
}"""

with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    report['chromium'] = browser.version
    page=browser.new_page(offline=True,service_workers='block')
    page.on('pageerror',lambda e:report['errors'].append(str(e)))
    page.route('**/*',serve)
    page.goto(url)
    page.wait_for_function('()=>window.mleko?.engine?.sync!==undefined')
    report.update(page.evaluate(test))
    report['releasedPrivateFile']=page.evaluate('''async ()=>{
      const root=await navigator.storage.getDirectory();
      const dir=await root.getDirectoryHandle('mleko-duplex');
      for(let attempt=0;attempt<100;attempt++){
        if((await dir.keys().next()).done)return true;
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      return false;
    }''')
    assert report['releasedPrivateFile'],report
    assert not report['errors'] and not report['requests'], report
    page.close()

header=bytes(report.pop('rf64Header'))
if hasattr(os,'memfd_create') and shutil.which('ffprobe'):
    # Independent decoder check. Only an 80-byte header and the logical
    # file extent exist. The anonymous file has a sparse silent payload.
    fd=os.memfd_create('duplex-verify.wav')
    try:
        os.write(fd,header)
        os.ftruncate(fd,len(header)+6*report['rf64HeaderFrames'])
        os.lseek(fd,0,os.SEEK_SET)
        output=subprocess.check_output(['ffprobe','-v','error','-select_streams','a:0',
            '-show_entries','stream=codec_name,channels,sample_rate,bits_per_sample,duration_ts,time_base',
            '-of','json','/proc/self/fd/'+str(fd)],pass_fds=(fd,))
        row=report['ffprobeSparseRF64']=json.loads(output)['streams'][0]
        assert row['duration_ts']==report['rf64HeaderFrames'] and row['time_base']=='1/48000', row
        assert row['codec_name']=='pcm_s24le' and row['channels']==2 and row['bits_per_sample']==24,row
    finally:
        os.close(fd)
if not args.source:
    (root/'evidence').mkdir(exist_ok=True)
    (root/'evidence/conductor-duplex-endurance.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(json.dumps(report,indent=2))
