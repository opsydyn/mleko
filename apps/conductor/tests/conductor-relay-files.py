"""Drop stereo probes and a typed score, then edit a live and a draft transition."""
from pathlib import Path
import hashlib, json, shutil
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
html=(root/'dist/Carbon-Relay.html').read_bytes()
example=(root/'StemRelay.mleko').read_text()
pinned=example.replace('tempo: auto, origin: auto','tempo: 120bpm, origin: 0ms').replace(
    '    pair(drop, weight: 1)', '''    pair(drop, weight: 1)
    cue(dawn.drop, at: 20beat)
    cue(dusk.drop, at: 20beat)''')
report=dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],requests=[])
# Known broadband impulses through the real decoder and separator. At 120 BPM
# the overlap starts at second two. No synthetic readings enter the analyzer.
setup="""()=>{
  window.t=mleko.transport;
  window.bridge=()=>mleko.snapshot().handoff;
  window.drop=files=>{
    const dt=new DataTransfer();
    files.forEach(f=>dt.items.add(f));
    for(const name of ['dragenter','dragover','drop'])
      document.dispatchEvent(new DragEvent(name,{bubbles:true,cancelable:true,clientX:innerWidth*.8,dataTransfer:dt}));
  };
  window.probe=(name,time)=>{
    const rate=24000,n=rate*13;
    const wav=new ArrayBuffer(44+n*4),v=new DataView(wav);
    const tag=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0)));
    const i16=(i,x)=>v.setInt16(i,x,true),i32=(i,x)=>v.setInt32(i,x,true);
    tag(0,'RIFF');i32(4,36+n*4);tag(8,'WAVEfmt ');i32(16,16);i16(20,1);i16(22,2);
    i32(24,rate);i32(28,rate*4);i16(32,4);i16(34,16);tag(36,'data');i32(40,4*n);
    let seed=1;
    for(let i=0;i<n;i++){
      const dt=i/rate-time;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const x=dt>=0&&dt<.14?(seed/2147483648-1)*Math.exp(-26*dt)*28000:0;
      i16(44+4*i,x);i16(46+4*i,.94*x);
    }
    return new File([wav],name+'.wav',{type:'audio/wav'});
  };
}"""
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True,viewport={'width':1440,'height':950},reduced_motion='reduce')
    p.on('request',lambda r:report['requests'].append(r.url[:80]))
    p.on('pageerror',lambda e:report['errors'].append(str(e.stack or e)))
    p.set_content(html.decode())
    js,wait=p.evaluate,p.wait_for_function
    wait('()=>window.mleko&&!mleko.busy&&[0,1].every(i=>mleko.deck(i)?.separated)',timeout=60000)
    js(setup)
    js("s=>drop([new File([s],'probe.mleko',{type:'text/plain'})])",pinned)
    wait("s=>document.getElementById('ce-code').value===s",arg=pinned)
    p.click('#ce-apply')
    js("drop([probe('Left',1),probe('Early',2.74)])")
    wait("()=>!mleko.busy&&mleko.deck(1).name==='Early'")
    report['early']=js('bridge().relay.schedule')
    js("drop([probe('Late',3.74)])")
    wait("()=>!mleko.busy&&mleko.deck(1).name==='Late'")
    report['late']=js('bridge().relay.schedule')
    print(report['early'][1],report['late'][1],flush=True)
    for tag in ('early','late'):assert report[tag][1]['curve']=='impact'
    assert abs(report['late'][1]['start']-report['early'][1]['start']-2)<.2
    assert js("bridge().pair.manual && bridge().pair.leader===20")
    js("t.cueHandoff(bridge().pair)")
    js("t.play()")
    wait("()=>t.rowAt().handoff?.relay?.beat>2",timeout=6000)
    js("t.pause()")
    paused=js("bridge().relay")
    p.wait_for_timeout(260)
    assert paused==js("bridge().relay")
    js("t.play()")
    wait("b=>t.rowAt().handoff?.relay?.beat>b+.3",arg=paused['beat'],timeout=3500)
    assert js("bridge().relay.schedule")==paused['schedule']
    js('t.pause()')
    def stat(stage):
        info=js('({stats:t.stats,at:performance.now(),beat:bridge()?.relay?.beat})')
        report.setdefault('timeline',{})[stage]=info
        print(stage,info['at'],info.get('beat'),info['stats']['leadMs'],info['stats']['misses'],info['stats']['lateStarts'],flush=True)
    stat('after restart')
    # Edit a lane after the overlap starts. The original cue is no longer
    # reachable by ranking from scratch. The held match must survive.
    before=js('bridge().relay.beat')
    edited=pinned.replace('relay(vocals,  mode: auto','relay(vocals,  mode: fixed')
    p.click('#edit')
    p.fill('#ce-code',edited)
    p.click('#ce-apply')
    after=js('bridge().relay')
    assert abs(after['beat']-before)<.001 and after['schedule'][0]['mode']=='fixed',after
    stat('paused edit')
    js('t.play()')
    stat('playing')
    wait('()=>t.rowAt().handoff?.relay?.beat>4',timeout=5500)
    stat('before open')
    p.click('#edit')
    stat('editor open')
    p.fill('#ce-code',pinned)
    stat('refilled')
    p.click('#ce-apply')
    stat('applied')
    wait("()=>t.rowAt().handoff?.relay?.schedule[0].mode==='auto'",timeout=4000)
    assert js('bridge().relay.beat')>before
    js('t.pause()')
    report['cursor']={'before':before,'after':after['beat'],'live':js('bridge().relay.beat')}
    report['stats']=js('t.stats')
    timeline=report['timeline']
    assert timeline['applied']['stats']['launches']==timeline['before open']['stats']['launches']
    stat('final')
    js('t.restartPair()')
    p.click('#edit')
    p.fill('#ce-code',edited)
    p.click('[data-rehearsal=audition] button')
    wait("()=>mleko.audition?.handoff?.relay?.schedule[0].mode==='fixed'",timeout=6500)
    assert js("mleko.plan.relay[0].mode==='auto' && t.state(0).time===0")
    p.click('[data-rehearsal=audition] button')
    wait('()=>!mleko.audition')
    p.click('#ce-close')
    report.update(chromium=browser.version,isolated=True,edits=True,imports=js('mleko.imports'))
    assert not report['errors'] and not report['requests'],report
(root/'evidence/conductor-relay-files.json').write_text(json.dumps(report,indent=2)+'\n')
assert not report['stats']['misses'] and not report['stats']['lateStarts'],report['stats']
print('Drop, pause, lane edits and rehearsal passed')
